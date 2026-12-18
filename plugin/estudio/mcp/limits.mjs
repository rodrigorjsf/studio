// The Gemini API's limits, told apart (issue #223). The class rests on a field of the error body,
// never on the wording of its message:
//
// - The Interactions API, which the studio calls, answers `{"error": {"code": "<snake_case>",
//   "message"}}`: `rate_limit_exceeded` and `too_many_requests` are a per-minute (or per-second)
//   limit, `quota_exceeded` the daily quota, `payment_required` (HTTP 402) an empty Prepay balance
//   (the "API errors" page of the Gemini API docs, read 2026-12-17; see issue #223).
// - The older generateContent shape carries a `google.rpc.QuotaFailure` whose `quotaId` names the
//   window (`GenerateRequestsPerMinutePerProjectPerModel`, `...PerDay...`) and a `RetryInfo` with
//   `retryDelay` ("27s").
//
// What the studio does with each, per the table of #223: a minute limit waits as long as the
// provider says, within MAX_WAIT_SECONDS, and tries again; a day limit is the caller's to route
// (images change model, narration stops); no balance stops at once; a 429 it cannot classify
// waits and tries once.
import { Refusal } from './refusal.mjs';

export const MAX_WAIT_SECONDS = 60;
// The wait when the provider names none: the middle of a minute window.
const DEFAULT_WAIT_SECONDS = 20;
// A minute limit is tried again at most this many times before it is a refusal.
const MINUTE_RETRIES = 2;
// Tests run the waits faster; the maximum is still compared with the seconds the provider asked.
const WAIT_SCALE_VARIABLE = 'ESTUDIO_LIMIT_WAIT_SCALE';

const MINUTE_CODES = new Set(['rate_limit_exceeded', 'too_many_requests']);
const DAY_CODES = new Set(['quota_exceeded']);
const BALANCE_CODES = new Set(['payment_required']);
const QUOTA_FAILURE = 'type.googleapis.com/google.rpc.QuotaFailure';
const RETRY_INFO = 'type.googleapis.com/google.rpc.RetryInfo';

// The words her Diretor and the refusals use for each class.
export const LIMITE = {
  minute: 'minuto', day: 'dia', balance: 'saldo', unclassified: 'desconhecido',
};

function errorOf(payload) {
  try {
    const error = JSON.parse(payload.toString('utf8'))?.error;
    return error && typeof error === 'object' ? error : null;
  } catch {
    return null;
  }
}

const detailsOfType = (error, type) => (Array.isArray(error?.details) ? error.details.filter((detail) => detail?.['@type'] === type) : []);

function quotaWindowOf(error) {
  const ids = detailsOfType(error, QUOTA_FAILURE)
    .flatMap((detail) => (Array.isArray(detail.violations) ? detail.violations : []))
    .map((violation) => String(violation?.quotaId ?? ''));
  if (ids.some((id) => id.includes('PerDay'))) return 'day';
  if (ids.some((id) => id.includes('PerMinute'))) return 'minute';
  return null;
}

const SECONDS = /^(\d+(?:\.\d+)?)s$/;

function retryDelaySecondsOf(error) {
  const delay = detailsOfType(error, RETRY_INFO).map((detail) => SECONDS.exec(String(detail.retryDelay ?? ''))?.[1]).find(Boolean);
  return delay ? Number(delay) : null;
}

function retryAfterSecondsOf(headers) {
  const seconds = Number(headers?.get?.('retry-after'));
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

// The class of a Gemini answer of HTTP 402 or 429, and the seconds it asked to wait (null when
// it named none): {kind, retryAfterSeconds}.
export function classifyLimit(status, payload, headers) {
  const error = errorOf(payload);
  const code = typeof error?.code === 'string' ? error.code : null;
  const retryAfterSeconds = retryAfterSecondsOf(headers) ?? retryDelaySecondsOf(error);
  let kind = 'unclassified';
  if (status === 402 || BALANCE_CODES.has(code)) kind = 'balance';
  else if (DAY_CODES.has(code)) kind = 'day';
  else if (MINUTE_CODES.has(code)) kind = 'minute';
  else kind = quotaWindowOf(error) ?? 'unclassified';
  return { kind, retryAfterSeconds };
}

const REASONS = {
  minute: 'limited', day: 'daily-limit', balance: 'no-balance', unclassified: 'limited',
};

// The refusal of a limit, before any wait: `limit` carries the class for withLimitWaits and for
// the image routing; `details.limite` names it for the Diretor.
export function limitRefusal({ label, status, kind, retryAfterSeconds, providerSaid }) {
  const messages = {
    minute: `${label} is limiting requests per minute (HTTP ${status}).`,
    day: `${label} reached its daily limit for this model (HTTP ${status}). It resets at midnight, Pacific time.`,
    balance: `${label} has no balance left, or the spending limit is reached (HTTP ${status}). Add credits or raise the limit in the billing page of Google AI Studio; the studio does not try again.`,
    unclassified: `${label} is limiting requests or the quota is used up (HTTP ${status}).`,
  };
  const refusal = new Refusal(REASONS[kind], `${messages[kind]}${providerSaid}`, { limite: LIMITE[kind] });
  refusal.limit = { kind, retryAfterSeconds };
  return refusal;
}

function waitScaleOf(environment) {
  const configured = environment?.[WAIT_SCALE_VARIABLE];
  const scale = Number(configured);
  return configured !== undefined && configured !== '' && Number.isFinite(scale) && scale >= 0 ? scale : 1;
}

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

function tooLong(error, seconds) {
  const refusal = new Refusal(error.reason, `${error.message} The provider asked to wait ${seconds} s, longer than the ${MAX_WAIT_SECONDS} s the studio waits; try again later.`, {
    ...error.details, esperaPedidaSegundos: seconds, esperaMaximaSegundos: MAX_WAIT_SECONDS,
  });
  refusal.limit = error.limit;
  return refusal;
}

// Runs `call` and, on a limit that waiting can clear, waits as the table of #223 says and calls
// again: a minute limit up to MINUTE_RETRIES times, a 429 it cannot classify once. A day limit,
// no balance, or a wait over the maximum is thrown at once, with `limit` still on it.
export async function withLimitWaits(call, environment) {
  let retries = 0;
  for (;;) {
    try {
      return await call();
    } catch (error) {
      const kind = error?.limit?.kind;
      const allowed = { minute: MINUTE_RETRIES, unclassified: 1 }[kind] ?? 0;
      if (retries >= allowed) throw error;
      const seconds = error.limit.retryAfterSeconds ?? DEFAULT_WAIT_SECONDS;
      if (seconds > MAX_WAIT_SECONDS) throw tooLong(error, seconds);
      await sleep(seconds * 1000 * waitScaleOf(environment));
      retries += 1;
    }
  }
}

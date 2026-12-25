// The Gemini API's limits, told apart. The class rests on a field of the error body wherever there
// is one:
//
// - The Interactions API, which the studio calls, answers `{"error": {"code": "<snake_case>",
//   "message"}}`: `rate_limit_exceeded` and `too_many_requests` are a per-minute (or per-second)
//   limit, `quota_exceeded` the daily quota, `payment_required` (HTTP 402) an empty Prepay balance
//   (the "API errors" page of the Gemini API docs, read 2026-12-17).
// - The older generateContent shape carries a `google.rpc.QuotaFailure` whose `quotaId` names the
//   window (`GenerateRequestsPerMinutePerProjectPerModel`, `...PerDay...`) and a `RetryInfo` with
//   `retryDelay` ("27s").
// - The spend caps have no field, and Google documents no code for them. A project's cap came as a
//   plain HTTP 403 whose message said "Spend cap breached for project …" (a real Vídeo, 2026-12-24),
//   which reads as a bad key, and people report HTTP 429 with "Your project has exceeded its monthly
//   spending cap", "Your billing account has exceeded its monthly spending cap" and "Your prepayment
//   credits are depleted" (Google's developer forum, read 2026-12-25). So the caps, and an empty
//   balance on an HTTP 429, are read from the message, on any refusal status, and nothing else is.
//
// What the studio does with each: a minute limit waits as long as the provider says, within
// MAX_WAIT_SECONDS, and tries again; a day limit is the caller's to route (images change model,
// narration stops); no balance and a reached spend cap stop at once; a 429 it cannot classify waits and tries once.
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
const SAID_STATUSES = new Set([400, 402, 403, 429]);
const SAID_CLASSES = [
  ['account-cap', /\bbilling account\b.*\bspend(?:ing)?[ -]cap\b|\bspend(?:ing)?[ -]cap\b.*\bfor (?:the |your )?billing account\b/is],
  ['cap', /\bspend(?:ing)?[ -]cap\b/i],
  ['balance', /\bprepay(?:ment)? credits? (?:is|are) depleted\b/i],
];
const QUOTA_FAILURE = 'type.googleapis.com/google.rpc.QuotaFailure';
const RETRY_INFO = 'type.googleapis.com/google.rpc.RetryInfo';

// Each class: the refusal's reason, the pt-BR label the Diretor reads in `details.limite`, and
// what a model or service is doing when that limit stops it.
export const LIMITS = {
  minute: { reason: 'limited', label: 'minuto', doing: 'is limiting requests per minute' },
  day: { reason: 'daily-limit', label: 'dia', doing: 'reached its daily limit' },
  balance: { reason: 'no-balance', label: 'saldo', doing: 'has no balance left' },
  cap: { reason: 'no-balance', label: 'teto', doing: 'reached the monthly spend cap of its Google project' },
  'account-cap': { reason: 'no-balance', label: 'teto-da-conta', doing: 'reached the monthly spend cap Google sets on its billing account' },
  unclassified: { reason: 'limited', label: 'desconhecido', doing: 'is limiting requests or its quota is used up' },
};

// What each class adds to the refusal, after what the service is doing.
const ADVICE = {
  minute: '',
  day: ' It resets at midnight, Pacific time.',
  balance: ' Add credits in the Billing page of Google AI Studio; the studio does not try again.',
  cap: ' The key is fine. Raise the cap in the Spend page of Google AI Studio (Monthly spend cap), or wait for the 1st of the month; the studio does not try again.',
  'account-cap': ' The key is fine. This cap comes with the tier of the billing account, and every project on it is paused until the 1st of the month: the Billing page of Google AI Studio shows the tier, and Google takes requests for a higher limit; the studio does not try again.',
  unclassified: '',
};

// A refusal that still carries the class of the limit behind it (`limit`), for withLimitWaits
// and the image routing.
export function limitedRefusal(reason, message, details, limit) {
  const refusal = new Refusal(reason, message, details);
  refusal.limit = limit;
  return refusal;
}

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

// The class only the message tells, or undefined.
const saidClassOf = (status, error) => (SAID_STATUSES.has(status)
  ? SAID_CLASSES.find(([, words]) => words.test(String(error?.message ?? '')))?.[0]
  : undefined);

// Whether a refused Gemini call is a limit (classifyLimit), not a rejected request.
export const isLimit = (status, payload) => status === 402 || status === 429 || saidClassOf(status, errorOf(payload)) !== undefined;

const REFUSED_WITH_STATUSES = new Set([401, 403]);
const REFUSED_WITH_CODES = new Set(['authentication', 'permission_denied', 'failed_precondition']);
const BAD_KEY_REASON = 'API_KEY_INVALID';

// Whether a rejected Gemini call was refused for what it was made with (a bad key, a project with
// its access or its billing off), and not for what it asked: the first refuses every later call.
// The docs give 401 to a bad key and 400 `failed_precondition` to a project with its billing off,
// and a bad key was seen to answer 400 too.
export function isRefusedWith(status, payload) {
  const error = errorOf(payload);
  const code = typeof error?.code === 'string' ? error.code : String(error?.status ?? '').toLowerCase();
  return REFUSED_WITH_STATUSES.has(status) || REFUSED_WITH_CODES.has(code)
    || (Array.isArray(error?.details) && error.details.some((detail) => detail?.reason === BAD_KEY_REASON));
}

// The class of a Gemini answer that isLimit, and the seconds it asked to wait (null when
// it named none): {kind, retryAfterSeconds}.
export function classifyLimit(status, payload, headers) {
  const error = errorOf(payload);
  const code = typeof error?.code === 'string' ? error.code : null;
  const retryAfterSeconds = retryAfterSecondsOf(headers) ?? retryDelaySecondsOf(error);
  const said = saidClassOf(status, error);
  let kind;
  if (said) kind = said;
  else if (status === 402 || BALANCE_CODES.has(code)) kind = 'balance';
  else if (DAY_CODES.has(code)) kind = 'day';
  else if (MINUTE_CODES.has(code)) kind = 'minute';
  else kind = quotaWindowOf(error) ?? 'unclassified';
  return { kind, retryAfterSeconds };
}

// The refusal of a limit, before any wait; `details.limite` names its class for the Diretor.
export function limitRefusal({
  label, status, kind, retryAfterSeconds, providerSaid,
}) {
  const { reason, label: limite, doing } = LIMITS[kind];
  return limitedRefusal(reason, `${label} ${doing} (HTTP ${status}).${ADVICE[kind]}${providerSaid}`, { limite }, { kind, retryAfterSeconds });
}

function waitScaleOf(environment) {
  const configured = environment?.[WAIT_SCALE_VARIABLE];
  const scale = Number(configured);
  return configured !== undefined && configured !== '' && Number.isFinite(scale) && scale >= 0 ? scale : 1;
}

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const tooLong = (error, seconds) => limitedRefusal(error.reason, `${error.message} The provider asked to wait ${seconds} s, longer than the ${MAX_WAIT_SECONDS} s the studio waits; try again later.`, {
  ...error.details, esperaPedidaSegundos: seconds, esperaMaximaSegundos: MAX_WAIT_SECONDS,
}, error.limit);

// Runs `call` and, on a limit that waiting can clear, waits and calls again: a minute limit up to
// MINUTE_RETRIES times, a 429 it cannot classify once. A day limit, no balance, a spend cap, or a wait over the
// maximum is thrown at once, with `limit` still on it.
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

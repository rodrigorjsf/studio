import {
  classifyLimit, isLimit, isRefusedWith, limitRefusal,
} from './limits.mjs';
import { Refusal } from './refusal.mjs';
import { SERVICES } from './services.mjs';

const REJECTED_STATUSES = new Set([400, 401, 403, 404, 422]);
const BUSY_STATUS = 503;

const retryAfterSecondsOf = (headers) => {
  const seconds = Number(headers.get('retry-after'));
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
};

const hostOf = (url) => {
  try {
    return new URL(url).host;
  } catch {
    return 'the provider';
  }
};

const MAX_PROVIDER_MESSAGE = 300;
const PLAIN_HEADERS = new Set(['content-type', 'accept', 'api-revision', 'content-length', 'x-goog-upload-protocol', 'x-goog-upload-command', 'x-goog-upload-offset', 'x-goog-upload-header-content-length', 'x-goog-upload-header-content-type']);

// The provider's own words on why it refused, so the person can act on them (a disabled
// model, a billing setting, a bad field). Every header value is masked first, because a
// provider may echo the key back.
function providerSaid(payload, headers) {
  let text;
  try {
    const parsed = JSON.parse(payload.toString('utf8'));
    const error = parsed?.error;
    text = typeof error === 'string' ? error : error?.message ?? parsed?.message;
  } catch {
    return '';
  }
  if (typeof text !== 'string' || text.trim() === '') return '';
  let masked = text;
  for (const [name, value] of Object.entries(headers ?? {})) {
    if (PLAIN_HEADERS.has(name.toLowerCase()) || typeof value !== 'string') continue;
    for (const secret of [value, value.split(' ').at(-1)]) {
      if (secret.length >= 8) masked = masked.split(secret).join('[hidden]');
    }
  }
  masked = masked.replace(/\s+/g, ' ').trim();
  if (masked.length > MAX_PROVIDER_MESSAGE) masked = `${masked.slice(0, MAX_PROVIDER_MESSAGE)}…`;
  return ` The provider said: "${masked}"`;
}

export async function send({
  serviceId, method, url, headers, body, duplex, timeoutMs, purpose, alsoCheck,
}) {
  const { label } = SERVICES[serviceId];
  let response;
  let payload;
  try {
    response = await fetch(url, {
      method, headers, body, duplex, signal: AbortSignal.timeout(timeoutMs),
    });
    payload = Buffer.from(await response.arrayBuffer());
  } catch {
    throw new Refusal('unreachable', `The studio could not reach ${hostOf(url)}. On a cloud workspace the address may be blocked: the plugin's host list names every address the studio needs.`);
  }
  const { status } = response;
  if (response.ok) return { payload, headers: response.headers };
  // Gemini's limits are told apart (limits.mjs), before a 403 is read as a bad key: a reached spend
  // cap comes as one. The other providers' 429 stays one refusal.
  if (serviceId === 'gemini' && isLimit(status, payload)) {
    throw limitRefusal({
      label, status, ...classifyLimit(status, payload, response.headers), providerSaid: providerSaid(payload, headers),
    });
  }
  if (REJECTED_STATUSES.has(status)) {
    const refusal = new Refusal('rejected', `${label} did not accept the request (HTTP ${status}). Check that the key is the one for ${label} and was copied whole, and ${alsoCheck}.${providerSaid(payload, headers)}`);
    refusal.refusedWith = serviceId === 'gemini' && isRefusedWith(status, payload);
    throw refusal;
  }
  if (status === 429) {
    throw new Refusal('limited', `${label} is limiting requests or the quota is used up (HTTP ${status}). Wait a few minutes, or check the plan's quota.${providerSaid(payload, headers)}`);
  }
  const refusal = new Refusal('unexpected', `${label} answered with HTTP ${status}, so ${purpose} could not be made. Try again in a few minutes.`);
  if (status === BUSY_STATUS) refusal.busy = { retryAfterSeconds: retryAfterSecondsOf(response.headers) };
  throw refusal;
}

export const post = async (request) => (await send({ ...request, method: 'POST' })).payload;

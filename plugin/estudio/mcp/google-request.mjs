import { Refusal } from './refusal.mjs';

const REQUEST_TIMEOUT_MS = 20000;

export async function googleRequest(url, init) {
  let response;
  let text;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    text = await response.text();
  } catch {
    throw new Refusal('unreachable', 'The studio could not reach Google. On a cloud workspace the address may be blocked: the plugin\'s host list names every address the studio needs.');
  }
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  return { status: response.status, ok: response.ok, body, text };
}

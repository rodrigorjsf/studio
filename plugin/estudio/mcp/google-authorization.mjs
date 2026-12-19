import crypto from 'node:crypto';
import http from 'node:http';
import { Refusal } from './refusal.mjs';
import {
  forgetAuthorization, loadAuthorization, saveAuthorization,
} from './google-store.mjs';
import { nowOf } from '../scripts/lib/valores.mjs';

export const SCOPES = [
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
];
export const NOTICE_VERSION = 1;

const SIGN_IN_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const OAUTH_URL = 'https://oauth2.googleapis.com';
const LOOPBACK = '127.0.0.1';
const LOOPBACK_SCHEME = 'http:';
const LISTEN_LIMIT_MS = 15 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 20000;
const ACCESS_TOKEN_MARGIN_MS = 60000;
const MAX_WAIT_SECONDS = 900;
const DEFAULT_WAIT_SECONDS = 300;

const memory = {
  pending: null, accessToken: null, accessExpiresAt: 0, quotaEndedOn: null, channelId: null,
};

const trimmed = (value) => (value ?? '').trim();
const base64url = (buffer) => buffer.toString('base64url');
const oauthBase = (environment) => trimmed(environment.ESTUDIO_GOOGLE_OAUTH_BASE_URL).replace(/\/+$/, '') || OAUTH_URL;
const page = (text) => `<!doctype html><meta charset="utf-8"><title>Estúdio</title><p style="font:18px sans-serif;margin:3em">${text}</p>`;

export const forgetSession = () => {
  memory.accessToken = null;
  memory.accessExpiresAt = 0;
  memory.channelId = null;
  memory.quotaEndedOn = null;
  memory.pending?.server?.close();
  memory.pending = null;
};

export const sessionMemory = () => memory;

function clientOf(environment) {
  const id = trimmed(environment.GOOGLE_CLIENT_ID);
  const secret = trimmed(environment.GOOGLE_CLIENT_SECRET);
  if (!id || !secret) {
    throw new Refusal('missing-client', 'The Google client ID or client secret is not set yet. Both come from her own Google Cloud project and are pasted in the plugin configuration (/plugin configure).');
  }
  return { id, secret };
}

async function postForm(url, fields) {
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields).toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new Refusal('unreachable', 'The studio could not reach Google. On a cloud workspace the address may be blocked: the plugin\'s host list names every address the studio needs.');
  }
  let body = null;
  try {
    body = JSON.parse(await response.text());
  } catch {
    body = null;
  }
  return { status: response.status, ok: response.ok, body };
}

const expiryDayOf = (record) => (record?.expiresAt ? record.expiresAt.slice(0, 10) : null);

export async function startAuthorization(args, environment) {
  if (args.avisoAceito !== true) {
    throw new Refusal('notice-not-accepted', 'She has not accepted the privacy notice yet. Show it to her and ask for her yes before the sign-in starts.');
  }
  const client = clientOf(environment);
  forgetSession();
  const verifier = base64url(crypto.randomBytes(48));
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
  const state = base64url(crypto.randomBytes(24));
  let settle;
  const outcome = new Promise((resolve) => { settle = resolve; });
  const pending = { outcome, settled: false };
  const finish = (result) => {
    if (pending.settled) return;
    pending.settled = true;
    clearTimeout(pending.timer);
    setTimeout(() => pending.server.close(), 1000).unref();
    settle(result);
  };

  pending.server = http.createServer(async (request, response) => {
    const url = new URL(request.url, `${LOOPBACK_SCHEME}//${LOOPBACK}`);
    if (url.pathname !== '/') {
      response.writeHead(404).end();
      return;
    }
    const answer = (status, text) => response.writeHead(status, { 'content-type': 'text/html; charset=utf-8' }).end(page(text));
    if (url.searchParams.get('state') !== state) {
      answer(400, 'Este endereço não pertence a esta autorização.');
      return;
    }
    if (url.searchParams.get('error')) {
      answer(200, 'A autorização não foi concedida. Pode fechar esta aba.');
      finish({ reason: 'denied', message: 'She did not allow the access on Google\'s page, so nothing was connected.' });
      return;
    }
    try {
      const exchange = await postForm(`${oauthBase(environment)}/token`, {
        code: url.searchParams.get('code') ?? '',
        client_id: client.id,
        client_secret: client.secret,
        redirect_uri: pending.redirectUri,
        grant_type: 'authorization_code',
        code_verifier: verifier,
      });
      const tokens = exchange.body ?? {};
      if (!exchange.ok || !tokens.refresh_token) {
        answer(200, 'O Google não aceitou a autorização. Volte ao Claude.');
        finish({ reason: 'exchange-refused', message: 'Google did not accept the sign-in. Check that the client ID and client secret are the ones of a Desktop app of her project, and sign in again.' });
        return;
      }
      const granted = String(tokens.scope ?? '').split(' ').filter(Boolean);
      if (!SCOPES.every((scope) => granted.includes(scope))) {
        await postForm(`${oauthBase(environment)}/revoke`, { token: tokens.refresh_token }).catch(() => null);
        answer(200, 'Faltou liberar uma das duas permissões. Volte ao Claude.');
        finish({ reason: 'scope-missing', message: 'She left one of the two permissions unticked, and the studio needs both to read. Nothing was kept: sign in again and tick both.' });
        return;
      }
      memory.accessToken = tokens.access_token;
      memory.accessExpiresAt = Date.now() + (Number(tokens.expires_in) || 0) * 1000;
      const now = nowOf(environment);
      const lifetime = Number(tokens.refresh_token_expires_in);
      await saveAuthorization({
        refreshToken: tokens.refresh_token,
        clientId: client.id,
        scopes: SCOPES,
        noticeVersion: NOTICE_VERSION,
        authorizedAt: now.toISOString(),
        expiresAt: lifetime > 0 ? new Date(now.getTime() + lifetime * 1000).toISOString() : null,
      }, environment);
      answer(200, 'Pronto: o Estúdio recebeu a autorização. Pode fechar esta aba e voltar ao Claude.');
      finish({ ok: true });
    } catch (error) {
      answer(500, 'Algo falhou ao guardar a autorização. Volte ao Claude.');
      finish({ reason: error instanceof Refusal ? error.reason : 'failed', message: error instanceof Refusal ? error.message : 'The studio could not keep the authorization on this computer.' });
    }
  });

  await new Promise((resolve, reject) => {
    pending.server.once('error', reject);
    pending.server.listen(0, LOOPBACK, resolve);
  });
  pending.server.unref();
  pending.redirectUri = `${LOOPBACK_SCHEME}//${LOOPBACK}:${pending.server.address().port}`;
  pending.timer = setTimeout(() => finish({ reason: 'timed-out', message: 'Google did not answer within 15 minutes, so nothing was connected.' }), LISTEN_LIMIT_MS);
  pending.timer.unref();
  memory.pending = pending;

  const url = new URL(SIGN_IN_URL);
  for (const [name, value] of Object.entries({
    client_id: client.id,
    redirect_uri: pending.redirectUri,
    response_type: 'code',
    scope: SCOPES.join(' '),
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    access_type: 'offline',
    prompt: 'consent',
  })) url.searchParams.set(name, value);
  return {
    ok: true,
    url: url.toString(),
    message: 'Give her this address to open in her browser. When she has allowed the access on Google\'s page, call youtube_connect_wait.',
  };
}

export async function waitAuthorization(args, environment) {
  if (!memory.pending) throw new Refusal('nothing-pending', 'No sign-in was started in this session. Start it with youtube_connect_start.');
  const seconds = Math.min(Math.max(Number(args.seconds) || DEFAULT_WAIT_SECONDS, 5), MAX_WAIT_SECONDS);
  const timeout = new Promise((resolve) => { setTimeout(() => resolve({ reason: 'still-waiting', message: 'The browser has not answered yet. Ask her whether she finished on Google\'s page, then call youtube_connect_wait again to keep waiting.' }), seconds * 1000).unref(); });
  const result = await Promise.race([memory.pending.outcome, timeout]);
  if (!result.ok) throw new Refusal(result.reason, result.message);
  const stored = await loadAuthorization(environment);
  return {
    ok: true,
    connected: true,
    expiresOn: expiryDayOf(stored),
    message: 'The channel is connected for reading. Nothing can be published, edited or deleted through it.',
  };
}

function endedBy(stored, environment) {
  return stored.expiresAt && nowOf(environment).getTime() >= Date.parse(stored.expiresAt) ? 'expired' : 'revoked';
}

const ENDED = {
  expired: { reason: 'authorization-expired', message: 'Google ended her authorization because its time ran out (an app that is still in testing lasts 7 days). She has to authorize again, or paste the numbers as before.' },
  revoked: { reason: 'authorization-revoked', message: 'Her authorization no longer works: she removed the access on Google\'s side, or Google revoked it. She has to authorize again, or paste the numbers as before.' },
};

const endedRefusal = (kind) => new Refusal(ENDED[kind].reason, ENDED[kind].message, { esquecerLeituras: true });

async function endAuthorization(stored, environment) {
  const kind = endedBy(stored, environment);
  const { refreshToken: _gone, ...rest } = stored;
  await saveAuthorization({ ...rest, endedBy: kind, endedAt: nowOf(environment).toISOString() }, environment);
  forgetSession();
  return endedRefusal(kind);
}

export async function accessTokenFor(environment, { fresh = false } = {}) {
  if (!fresh && memory.accessToken && Date.now() < memory.accessExpiresAt - ACCESS_TOKEN_MARGIN_MS) return memory.accessToken;
  const stored = await loadAuthorization(environment);
  if (!stored) throw new Refusal('not-connected', 'Her YouTube channel is not connected. She can connect it, or paste the numbers as before.');
  if (stored.endedBy) throw endedRefusal(stored.endedBy);
  const client = clientOf(environment);
  const answer = await postForm(`${oauthBase(environment)}/token`, {
    client_id: client.id, client_secret: client.secret, refresh_token: stored.refreshToken, grant_type: 'refresh_token',
  });
  if (answer.ok && answer.body?.access_token) {
    memory.accessToken = answer.body.access_token;
    memory.accessExpiresAt = Date.now() + (Number(answer.body.expires_in) || 0) * 1000;
    return memory.accessToken;
  }
  if (answer.body?.error === 'invalid_grant') throw await endAuthorization(stored, environment);
  if (answer.status === 401 || answer.body?.error === 'invalid_client') {
    throw new Refusal('client-rejected', 'Google did not accept the client ID or client secret. Check that they are the ones of the Desktop app of her project.');
  }
  throw new Refusal('unexpected', 'Google answered in a way the studio does not know, so it could not renew her authorization. Try again in a few minutes.');
}

export const dropAccessToken = () => {
  memory.accessToken = null;
  memory.accessExpiresAt = 0;
};

export async function disconnect(environment) {
  const stored = await loadAuthorization(environment);
  let revokedAtGoogle = false;
  if (stored?.refreshToken) {
    const answered = await postForm(`${oauthBase(environment)}/revoke`, { token: stored.refreshToken }).catch(() => null);
    revokedAtGoogle = answered !== null && (answered.ok || answered.body?.error === 'invalid_token');
  }
  forgetAuthorization(environment);
  forgetSession();
  return {
    ok: true,
    disconnected: true,
    hadAuthorization: Boolean(stored),
    revokedAtGoogle,
    esquecerLeituras: true,
    message: revokedAtGoogle || !stored?.refreshToken
      ? 'The studio can no longer read her channel: the authorization was revoked at Google and deleted from this computer.'
      : 'The authorization was deleted from this computer, but the studio could not reach Google to revoke it. She can remove the access herself at myaccount.google.com/connections.',
  };
}

export async function authorizationStatus(environment) {
  const stored = await loadAuthorization(environment);
  const id = trimmed(environment.GOOGLE_CLIENT_ID);
  const secret = trimmed(environment.GOOGLE_CLIENT_SECRET);
  return {
    ok: true,
    connected: Boolean(stored?.refreshToken),
    clientConfigured: Boolean(id && secret),
    endedBy: stored?.endedBy ?? null,
    expiresOn: stored?.refreshToken ? expiryDayOf(stored) : null,
    noticeCurrent: stored?.noticeVersion === NOTICE_VERSION && SCOPES.every((scope) => stored.scopes?.includes(scope)),
  };
}

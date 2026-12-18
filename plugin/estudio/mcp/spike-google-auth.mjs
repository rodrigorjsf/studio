// SPIKE #227 — throwaway, never merged. Google's desktop OAuth flow (loopback + PKCE) for the
// read-only YouTube scopes, run by the local services server so that the authorization code, the
// access token and the refresh token never reach the model, a Bash command, the Estúdio or a
// Projeto. Only the authorization URL (client id, state, PKCE challenge) is returned to the model.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {
  forgetAuthorization, loadAuthorization, saveAuthorization, storeFacts, storeFolder,
} from './spike-google-store.mjs';

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';
const CHANNELS_ENDPOINT = 'https://www.googleapis.com/youtube/v3/channels?part=statistics&mine=true';
const ANALYTICS_ENDPOINT = 'https://youtubeanalytics.googleapis.com/v2/reports';
const SCOPES = [
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
];
const LOOPBACK = '127.0.0.1';
const LOOPBACK_SCHEME = 'http:';
const LISTEN_LIMIT_MS = 15 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 20000;
const MAX_AUDIT_FILE_BYTES = 200 * 1024 * 1024;
const HISTORY = 'spike-audit-history';

// What this server process holds in memory. Never returned whole.
const memory = { pending: null, accessToken: null, accessExpiresAt: 0 };

const clientOf = (environment) => ({
  id: (environment.GOOGLE_CLIENT_ID ?? '').trim(),
  secret: (environment.GOOGLE_CLIENT_SECRET ?? '').trim(),
});

const base64url = (buffer) => buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Google's error answers carry no token; keep only their identifying fields.
const errorShape = (status, body) => {
  let parsed = null;
  try { parsed = JSON.parse(body); } catch { /* not JSON */ }
  const google = parsed?.error;
  if (google && typeof google === 'object') {
    return {
      httpStatus: status, code: google.code, status: google.status, message: google.message,
      reasons: (google.errors ?? []).map((entry) => entry.reason),
    };
  }
  return {
    httpStatus: status, error: parsed?.error ?? null, error_description: parsed?.error_description ?? null,
    bodyWhenNotJson: parsed ? undefined : body.slice(0, 200),
  };
};

async function postForm(url, fields) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  return { status: response.status, ok: response.ok, text: await response.text() };
}

// Every secret seen is appended to a spike-only history file (same store, same protection), so the
// audit of a later session can still look for tokens that were revoked or expired since.
async function remember(entries, environment) {
  const history = (await loadAuthorization(environment, HISTORY)) ?? { secrets: [] };
  for (const [kind, value] of entries) {
    if (value && !history.secrets.some((secret) => secret.value === value)) history.secrets.push({ kind, value, at: new Date().toISOString() });
  }
  await saveAuthorization(history, environment, HISTORY);
}

function tryOpenBrowser(url) {
  const attempts = [];
  const launch = (command, args) => {
    try {
      const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
      child.on('error', () => {});
      child.unref();
      attempts.push(command);
    } catch { /* not available */ }
  };
  if (process.platform === 'win32') launch('rundll32.exe', ['url.dll,FileProtocolHandler', url]);
  else if (process.platform === 'darwin') launch('open', [url]);
  else {
    let wsl = false;
    try { wsl = /microsoft/i.test(fs.readFileSync('/proc/version', 'utf8')); } catch { /* not Linux */ }
    if (wsl) launch('/mnt/c/Windows/System32/rundll32.exe', ['url.dll,FileProtocolHandler', url]);
    else launch('xdg-open', [url]);
  }
  return attempts;
}

const PAGE = (title) => `<!doctype html><meta charset="utf-8"><title>Estúdio</title><p style="font:18px sans-serif;margin:3em">${title}</p>`;

export async function startAuthorization(environment) {
  const client = clientOf(environment);
  if (!client.id || !client.secret) {
    return { ok: false, reason: 'missing-client', message: 'The Google client ID or client secret is not set yet. Both are pasted in the plugin configuration (/plugin configure).' };
  }
  if (memory.pending?.server) memory.pending.server.close();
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
    if (url.pathname !== '/') { response.writeHead(404).end(); return; }
    const answer = (status, title) => response.writeHead(status, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE(title));
    if (url.searchParams.get('state') !== state) { answer(400, 'Este endereço não pertence a esta autorização.'); return; }
    if (url.searchParams.get('error')) {
      answer(200, 'A autorização não foi concedida. Pode fechar esta aba.');
      finish({ ok: false, reason: 'denied', googleError: url.searchParams.get('error') });
      return;
    }
    const code = url.searchParams.get('code');
    try {
      const exchange = await postForm(TOKEN_ENDPOINT, {
        code, client_id: client.id, client_secret: client.secret, redirect_uri: pending.redirectUri,
        grant_type: 'authorization_code', code_verifier: verifier,
      });
      if (!exchange.ok) {
        answer(200, 'O Google recusou a troca do código. Volte ao Claude.');
        finish({ ok: false, reason: 'exchange-refused', google: errorShape(exchange.status, exchange.text) });
        return;
      }
      const tokens = JSON.parse(exchange.text);
      memory.accessToken = tokens.access_token;
      memory.accessExpiresAt = Date.now() + (Number(tokens.expires_in) || 0) * 1000;
      await remember([['authorization-code', code], ['access-token', tokens.access_token], ['refresh-token', tokens.refresh_token]], environment);
      if (tokens.refresh_token) {
        await saveAuthorization({
          refreshToken: tokens.refresh_token, scope: tokens.scope, grantedAt: new Date().toISOString(), clientId: client.id,
        }, environment);
      }
      answer(200, 'Pronto: o Estúdio recebeu a autorização. Pode fechar esta aba e voltar ao Claude.');
      finish({
        ok: true,
        refreshTokenReceived: Boolean(tokens.refresh_token),
        scopesGranted: (tokens.scope ?? '').split(' ').filter(Boolean),
        accessTokenLifetimeSeconds: Number(tokens.expires_in) || null,
        refreshTokenExpiresInSeconds: tokens.refresh_token_expires_in ?? null,
        store: storeFacts(environment),
      });
    } catch (error) {
      answer(500, 'Algo falhou ao guardar a autorização. Volte ao Claude.');
      finish({ ok: false, reason: 'failed', message: error.message.replace(/[A-Za-z0-9._\/-]{40,}/g, '[redacted]') });
    }
  });

  await new Promise((resolve, reject) => {
    pending.server.once('error', reject);
    pending.server.listen(0, LOOPBACK, resolve);
  });
  pending.redirectUri = `${LOOPBACK_SCHEME}//${LOOPBACK}:${pending.server.address().port}`;
  pending.timer = setTimeout(() => finish({ ok: false, reason: 'timed-out', message: 'No answer from the browser within 15 minutes.' }), LISTEN_LIMIT_MS);
  pending.timer.unref();
  memory.pending = pending;

  const url = new URL(AUTH_ENDPOINT);
  for (const [name, value] of Object.entries({
    client_id: client.id, redirect_uri: pending.redirectUri, response_type: 'code', scope: SCOPES.join(' '),
    code_challenge: challenge, code_challenge_method: 'S256', state, access_type: 'offline', prompt: 'consent',
  })) url.searchParams.set(name, value);
  const opened = tryOpenBrowser(url.toString());
  return {
    ok: true, url: url.toString(), redirectUri: pending.redirectUri, browserLaunchAttempted: opened,
    message: 'Open the URL in the browser, sign in and allow. Then call google_authorize_wait.',
  };
}

export async function waitAuthorization({ seconds = 300 }) {
  if (!memory.pending) return { ok: false, reason: 'nothing-pending', message: 'No authorization was started in this session.' };
  const limit = Math.min(Math.max(Number(seconds) || 300, 5), 900) * 1000;
  const timeout = new Promise((resolve) => { setTimeout(() => resolve({ ok: false, reason: 'still-waiting', message: 'The browser has not answered yet; call again to keep waiting.' }), limit).unref(); });
  return Promise.race([memory.pending.outcome, timeout]);
}

async function refreshAccessToken(environment) {
  const stored = await loadAuthorization(environment);
  if (!stored?.refreshToken) return { ok: false, reason: 'not-connected', message: 'No authorization is stored.' };
  const client = clientOf(environment);
  const answer = await postForm(TOKEN_ENDPOINT, {
    client_id: client.id, client_secret: client.secret, refresh_token: stored.refreshToken, grant_type: 'refresh_token',
  });
  if (!answer.ok) return { ok: false, reason: 'refresh-refused', google: errorShape(answer.status, answer.text) };
  const tokens = JSON.parse(answer.text);
  memory.accessToken = tokens.access_token;
  memory.accessExpiresAt = Date.now() + (Number(tokens.expires_in) || 0) * 1000;
  await remember([['access-token', tokens.access_token], ['refresh-token', tokens.refresh_token]], environment);
  return { ok: true };
}

const isoDay = (date) => date.toISOString().slice(0, 10);

async function getJson(url, accessToken) {
  const response = await fetch(url, { headers: { authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  const text = await response.text();
  return response.ok ? { ok: true, body: JSON.parse(text) } : { ok: false, google: errorShape(response.status, text) };
}

// mode: auto (memory while valid, else refresh), refresh (always refresh), cached (memory only).
export async function readNumbers({ mode = 'auto' }, environment) {
  let tokenSource = 'memory';
  if (mode === 'cached') {
    if (!memory.accessToken) return { ok: false, reason: 'no-cached-token', message: 'This server holds no access token in memory.' };
  } else if (mode === 'refresh' || !memory.accessToken || Date.now() > memory.accessExpiresAt - 60000) {
    const refreshed = await refreshAccessToken(environment);
    if (!refreshed.ok) return refreshed;
    tokenSource = 'refreshed';
  }
  const channels = await getJson(CHANNELS_ENDPOINT, memory.accessToken);
  if (!channels.ok) return { ok: false, reason: 'youtube-refused', tokenSource, google: channels.google };
  const end = new Date();
  const start = new Date(end.getTime() - 28 * 86400000);
  const analyticsUrl = new URL(ANALYTICS_ENDPOINT);
  for (const [name, value] of Object.entries({ ids: 'channel==MINE', startDate: isoDay(start), endDate: isoDay(end), metrics: 'views' })) analyticsUrl.searchParams.set(name, value);
  const analytics = await getJson(analyticsUrl.toString(), memory.accessToken);
  return {
    ok: channels.ok && analytics.ok,
    tokenSource,
    channelViewCount: channels.body.items?.[0]?.statistics?.viewCount ?? null,
    last28DaysViews: analytics.ok ? analytics.body.rows?.[0]?.[0] ?? 0 : null,
    analyticsError: analytics.ok ? undefined : analytics.google,
    window: { startDate: isoDay(start), endDate: isoDay(end) },
  };
}

export async function revokeAuthorization({ forgetFile = true }, environment) {
  const stored = await loadAuthorization(environment);
  if (!stored?.refreshToken) return { ok: false, reason: 'not-connected', message: 'No authorization is stored.' };
  const answer = await postForm(REVOKE_ENDPOINT, { token: stored.refreshToken });
  const forgotten = forgetFile ? forgetAuthorization(environment) : false;
  return {
    ok: answer.ok, httpStatus: answer.status, google: answer.ok ? undefined : errorShape(answer.status, answer.text),
    storedFileDeleted: forgotten, accessTokenKeptInMemory: Boolean(memory.accessToken),
  };
}

export async function authorizationStatus(environment) {
  const client = clientOf(environment);
  const history = await loadAuthorization(environment, HISTORY).catch(() => null);
  return {
    platform: process.platform,
    clientIdSet: Boolean(client.id),
    clientSecretSet: Boolean(client.secret),
    store: storeFacts(environment),
    accessTokenInMemory: Boolean(memory.accessToken),
    pendingAuthorization: Boolean(memory.pending && !memory.pending.settled),
    auditHistorySecrets: history?.secrets?.length ?? 0,
  };
}

function* filesUnder(folder) {
  let entries;
  try { entries = fs.readdirSync(folder, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    const full = path.join(folder, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) yield* filesUnder(full);
    else if (entry.isFile()) yield full;
  }
}

const occurrences = (buffer, needle) => {
  let count = 0;
  for (let at = buffer.indexOf(needle); at !== -1; at = buffer.indexOf(needle, at + needle.length)) count += 1;
  return count;
};

// Counts, per kind of secret, how often any value of that kind appears in the files under each
// folder. Returns only counts, the paths of the files that matched, and whether the token values
// start with the prefixes Google is believed to use; never a value.
export async function auditFolders({ folders = [] }, environment) {
  const history = (await loadAuthorization(environment, HISTORY).catch(() => null)) ?? { secrets: [] };
  const secrets = [...history.secrets];
  const stored = await loadAuthorization(environment).catch(() => null);
  if (stored?.refreshToken && !secrets.some((secret) => secret.value === stored.refreshToken)) secrets.push({ kind: 'refresh-token', value: stored.refreshToken });
  const client = clientOf(environment);
  if (client.secret) secrets.push({ kind: 'client-secret', value: client.secret });
  const storeDir = path.resolve(storeFolder(environment));
  const kinds = [...new Set(secrets.map((secret) => secret.kind))];
  const report = { secretsKnown: Object.fromEntries(kinds.map((kind) => [kind, secrets.filter((secret) => secret.kind === kind).length])), folders: [] };
  report.prefixes = {
    refreshTokensStartWith1Slash: secrets.filter((secret) => secret.kind === 'refresh-token').map((secret) => secret.value.startsWith('1//')),
    accessTokensStartWithYa29: secrets.filter((secret) => secret.kind === 'access-token').map((secret) => secret.value.startsWith('ya29.')),
  };
  for (const folder of folders) {
    const root = path.resolve(folder);
    const result = { folder: root, filesScanned: 0, filesSkippedTooLarge: 0, hits: {} };
    if (root === storeDir || root.startsWith(storeDir + path.sep)) result.note = 'This is the store folder itself.';
    for (const file of filesUnder(root)) {
      const size = fs.statSync(file).size;
      if (size > MAX_AUDIT_FILE_BYTES) { result.filesSkippedTooLarge += 1; continue; }
      result.filesScanned += 1;
      const content = fs.readFileSync(file);
      for (const secret of secrets) {
        const count = occurrences(content, Buffer.from(secret.value, 'utf8'));
        if (!count) continue;
        result.hits[secret.kind] ??= { total: 0, files: {} };
        result.hits[secret.kind].total += count;
        const relative = path.relative(root, file);
        result.hits[secret.kind].files[relative] = (result.hits[secret.kind].files[relative] ?? 0) + count;
      }
    }
    report.folders.push(result);
  }
  return report;
}

export function forgetAuditHistory(environment) {
  return { deleted: forgetAuthorization(environment, HISTORY) };
}

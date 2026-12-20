import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { callTool, openSession, startProvider } from './mcp-session.mjs';

export const CLIENT_ID = 'client-id-0123456789.apps.example';
export const CLIENT_SECRET = 'GOCSPX-never-leak-THIS-0123456789';
export const OWN_CHANNEL = 'UCownchannel0000000000';
export const OTHER_CHANNEL = 'UCotherchannel00000000';
export const OWN_VIDEO = 'ownVideo001';
export const OTHER_VIDEO = 'otherVideo2';
export const EMPTY_VIDEO = 'emptyVideo3';
export const OWN_VIDEO_URL = `https://www.youtube.com/watch?v=${OWN_VIDEO}`;
export const PUBLISHED_ON = '2026-12-01';
export const AFTER_28_DAYS = '2026-12-29T12:00:00.000Z';
export const AFTER_10_DAYS = '2026-12-11T12:00:00.000Z';

export const READ_SCOPES = [
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
];

const sha256Base64Url = (text) => crypto.createHash('sha256').update(text).digest('base64url');
const json = (response, status, body) => {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
};

const revokedGrant = { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' };
const echoing = (body, request) => (request.headers.authorization ? { error: { ...body.error, message: `${body.error.message} Got ${request.headers.authorization}` } } : body);
const unauthenticated = { error: { code: 401, message: 'Request had invalid authentication credentials.', status: 'UNAUTHENTICATED', errors: [{ reason: 'authError' }] } };
const serviceDisabled = { error: { code: 403, message: 'YouTube Reporting API has not been used in project 123 before or it is disabled.', status: 'PERMISSION_DENIED', details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'SERVICE_DISABLED', domain: 'googleapis.com' }] } };
const quotaEnded = { error: { code: 403, message: 'The request cannot be completed because you have exceeded your quota.', errors: [{ reason: 'quotaExceeded', domain: 'youtube.quota' }] } };

const DEFAULT_ANALYTICS = {
  7: [[1240, 38.5]],
  28: [[5800, 41.5]],
};

export const OWN_VIDEO_LENGTH = 'PT10M';
export const OWN_VIDEO_SECONDS = 600;
const RETENTION_HEADERS = [{ name: 'elapsedVideoTimeRatio' }, { name: 'audienceWatchRatio' }, { name: 'relativeRetentionPerformance' }];

export const retentionRows = (audience, relative) => audience.flatMap((value, index) => (value === undefined ? [] : [[(index + 1) / 100, value, relative[index]]]));

export const DEFAULT_AUDIENCE = Array.from({ length: 100 }, (_, index) => Math.round((0.95 - 0.002 * index - (index >= 44 ? 0.12 : 0)) * 1e6) / 1e6);
export const REACH_REPORT = 'channel_reach_basic_a1';
const REACH_HEADER = 'date,channel_id,video_id,video_thumbnail_impressions,video_thumbnail_impressions_ctr';
const REPORT_DAY_MS = 86400000;

export const reachCsv = (day, rows, header = REACH_HEADER) => [header, ...rows.map(({ video, impressions, ctr, channel = OWN_CHANNEL }) => `${day.replaceAll('-', '')},${channel},${video},${impressions},${ctr ?? ''}`)].join('\n');

export const reachReport = (day, rows, { id = `report-${day}`, createdAt = `${new Date(Date.parse(day) + 2 * REPORT_DAY_MS + 6 * 3600000).toISOString()}`, csv, ...flags } = {}) => ({
  id,
  startTime: `${day}T08:00:00Z`,
  endTime: `${new Date(Date.parse(day) + REPORT_DAY_MS).toISOString().slice(0, 10)}T08:00:00Z`,
  createTime: createdAt,
  csv: csv ?? reachCsv(day, rows),
  ...flags,
});

export const DEFAULT_RELATIVE = Array.from({ length: 100 }, () => 0.6);
const DEFAULT_RETENTION = retentionRows(DEFAULT_AUDIENCE, DEFAULT_RELATIVE);

export async function startFakeGoogle(options = {}) {
  const state = {
    codes: new Map(),
    refreshTokens: new Map(),
    accessTokens: new Set(),
    revoked: new Set(),
    counter: 0,
    refreshFails: false,
    quotaEnded: false,
    refreshExpiresIn: 604799,
    grantedScopes: READ_SCOPES,
    echoCredentials: false,
    videos: new Map([[OWN_VIDEO, OWN_CHANNEL], [OTHER_VIDEO, OTHER_CHANNEL], [EMPTY_VIDEO, OWN_CHANNEL]]),
    analytics: new Map([[OWN_VIDEO, DEFAULT_ANALYTICS], [OTHER_VIDEO, DEFAULT_ANALYTICS], [EMPTY_VIDEO, {}]]),
    retention: new Map([[OWN_VIDEO, DEFAULT_RETENTION], [OTHER_VIDEO, DEFAULT_RETENTION]]),
    reportJobs: [],
    reports: [],
    reportingDisabled: false,
    reportPageSize: 100,
    lengths: new Map([[OWN_VIDEO, OWN_VIDEO_LENGTH], [OTHER_VIDEO, OWN_VIDEO_LENGTH], [EMPTY_VIDEO, OWN_VIDEO_LENGTH]]),
    ...options,
  };
  const issued = [];
  const issue = (kind) => {
    state.counter += 1;
    const value = kind === 'refresh' ? `1//fake-refresh-token-${state.counter}-SECRET` : `ya29.fake-access-token-${state.counter}-SECRET`;
    issued.push(value);
    return value;
  };

  const tokenEndpoint = (form, response) => {
    if (form.get('client_id') !== CLIENT_ID || form.get('client_secret') !== CLIENT_SECRET) return json(response, 401, { error: 'invalid_client' });
    if (form.get('grant_type') === 'authorization_code') {
      const grant = state.codes.get(form.get('code'));
      const verified = grant && sha256Base64Url(form.get('code_verifier') ?? '') === grant.challenge && form.get('redirect_uri') === grant.redirectUri;
      if (!verified) return json(response, 400, { error: 'invalid_grant', error_description: 'Bad Request' });
      state.codes.delete(form.get('code'));
      const refreshToken = issue('refresh');
      const accessToken = issue('access');
      state.refreshTokens.set(refreshToken, true);
      state.accessTokens.add(accessToken);
      return json(response, 200, {
        access_token: accessToken, expires_in: 3599, refresh_token: refreshToken, scope: state.grantedScopes.join(' '), token_type: 'Bearer', refresh_token_expires_in: state.refreshExpiresIn,
      });
    }
    const refreshToken = form.get('refresh_token');
    if (state.refreshFails || state.revoked.has(refreshToken) || !state.refreshTokens.has(refreshToken)) return json(response, 400, revokedGrant);
    const accessToken = issue('access');
    state.accessTokens.add(accessToken);
    return json(response, 200, { access_token: accessToken, expires_in: 3599, scope: READ_SCOPES.join(' '), token_type: 'Bearer' });
  };

  const reportsOf = (url) => {
    const [, video] = /^video==(.+)$/.exec(url.searchParams.get('filters') ?? '') ?? [];
    const days = (Date.parse(url.searchParams.get('endDate')) - Date.parse(url.searchParams.get('startDate'))) / 86400000 + 1;
    return state.analytics.get(video)?.[days];
  };

  const pageOf = (items, url, key) => {
    const size = state.reportPageSize;
    const from = Number(url.searchParams.get('pageToken') ?? 0);
    const page = items.slice(from, from + size);
    return { [key]: page, ...(from + size < items.length && { nextPageToken: String(from + size) }) };
  };

  const reporting = (request, url, received, response) => {
    const path = url.pathname.replace(/^\/reporting/, '');
    if (state.reportingDisabled) return json(response, 403, serviceDisabled);
    if (path === '/v1/jobs' && request.method === 'POST') {
      const job = JSON.parse(received.body);
      if (state.reportJobs.some((other) => other.reportTypeId === job.reportTypeId)) return json(response, 409, { error: { code: 409, message: 'The job already exists.', status: 'ALREADY_EXISTS' } });
      const created = { id: `job-${state.reportJobs.length + 1}`, reportTypeId: job.reportTypeId, name: job.name, createTime: '2026-12-01T10:00:00Z' };
      state.reportJobs.push(created);
      return json(response, 200, created);
    }
    if (path === '/v1/jobs' && state.hideJobsOnce) {
      state.hideJobsOnce = false;
      return json(response, 200, {});
    }
    if (path === '/v1/jobs') return json(response, 200, pageOf(state.reportJobs, url, 'jobs'));
    const listed = /^\/v1\/jobs\/([^/]+)\/reports$/.exec(path);
    if (listed) {
      if (!state.reportJobs.some((job) => job.id === listed[1])) return json(response, 404, { error: { code: 404, message: 'The job does not exist.' } });
      const after = url.searchParams.get('createdAfter');
      const since = url.searchParams.get('startTimeAtOrAfter');
      const visible = state.reports
        .filter((report) => !report.expired && (!after || Date.parse(report.createTime) > Date.parse(after)) && (!since || Date.parse(report.startTime) >= Date.parse(since)))
        .map(({ id, startTime, endTime, createTime, downloadUrl }) => ({
          id, jobId: listed[1], startTime, endTime, createTime, downloadUrl: downloadUrl ?? `${provider.url}/reporting/v1/media/${id}?alt=media`,
        }));
      return json(response, 200, pageOf(visible, url, 'reports'));
    }
    const media = /^\/v1\/media\/([^/]+)$/.exec(path);
    const report = media && state.reports.find((other) => other.id === media[1]);
    if (!report || report.vanished) return json(response, 404, { error: { code: 404, message: 'The report is not available.' } });
    response.writeHead(200, { 'content-type': 'text/csv' });
    return response.end(report.csv);
  };

  const respond = (request, response, received) => {
    const url = new URL(request.url, 'http://fake');
    const form = new URLSearchParams(received.body);
    if (request.method === 'POST' && url.pathname === '/oauth/token') return tokenEndpoint(form, response);
    if (request.method === 'POST' && url.pathname === '/oauth/revoke') {
      state.revoked.add(form.get('token'));
      state.refreshTokens.delete(form.get('token'));
      return json(response, 200, {});
    }
    const bearer = /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1];
    const echo = (body) => (state.echoCredentials ? echoing(body, request) : body);
    if (!state.accessTokens.has(bearer) || [...state.revoked].some((token) => token === bearer)) return json(response, 401, echo(unauthenticated));
    if (state.quotaEnded) return json(response, 403, echo(quotaEnded));
    if (url.pathname.startsWith('/reporting/')) return reporting(request, url, received, response);
    if (url.pathname.endsWith('/youtube/v3/channels')) return json(response, 200, { items: [{ id: OWN_CHANNEL }] });
    if (url.pathname.endsWith('/youtube/v3/videos')) {
      const channelId = state.videos.get(url.searchParams.get('id'));
      const id = url.searchParams.get('id');
      const contentDetails = state.lengths.has(id) ? { duration: state.lengths.get(id) } : {};
      return json(response, 200, { items: channelId ? [{ id, snippet: { channelId }, contentDetails }] : [] });
    }
    if (url.pathname.endsWith('/v2/reports') && url.searchParams.get('dimensions') === 'elapsedVideoTimeRatio') {
      const [, video] = /^video==(.+)$/.exec(url.searchParams.get('filters') ?? '') ?? [];
      const rows = state.retention.get(video);
      return json(response, 200, { columnHeaders: RETENTION_HEADERS, ...(rows && { rows }) });
    }
    if (url.pathname.endsWith('/v2/reports')) {
      const rows = reportsOf(url);
      return json(response, 200, { columnHeaders: [{ name: 'views' }, { name: 'averageViewPercentage' }], ...(rows && { rows }) });
    }
    return json(response, 404, { error: { code: 404, message: 'not found' } });
  };

  const provider = await startProvider(respond);
  return {
    state,
    requests: provider.requests,
    close: provider.close,
    secrets: () => [...issued],
    environment: () => ({
      GOOGLE_CLIENT_ID: CLIENT_ID,
      GOOGLE_CLIENT_SECRET: CLIENT_SECRET,
      ESTUDIO_GOOGLE_OAUTH_BASE_URL: `${provider.url}/oauth`,
      ESTUDIO_YOUTUBE_BASE_URL: `${provider.url}/data`,
      ESTUDIO_YOUTUBE_ANALYTICS_BASE_URL: `${provider.url}/analytics`,
      ESTUDIO_YOUTUBE_REPORTING_BASE_URL: `${provider.url}/reporting`,
    }),
    grantCode(code, { challenge, redirectUri }) {
      state.codes.set(code, { challenge, redirectUri });
    },
  };
}

const temporaryFolders = [];

export function freshHome() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-google-home-'));
  temporaryFolders.push(home);
  return home;
}

export const removeTemporaryFolders = () => temporaryFolders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true }));

export const answerOf = (result) => result.structuredContent ?? JSON.parse(result.content[0].text);

export async function openGoogleSession(fake, { home = freshHome(), environment = {}, launch = [] } = {}) {
  const authFolder = path.join(home, 'authorization');
  const session = await openSession({
    ...fake.environment(), ESTUDIO_GOOGLE_AUTH_DIR: authFolder, HOME: home, ...environment,
  }, ...launch);
  return { ...session, home, authFolder };
}

export async function signIn(fake, server, { code = 'fake-authorization-code-SECRET' } = {}) {
  const started = answerOf(await callTool(server, 'youtube_connect_start', { avisoAceito: true }));
  const consent = new URL(started.url);
  fake.grantCode(code, { challenge: consent.searchParams.get('code_challenge'), redirectUri: consent.searchParams.get('redirect_uri') });
  const returned = new URL(consent.searchParams.get('redirect_uri'));
  returned.searchParams.set('code', code);
  returned.searchParams.set('state', consent.searchParams.get('state'));
  await fetch(returned);
  return { started, consent, connected: answerOf(await callTool(server, 'youtube_connect_wait', { seconds: 20 })) };
}

export const readArgs = (extra = {}) => ({ video: OWN_VIDEO_URL, publicadoEm: PUBLISHED_ON, ...extra });

export const readNumbers = async (server, extra = {}) => answerOf(await callTool(server, 'youtube_read_numbers', readArgs(extra)));

export const readReach = async (server, extra = {}) => answerOf(await callTool(server, 'youtube_read_reach', readArgs(extra)));

export const switchOnReach = async (server) => answerOf(await callTool(server, 'youtube_reach_switch_on', {}));

export const readRetention = async (server, extra = {}) => answerOf(await callTool(server, 'youtube_read_retention', readArgs(extra)));

export async function connectedTo(options = {}, environment = { ESTUDIO_NOW: AFTER_28_DAYS }) {
  const fake = await startFakeGoogle(options);
  const session = await openGoogleSession(fake, { environment });
  await signIn(fake, session.server);
  return { fake, ...session };
}

export async function refusedBy(server, tool, extra) {
  const result = await callTool(server, tool, readArgs(extra));
  assert.equal(result.isError, true);
  return answerOf(result);
}

export const filesUnder = (folder) => fs.readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.join(entry.parentPath, entry.name));

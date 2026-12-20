import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { callTool } from './support/mcp-session.mjs';
import {
  AFTER_28_DAYS, CLIENT_SECRET, OTHER_VIDEO, OWN_VIDEO, REACH_REPORT, answerOf, filesUnder, freshHome, openGoogleSession, readNumbers, readReach, readRetention, reachReport, removeTemporaryFolders, signIn, startFakeGoogle, switchOnReach,
} from './support/fake-google.mjs';
import { callsOfStandInPowershell, placeStandInPowershell } from './support/stand-in-powershell.mjs';

after(removeTemporaryFolders);

const NOW_28 = { ESTUDIO_NOW: AFTER_28_DAYS };
const supportFile = (name) => path.join(import.meta.dirname, 'support', name);
const AUTHORIZATION_CODE = 'fake-authorization-code-SECRET';

async function recordedSession(fake, { home = freshHome(), environment = {} } = {}) {
  const log = path.join(home, 'fetch-log.jsonl');
  const session = await openGoogleSession(fake, {
    home,
    environment: { ...NOW_28, ESTUDIO_TEST_FETCH_LOG: log, ESTUDIO_TEST_FETCH_ALLOWED_URL: fake.environment().ESTUDIO_YOUTUBE_BASE_URL, ...environment },
    launch: [process.execPath, ['--import', supportFile('record-fetch.mjs'), path.join(import.meta.dirname, '..', 'plugin', 'estudio', 'mcp', 'server.mjs')]],
  });
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []);
  return { ...session, calls };
}

const youtubeToolNames = async (server) => (await server.request('tools/list', {})).result.tools.map((tool) => tool.name).filter((name) => name.startsWith('youtube_')).sort();

const READ_PATH = /^\/(data|analytics|reporting)\//;
const JOB_CREATION_PATH = '/reporting/v1/jobs';
const AUTHORIZATION_PATHS = ['/oauth/token', '/oauth/revoke'];
const GRANT_TYPES = ['authorization_code', 'refresh_token'];

const isJobCreation = (request) => request.method === 'POST' && new URL(request.url, 'http://fake').pathname === JOB_CREATION_PATH;

function assertReadsOnly(requests) {
  for (const request of requests) {
    const { pathname } = new URL(request.url, 'http://fake');
    if (isJobCreation(request)) {
      const job = JSON.parse(request.body);
      assert.deepEqual(Object.keys(job).sort(), ['name', 'reportTypeId']);
      assert.equal(job.reportTypeId, REACH_REPORT);
    } else if (READ_PATH.test(pathname)) {
      assert.equal(request.method, 'GET', `${request.method} ${pathname} is not a read`);
      assert.equal(request.body, '');
    } else {
      assert.ok(AUTHORIZATION_PATHS.includes(pathname), `${pathname} is neither a read nor part of the authorization`);
      assert.equal(request.method, 'POST');
      const grant = new URLSearchParams(request.body).get('grant_type');
      if (pathname === '/oauth/token') assert.ok(GRANT_TYPES.includes(grant), `grant ${grant}`);
    }
  }
}

const SCENARIOS = {
  youtube_status: async ({ server }) => callTool(server, 'youtube_status', {}),
  youtube_connect_start: async ({ server }) => callTool(server, 'youtube_connect_start', { avisoAceito: true }),
  youtube_connect_wait: async ({ fake, server }) => (await signIn(fake, server)).connected,
  youtube_read_numbers: async ({ server }) => readNumbers(server),
  youtube_read_retention: async ({ server }) => readRetention(server),
  youtube_reach_switch_on: async ({ server }) => switchOnReach(server),
  youtube_read_reach: async ({ fake, server }) => {
    fake.state.reportJobs.push({ id: 'job-1', reportTypeId: REACH_REPORT, name: 'made earlier' });
    fake.state.reports.push(reachReport('2026-12-01', [{ video: OWN_VIDEO, impressions: 10, ctr: 1 }]));
    return readReach(server);
  },
  youtube_disconnect: async ({ server }) => callTool(server, 'youtube_disconnect', {}),
};
const NEEDS_CONNECTION = new Set(['youtube_read_numbers', 'youtube_read_retention', 'youtube_reach_switch_on', 'youtube_read_reach', 'youtube_disconnect']);

test('every YouTube tool of the server has a scenario in this file', async () => {
  const { server } = await openGoogleSession(await startFakeGoogle());

  assert.deepEqual(await youtubeToolNames(server), Object.keys(SCENARIOS).sort());
});

for (const [name, scenario] of Object.entries(SCENARIOS)) {
  test(`${name} sends no request other than a read to YouTube, and only the token and revoke calls to Google's sign-in service`, async () => {
    const fake = await startFakeGoogle();
    const session = await recordedSession(fake);
    if (NEEDS_CONNECTION.has(name)) await signIn(fake, session.server);
    const before = fake.requests.length;

    await scenario({ fake, ...session });

    assertReadsOnly(fake.requests.slice(before));
    assert.equal(fake.requests.slice(before).filter(isJobCreation).length, name === 'youtube_reach_switch_on' ? 1 : 0, `${name} and the creation of the report job`);
    assert.ok(session.calls().every((call) => call.host === new URL(fake.environment().ESTUDIO_YOUTUBE_BASE_URL).host));
  });
}

test('a whole session of reading, failing and disconnecting asks YouTube for reads only and never for another host', async () => {
  const fake = await startFakeGoogle();
  const session = await recordedSession(fake);
  await signIn(fake, session.server);

  await readNumbers(session.server);
  await readRetention(session.server);
  await switchOnReach(session.server);
  await switchOnReach(session.server);
  fake.state.reports.push(reachReport('2026-12-01', [{ video: OWN_VIDEO, impressions: 10, ctr: 1 }]));
  await readReach(session.server);
  await readReach(session.server);
  await readNumbers(session.server, { video: OTHER_VIDEO });
  fake.state.quotaEnded = true;
  await readNumbers(session.server);
  await callTool(session.server, 'youtube_disconnect', {});

  assertReadsOnly(fake.requests);
  assert.equal(fake.requests.filter(isJobCreation).length, 1);
  assert.ok(fake.requests.some((request) => request.url.includes('/analytics/')));
  assert.ok(fake.requests.some((request) => request.url.includes('/reporting/v1/media/')));
  assert.ok(session.calls().length > 0);
});

test('no token, code or client secret reaches an answer, an error, the protocol output or any file but the store', async () => {
  const fake = await startFakeGoogle({ echoCredentials: true });
  const { server, home, authFolder } = await openGoogleSession(fake, { environment: NOW_28 });
  const answers = [];
  const keep = (result) => {
    answers.push(JSON.stringify(result));
    return result;
  };

  keep(await callTool(server, 'youtube_status', {}));
  const { started, connected } = await signIn(fake, server, { code: AUTHORIZATION_CODE });
  answers.push(JSON.stringify(started), JSON.stringify(connected));
  keep(await callTool(server, 'youtube_read_numbers', { video: 'ownVideo001', publicadoEm: '2026-12-01' }));
  keep(await callTool(server, 'youtube_read_retention', { video: 'ownVideo001', publicadoEm: '2026-12-01' }));
  keep(await callTool(server, 'youtube_reach_switch_on', {}));
  fake.state.reports.push(reachReport('2026-12-01', [{ video: OWN_VIDEO, impressions: 10, ctr: 1 }]));
  keep(await callTool(server, 'youtube_read_reach', { video: 'ownVideo001', publicadoEm: '2026-12-01' }));
  fake.state.accessTokens.clear();
  fake.state.quotaEnded = true;
  keep(await callTool(server, 'youtube_read_numbers', { video: 'ownVideo001', publicadoEm: '2026-12-01' }));
  keep(await callTool(server, 'youtube_read_retention', { video: 'ownVideo001', publicadoEm: '2026-12-01' }));
  keep(await callTool(server, 'youtube_read_reach', { video: 'ownVideo001', publicadoEm: '2026-12-01' }));
  keep(await callTool(server, 'youtube_reach_switch_on', {}));
  keep(await callTool(server, 'youtube_status', {}));
  const listing = JSON.stringify(await server.request('tools/list', {}));
  const refreshToken = fake.secrets().find((secret) => secret.startsWith('1//'));
  const stored = filesUnder(home);

  const secrets = [...fake.secrets(), CLIENT_SECRET, AUTHORIZATION_CODE];
  const { stdout, stderr } = server.output();
  for (const secret of secrets) {
    assert.ok(!stdout.includes(secret), `the protocol output carries ${secret.slice(0, 8)}`);
    assert.ok(!listing.includes(secret));
    assert.ok(!answers.join('\n').includes(secret));
    assert.ok(!stderr.includes(secret));
  }
  assert.equal(stderr, '');
  assert.deepEqual(stored.map((file) => path.dirname(file)), [authFolder]);
  const holding = (secret) => stored.filter((file) => fs.readFileSync(file, 'utf8').includes(secret));
  assert.equal(holding(refreshToken).length, 1);
  for (const secret of secrets.filter((value) => value !== refreshToken)) assert.deepEqual(holding(secret), []);
});

test('disconnecting revokes the authorization at Google, deletes it here and leaves nothing that can read the channel again', async () => {
  const fake = await startFakeGoogle();
  const first = await openGoogleSession(fake, { environment: NOW_28 });
  await signIn(fake, first.server);
  const refreshToken = fake.secrets().find((secret) => secret.startsWith('1//'));

  const answer = answerOf(await callTool(first.server, 'youtube_disconnect', {}));
  const revoke = fake.requests.findLast((request) => request.url.endsWith('/oauth/revoke'));
  const sameSession = answerOf(await callTool(first.server, 'youtube_read_numbers', { video: 'ownVideo001', publicadoEm: '2026-12-01' }));
  await first.server.stop();
  const restarted = await openGoogleSession(fake, { home: first.home, environment: NOW_28 });
  const afterRestart = answerOf(await callTool(restarted.server, 'youtube_read_numbers', { video: 'ownVideo001', publicadoEm: '2026-12-01' }));
  const status = answerOf(await callTool(restarted.server, 'youtube_status', {}));

  assert.equal(answer.disconnected, true);
  assert.equal(answer.revokedAtGoogle, true);
  assert.equal(answer.esquecerLeituras, true);
  assert.equal(new URLSearchParams(revoke.body).get('token'), refreshToken);
  assert.equal(fake.state.refreshTokens.has(refreshToken), false);
  assert.deepEqual(filesUnder(first.home), []);
  assert.equal(sameSession.reason, 'not-connected');
  assert.equal(afterRestart.reason, 'not-connected');
  assert.equal(status.connected, false);
});

test('disconnecting while Google cannot be reached still deletes the authorization here and says where she removes the access', async () => {
  const fake = await startFakeGoogle();
  const { server, home } = await openGoogleSession(fake, { environment: NOW_28 });
  await signIn(fake, server);
  await fake.close();

  const answer = answerOf(await callTool(server, 'youtube_disconnect', {}));

  assert.equal(answer.disconnected, true);
  assert.equal(answer.revokedAtGoogle, false);
  assert.match(answer.message, /myaccount\.google\.com\/connections/);
  assert.deepEqual(filesUnder(home), []);
});

test('disconnecting a channel that was never connected is harmless and calls nobody', async () => {
  const fake = await startFakeGoogle();
  const { server } = await openGoogleSession(fake);

  const answer = answerOf(await callTool(server, 'youtube_disconnect', {}));

  assert.equal(answer.hadAuthorization, false);
  assert.equal(fake.requests.length, 0);
});

test('without a folder override the authorization is kept in the configuration folder of the user, mode 600 in 700', async () => {
  const fake = await startFakeGoogle();
  const { server, home } = await openGoogleSession(fake, { environment: { ...NOW_28, ESTUDIO_GOOGLE_AUTH_DIR: '' } });

  await signIn(fake, server);

  const file = path.join(home, '.config', 'estudio', 'google-authorization.json');
  assert.deepEqual(filesUnder(home), [file]);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(fs.statSync(path.dirname(file)).mode & 0o777, 0o700);
});

test('on Windows the authorization is sealed by the system, the token goes on stdin and never in an argument, and a restart reads it', async () => {
  const fake = await startFakeGoogle();
  const home = freshHome();
  const { bin, log } = placeStandInPowershell(home);
  const onWindows = {
    ...NOW_28, ESTUDIO_GOOGLE_AUTH_DIR: '', USERPROFILE: home, PATH: `${bin}${path.delimiter}${process.env.PATH}`, ESTUDIO_TEST_POWERSHELL_LOG: log,
  };
  const launch = [process.execPath, ['--import', supportFile('pretend-windows.mjs'), path.join(import.meta.dirname, '..', 'plugin', 'estudio', 'mcp', 'server.mjs')]];
  const first = await openGoogleSession(fake, { home, environment: onWindows, launch });
  await signIn(fake, first.server);
  await first.server.stop();
  const refreshToken = fake.secrets().find((secret) => secret.startsWith('1//'));

  const second = await openGoogleSession(fake, { home, environment: onWindows, launch });
  const reading = await readNumbers(second.server);

  const file = path.join(home, '.estudio', 'google-authorization.dpapi');
  assert.ok(filesUnder(home).includes(file));
  assert.ok(!fs.readFileSync(file, 'utf8').includes(refreshToken));
  assert.equal(reading.ok, true);
  const calls = callsOfStandInPowershell(log);
  assert.ok(calls.some((call) => !call.unseal) && calls.some((call) => call.unseal));
  assert.ok(calls.every((call) => !JSON.stringify(call.argv).includes(refreshToken)));
});

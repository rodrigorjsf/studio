import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { callTool } from './support/mcp-session.mjs';
import {
  AFTER_10_DAYS, AFTER_28_DAYS, CLIENT_ID, EMPTY_VIDEO, OTHER_VIDEO, OWN_VIDEO, READ_SCOPES, answerOf, filesUnder, openGoogleSession, readArgs, readNumbers, removeTemporaryFolders, signIn, startFakeGoogle,
} from './support/fake-google.mjs';

after(removeTemporaryFolders);

const NOW_28 = { ESTUDIO_NOW: AFTER_28_DAYS };

test('connecting asks Google for the two read-only scopes over a loopback return with PKCE', async () => {
  const fake = await startFakeGoogle();
  const { server } = await openGoogleSession(fake, { environment: NOW_28 });

  const { started, consent, connected } = await signIn(fake, server);

  assert.equal(started.ok, true);
  assert.equal(consent.searchParams.get('client_id'), CLIENT_ID);
  assert.deepEqual(consent.searchParams.get('scope').split(' '), READ_SCOPES);
  assert.equal(consent.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(consent.searchParams.get('access_type'), 'offline');
  assert.equal(new URL(consent.searchParams.get('redirect_uri')).hostname, '127.0.0.1');
  assert.equal(connected.ok, true);
  assert.equal(connected.connected, true);
});

test('a valid reading answers the views at 7 and 28 days and the average percentage viewed', async () => {
  const fake = await startFakeGoogle();
  const { server } = await openGoogleSession(fake, { environment: NOW_28 });
  await signIn(fake, server);

  const reading = await readNumbers(server);

  assert.equal(reading.ok, true);
  assert.equal(reading.reason, 'read');
  assert.deepEqual(reading.leitura, {
    visualizacoes7dias: 1240, visualizacoes28dias: 5800, retencao: 41.5, retencaoDoMarco: '28dias',
  });
  assert.equal(reading.lidoEm, AFTER_28_DAYS);
  assert.ok(reading.message.length > 0);
});

test('a reading after a restart of the server needs no new sign-in', async () => {
  const fake = await startFakeGoogle();
  const first = await openGoogleSession(fake, { environment: NOW_28 });
  await signIn(fake, first.server);
  await first.server.stop();

  const { server } = await openGoogleSession(fake, { home: first.home, environment: NOW_28 });
  const reading = await readNumbers(server);

  assert.equal(reading.ok, true);
  assert.equal(reading.leitura.visualizacoes28dias, 5800);
});

test('a reading before the 28 days are over gives the 7 days and says the 28-day views are not ready', async () => {
  const fake = await startFakeGoogle();
  const { server } = await openGoogleSession(fake, { environment: { ESTUDIO_NOW: AFTER_10_DAYS } });
  await signIn(fake, server);

  const reading = await readNumbers(server);

  assert.equal(reading.ok, true);
  assert.deepEqual(reading.leitura, {
    visualizacoes7dias: 1240, visualizacoes28dias: null, retencao: 38.5, retencaoDoMarco: '7dias',
  });
  assert.deepEqual(reading.aindaNaoPronto, ['28dias']);
});

test('the refresh token is kept in one file of mode 600 in a folder of mode 700, and nowhere else', async () => {
  const fake = await startFakeGoogle();
  const { server, authFolder, home } = await openGoogleSession(fake, { environment: NOW_28 });
  await signIn(fake, server);

  const stored = filesUnder(home);
  assert.equal(stored.length, 1);
  assert.equal(path.dirname(stored[0]), authFolder);
  assert.equal(fs.statSync(stored[0]).mode & 0o777, 0o600);
  assert.equal(fs.statSync(authFolder).mode & 0o777, 0o700);
  const refreshToken = fake.secrets().find((secret) => secret.startsWith('1//'));
  assert.ok(fs.readFileSync(stored[0], 'utf8').includes(refreshToken));
  assert.ok(!fs.readFileSync(stored[0], 'utf8').includes('ya29.'));
});

test('the video is named by its address or its id and the answer is the same', async () => {
  const fake = await startFakeGoogle();
  const { server } = await openGoogleSession(fake, { environment: NOW_28 });
  await signIn(fake, server);

  const byAddress = await readNumbers(server, { video: `https://youtu.be/${OWN_VIDEO}?t=3` });
  const byId = await readNumbers(server, { video: OWN_VIDEO });

  assert.deepEqual(byAddress.leitura, byId.leitura);
});

test('a Vídeo that is not on YouTube is refused without calling Google', async () => {
  const fake = await startFakeGoogle();
  const { server } = await openGoogleSession(fake, { environment: NOW_28 });
  await signIn(fake, server);
  const before = fake.requests.length;

  const result = await callTool(server, 'youtube_read_numbers', { video: 'https://www.instagram.com/reel/C0ffee12345/', publicadoEm: '2026-12-01' });

  assert.equal(result.isError, true);
  assert.equal(answerOf(result).reason, 'not-youtube');
  assert.equal(fake.requests.length, before);
});

const refused = async (server, extra) => {
  const result = await callTool(server, 'youtube_read_numbers', readArgs(extra));
  assert.equal(result.isError, true);
  return answerOf(result);
};

const connected = async (options = {}, environment = NOW_28) => {
  const fake = await startFakeGoogle(options);
  const session = await openGoogleSession(fake, { environment });
  await signIn(fake, session.server);
  return { fake, ...session };
};

test('Google ending the authorization after its time is told apart from her removing it', async () => {
  const first = await connected({}, { ESTUDIO_NOW: AFTER_10_DAYS });
  await first.server.stop();
  first.fake.state.refreshFails = true;

  const later = await openGoogleSession(first.fake, { home: first.home, environment: NOW_28 });
  const expired = await refused(later.server);
  const soon = await openGoogleSession(first.fake, { home: first.home, environment: { ESTUDIO_NOW: AFTER_10_DAYS } });
  const status = answerOf(await callTool(soon.server, 'youtube_status', {}));

  assert.equal(expired.reason, 'authorization-expired');
  assert.equal(expired.esquecerLeituras, true);
  assert.equal(status.connected, false);
  assert.equal(status.endedBy, 'expired');
});

test('an authorization she removed on Google\'s side is told apart from one that ran out', async () => {
  const { fake, server } = await connected({}, { ESTUDIO_NOW: AFTER_10_DAYS });
  const refreshToken = fake.secrets().find((secret) => secret.startsWith('1//'));
  fake.state.revoked.add(refreshToken);
  fake.state.accessTokens.clear();

  const revoked = await refused(server);

  assert.equal(revoked.reason, 'authorization-revoked');
  assert.equal(revoked.esquecerLeituras, true);
});

test('once the authorization ended, the next readings do not call Google again and the status says who ended it', async () => {
  const { fake, server } = await connected({}, { ESTUDIO_NOW: AFTER_10_DAYS });
  fake.state.refreshFails = true;
  fake.state.accessTokens.clear();
  await refused(server);
  const calls = fake.requests.length;

  const again = await refused(server);
  const status = answerOf(await callTool(server, 'youtube_status', {}));

  assert.equal(again.reason, 'authorization-revoked');
  assert.equal(fake.requests.length, calls);
  assert.equal(status.connected, false);
  assert.equal(status.endedBy, 'revoked');
});

test('the daily quota ended is its own answer and the studio then stops reading without asking Google', async () => {
  const { fake, server } = await connected();
  fake.state.quotaEnded = true;

  const first = await refused(server);
  const calls = fake.requests.length;
  const second = await refused(server);

  assert.equal(first.reason, 'quota-ended');
  assert.equal(second.reason, 'quota-ended');
  assert.equal(fake.requests.length, calls);
});

test('a Vídeo of another channel is its own answer and its numbers are never asked for', async () => {
  const { fake, server } = await connected();

  const answer = await refused(server, { video: OTHER_VIDEO });

  assert.equal(answer.reason, 'other-channel');
  assert.ok(fake.requests.every((request) => !request.url.includes('/analytics')));
});

test('a Vídeo with no data and a Vídeo YouTube does not know are two different answers', async () => {
  const { server } = await connected();

  const empty = await refused(server, { video: EMPTY_VIDEO });
  const unknown = await refused(server, { video: 'missingVid1' });

  assert.equal(empty.reason, 'no-data');
  assert.equal(unknown.reason, 'video-not-found');
});

test('a Vídeo published less than 7 days ago has nothing to read yet', async () => {
  const { fake, server } = await connected();
  const calls = fake.requests.length;

  const answer = await refused(server, { publicadoEm: '2026-12-26' });

  assert.equal(answer.reason, 'too-early');
  assert.equal(fake.requests.length, calls);
});

test('every way a reading ends has its own answer in plain words', async () => {
  const messages = [];
  const reasons = [];
  const collect = (answer) => {
    reasons.push(answer.reason);
    messages.push(answer.message);
  };

  const ok = await connected();
  collect(await readNumbers(ok.server));
  collect(await refused(ok.server, { video: OTHER_VIDEO }));
  collect(await refused(ok.server, { video: EMPTY_VIDEO }));
  collect(await refused(ok.server, { video: 'missingVid1' }));
  collect(await refused(ok.server, { publicadoEm: '2026-12-26' }));
  collect(await refused(ok.server, { video: 'https://example.com/clip' }));
  ok.fake.state.quotaEnded = true;
  collect(await refused(ok.server));
  const ended = await connected({}, { ESTUDIO_NOW: AFTER_10_DAYS });
  ended.fake.state.refreshFails = true;
  ended.fake.state.accessTokens.clear();
  collect(await refused(ended.server));
  const never = await openGoogleSession(await startFakeGoogle());
  collect(await refused(never.server));

  assert.equal(new Set(reasons).size, reasons.length, reasons.join(', '));
  assert.equal(new Set(messages).size, messages.length);
  for (const message of messages) assert.doesNotMatch(message, /HTTP|invalid_grant|\b[45]\d\d\b|undefined|null/);
});

test('with no connection a reading says so and calls nobody, and so does a missing client', async () => {
  const fake = await startFakeGoogle();
  const { server } = await openGoogleSession(fake, { environment: NOW_28 });
  const withoutClient = await openGoogleSession(fake, { environment: { GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' } });

  const notConnected = await refused(server);
  const status = answerOf(await callTool(server, 'youtube_status', {}));
  const noClient = answerOf(await callTool(withoutClient.server, 'youtube_connect_start', { avisoAceito: true }));

  assert.equal(notConnected.reason, 'not-connected');
  assert.deepEqual(status, {
    ok: true, connected: false, clientConfigured: true, endedBy: null, expiresOn: null, noticeCurrent: false,
  });
  assert.equal(noClient.reason, 'missing-client');
  assert.equal(fake.requests.length, 0);
});

test('the sign-in does not start before she accepted the privacy notice', async () => {
  const fake = await startFakeGoogle();
  const { server, home } = await openGoogleSession(fake);

  for (const avisoAceito of [false, 'sim', undefined]) {
    const answer = answerOf(await callTool(server, 'youtube_connect_start', { avisoAceito }));
    assert.equal(answer.reason, 'notice-not-accepted');
  }

  assert.deepEqual(filesUnder(home), []);
  assert.equal(answerOf(await callTool(server, 'youtube_connect_wait', {})).reason, 'nothing-pending');
});

test('a sign-in she refuses on Google\'s page keeps nothing', async () => {
  const fake = await startFakeGoogle();
  const { server, home } = await openGoogleSession(fake);
  const consent = new URL(answerOf(await callTool(server, 'youtube_connect_start', { avisoAceito: true })).url);
  const returned = new URL(consent.searchParams.get('redirect_uri'));
  returned.searchParams.set('error', 'access_denied');
  returned.searchParams.set('state', consent.searchParams.get('state'));
  await fetch(returned);

  const answer = answerOf(await callTool(server, 'youtube_connect_wait', { seconds: 10 }));

  assert.equal(answer.reason, 'denied');
  assert.deepEqual(filesUnder(home), []);
});

test('a sign-in that leaves one of the two permissions unticked keeps nothing and revokes what Google gave', async () => {
  const fake = await startFakeGoogle({ grantedScopes: [READ_SCOPES[0]] });
  const { server, home } = await openGoogleSession(fake);

  const { connected: answer } = await signIn(fake, server);

  assert.equal(answer.reason, 'scope-missing');
  assert.deepEqual(filesUnder(home), []);
  assert.ok(fake.requests.some((request) => request.url.endsWith('/oauth/revoke')));
});

test('a reading refuses when the privacy notice no longer covers what the studio reads, and the status says so', async () => {
  const { server, authFolder } = await connected();
  const file = path.join(authFolder, 'google-authorization.json');
  const record = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...record, noticeVersion: record.noticeVersion - 1 }));

  const answer = await refused(server);
  const status = answerOf(await callTool(server, 'youtube_status', {}));

  assert.equal(answer.reason, 'notice-outdated');
  assert.equal(status.noticeCurrent, false);
  assert.equal(status.connected, true);
});

test('the status tells the day Google ends the authorization, so she can be warned before', async () => {
  const { server } = await connected({}, { ESTUDIO_NOW: AFTER_10_DAYS });

  const status = answerOf(await callTool(server, 'youtube_status', {}));

  assert.deepEqual(status, {
    ok: true, connected: true, clientConfigured: true, endedBy: null, expiresOn: '2026-12-18', noticeCurrent: true,
  });
});

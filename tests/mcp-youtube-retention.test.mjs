import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { callTool } from './support/mcp-session.mjs';
import {
  AFTER_10_DAYS, AFTER_28_DAYS, DEFAULT_AUDIENCE, DEFAULT_RELATIVE, EMPTY_VIDEO, OTHER_VIDEO, OWN_VIDEO, OWN_VIDEO_SECONDS, answerOf, connectedTo, openGoogleSession, readRetention, refusedBy, removeTemporaryFolders, retentionRows, startFakeGoogle,
} from './support/fake-google.mjs';

after(removeTemporaryFolders);

const refused = (server, extra) => refusedBy(server, 'youtube_read_retention', extra);
const retentionRequests = (fake) => fake.requests.filter((request) => request.url.includes('/analytics/') && request.url.includes('elapsedVideoTimeRatio'));

test('a valid reading answers the 100 parts of the curve, the comparison with similar videos and the length YouTube holds', async () => {
  const { fake, server } = await connectedTo();

  const reading = await readRetention(server);

  assert.equal(reading.ok, true);
  assert.equal(reading.reason, 'read');
  assert.deepEqual(reading.leitura, { audiencia: DEFAULT_AUDIENCE, relativa: DEFAULT_RELATIVE, duracaoPublicadaSeg: OWN_VIDEO_SECONDS });
  assert.equal(reading.lidoEm, AFTER_28_DAYS);
  assert.match(reading.message, /registrar-retencao/);
  assert.equal(retentionRequests(fake).length, 1);
});

test('the curve is asked for with one read of the retention report of that one Vídeo, from its day of publication in Pacific time to today', async () => {
  const { fake, server } = await connectedTo();

  await readRetention(server);

  const [request] = retentionRequests(fake);
  const query = new URL(request.url, 'http://fake').searchParams;
  assert.equal(request.method, 'GET');
  assert.equal(query.get('ids'), 'channel==MINE');
  assert.equal(query.get('dimensions'), 'elapsedVideoTimeRatio');
  assert.equal(query.get('metrics'), 'audienceWatchRatio,relativeRetentionPerformance');
  assert.equal(query.get('filters'), `video==${OWN_VIDEO}`);
  assert.equal(query.get('startDate'), '2026-11-30');
  assert.equal(query.get('endDate'), '2026-12-29');
});

test('a part YouTube did not give comes back null in both lists, and so does a value it left empty', async () => {
  const audience = [...DEFAULT_AUDIENCE];
  audience[9] = undefined;
  audience[20] = null;
  const { fake, server } = await connectedTo();
  fake.state.retention.set(OWN_VIDEO, retentionRows(audience, DEFAULT_RELATIVE));

  const { leitura } = await readRetention(server);

  assert.equal(leitura.audiencia[9], null);
  assert.equal(leitura.relativa[9], null);
  assert.equal(leitura.audiencia[20], null);
  assert.equal(leitura.audiencia[21], DEFAULT_AUDIENCE[21]);
  assert.equal(leitura.audiencia.length, 100);
  assert.equal(leitura.relativa.length, 100);
});

test('a Vídeo with too few views for YouTube to give a curve says so in its own answer', async () => {
  const { server } = await connectedTo();

  const answer = await refused(server, { video: EMPTY_VIDEO });

  assert.equal(answer.reason, 'too-few-views');
  assert.match(answer.message, /tries again later/);
});

test('rows that carry no audience at all are too few views as well', async () => {
  const { fake, server } = await connectedTo();
  fake.state.retention.set(OWN_VIDEO, retentionRows(DEFAULT_AUDIENCE.map(() => null), DEFAULT_RELATIVE));

  assert.equal((await refused(server)).reason, 'too-few-views');
});

test('a Vídeo published a day ago is read: the curve needs no 7 days', async () => {
  const { server } = await connectedTo({}, { ESTUDIO_NOW: AFTER_10_DAYS });

  const reading = await readRetention(server, { publicadoEm: '2026-12-10' });

  assert.equal(reading.ok, true);
});

test('a Vídeo published after the moment of the reading never asks for an end before its start', async () => {
  const { fake, server } = await connectedTo({}, { ESTUDIO_NOW: AFTER_10_DAYS });

  await readRetention(server, { publicadoEm: '2026-12-20' });

  const query = new URL(retentionRequests(fake)[0].url, 'http://fake').searchParams;
  assert.equal(query.get('startDate'), '2026-12-19');
  assert.equal(query.get('endDate'), '2026-12-19');
});

test('the length of the file comes whole from the hours, minutes and seconds YouTube holds', async () => {
  const { fake, server } = await connectedTo();
  fake.state.lengths.set(OWN_VIDEO, 'PT1H2M3S');
  const long = await readRetention(server);
  fake.state.lengths.set(OWN_VIDEO, 'PT45S');
  const short = await readRetention(server);

  assert.equal(long.leitura.duracaoPublicadaSeg, 3723);
  assert.equal(short.leitura.duracaoPublicadaSeg, 45);
});

test('a Vídeo whose length YouTube does not say is refused in plain words and its curve is never asked for', async () => {
  const { fake, server } = await connectedTo();
  fake.state.lengths.delete(OWN_VIDEO);

  const answer = await refused(server);

  assert.equal(answer.reason, 'unexpected');
  assert.match(answer.message, /how long/);
  assert.equal(retentionRequests(fake).length, 0);
});

test('a Vídeo of another channel is its own answer and its curve is never asked for', async () => {
  const { fake, server } = await connectedTo();

  const answer = await refused(server, { video: OTHER_VIDEO });

  assert.equal(answer.reason, 'other-channel');
  assert.equal(retentionRequests(fake).length, 0);
});

test('a Vídeo YouTube does not know is its own answer', async () => {
  const { server } = await connectedTo();

  assert.equal((await refused(server, { video: 'missingVid1' })).reason, 'video-not-found');
});

test('the daily quota ended stops the readings of the curve too, without asking Google again', async () => {
  const { fake, server } = await connectedTo();
  fake.state.quotaEnded = true;

  const first = await refused(server);
  const calls = fake.requests.length;
  const second = await refused(server);
  const ofNumbers = await refusedBy(server, 'youtube_read_numbers');

  assert.equal(first.reason, 'quota-ended');
  assert.equal(second.reason, 'quota-ended');
  assert.equal(ofNumbers.reason, 'quota-ended');
  assert.equal(fake.requests.length, calls);
});

test('with no connection the reading says so and calls nobody', async () => {
  const fake = await startFakeGoogle();
  const { server } = await openGoogleSession(fake, { environment: { ESTUDIO_NOW: AFTER_28_DAYS } });

  const answer = await refused(server);

  assert.equal(answer.reason, 'not-connected');
  assert.equal(fake.requests.length, 0);
});

test('an authorization Google ended is told apart and carries the order to forget what was read', async () => {
  const { fake, server } = await connectedTo({}, { ESTUDIO_NOW: AFTER_10_DAYS });
  fake.state.refreshFails = true;
  fake.state.accessTokens.clear();

  const answer = await refused(server, { publicadoEm: '2026-12-01' });

  assert.equal(answer.reason, 'authorization-revoked');
  assert.equal(answer.esquecerLeituras, true);
});

test('a Vídeo that is not on YouTube is refused without calling Google', async () => {
  const { fake, server } = await connectedTo();
  const calls = fake.requests.length;

  const result = await callTool(server, 'youtube_read_retention', { video: 'https://www.instagram.com/reel/C0ffee12345/', publicadoEm: '2026-12-01' });

  assert.equal(answerOf(result).reason, 'not-youtube');
  assert.equal(fake.requests.length, calls);
});

test('a reading refuses when the privacy notice no longer covers the curve, and nothing is asked of YouTube', async () => {
  const { fake, server, authFolder } = await connectedTo();
  const file = path.join(authFolder, 'google-authorization.json');
  const record = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...record, noticeVersion: record.noticeVersion - 1 }));
  const calls = fake.requests.length;

  const answer = await refused(server);

  assert.equal(answer.reason, 'notice-outdated');
  assert.equal(fake.requests.length, calls);
});

test('the answers of the curve carry no token and no secret', async () => {
  const { fake, server } = await connectedTo({ echoCredentials: true });
  const answers = [JSON.stringify(await readRetention(server))];
  fake.state.accessTokens.clear();
  fake.state.quotaEnded = true;
  answers.push(JSON.stringify(await refused(server)));

  for (const secret of fake.secrets()) assert.ok(!answers.join('\n').includes(secret));
});

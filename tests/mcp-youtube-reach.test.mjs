import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { callTool } from './support/mcp-session.mjs';
import {
  AFTER_28_DAYS, OTHER_VIDEO, OWN_VIDEO, REACH_REPORT, answerOf, connectedTo, openGoogleSession, readReach, reachReport, refusedBy, removeTemporaryFolders, signIn, startFakeGoogle, switchOnReach,
} from './support/fake-google.mjs';

after(removeTemporaryFolders);

const refusedReach = (server, extra) => refusedBy(server, 'youtube_read_reach', extra);
const jobCreations = (fake) => fake.requests.filter((request) => request.method === 'POST' && request.url.endsWith('/reporting/v1/jobs'));
const reportListings = (fake) => fake.requests.filter((request) => /\/reporting\/v1\/jobs\/[^/]+\/reports/.test(request.url));
const downloads = (fake) => fake.requests.filter((request) => request.url.includes('/reporting/v1/media/'));
const own = (impressions, ctr) => ({ video: OWN_VIDEO, impressions, ctr });
const other = (impressions, ctr) => ({ video: OTHER_VIDEO, impressions, ctr });

async function switchedOn(options = {}, environment) {
  const connection = await connectedTo(options, environment);
  await switchOnReach(connection.server);
  return connection;
}

test('switching the report on creates the reach job of the channel once, and says that the first numbers take up to two days', async () => {
  const { fake, server } = await connectedTo();

  const answer = await switchOnReach(server);

  assert.equal(answer.ok, true);
  assert.equal(answer.reason, 'switched-on');
  assert.equal(answer.jobId, 'job-1');
  assert.equal(answer.primeirosNumerosEmHoras, 48);
  assert.match(answer.message, /48 hours/);
  assert.match(answer.message, /two days/);
  assert.match(answer.message, /changes nothing on her channel/);
  assert.equal(jobCreations(fake).length, 1);
  assert.deepEqual(JSON.parse(jobCreations(fake)[0].body), { reportTypeId: REACH_REPORT, name: 'estudio-channel-reach' });
});

test('switching it on again creates nothing: the report is on once and not twice', async () => {
  const { fake, server } = await connectedTo();
  await switchOnReach(server);

  const again = await switchOnReach(server);

  assert.equal(again.ok, true);
  assert.equal(again.reason, 'already-on');
  assert.equal(again.jobId, 'job-1');
  assert.equal(jobCreations(fake).length, 1);
  assert.equal(fake.state.reportJobs.length, 1);
});

test('a reach job that was already there, found on a later page of the list, is used and nothing is created', async () => {
  const { fake, server } = await connectedTo();
  fake.state.reportJobs.push({ id: 'job-7', reportTypeId: 'channel_basic_a3', name: 'other' }, { id: 'job-8', reportTypeId: REACH_REPORT, name: 'hers' });
  fake.state.reportPageSize = 1;

  const answer = await switchOnReach(server);

  assert.equal(answer.reason, 'already-on');
  assert.equal(answer.jobId, 'job-8');
  assert.equal(jobCreations(fake).length, 0);
});

test('a job that Google says already exists, because it was made a moment ago, is found on the second look and used', async () => {
  const { fake, server } = await connectedTo();
  fake.state.reportJobs.push({ id: 'job-9', reportTypeId: REACH_REPORT, name: 'elsewhere' });
  fake.state.hideJobsOnce = true;

  const answer = await switchOnReach(server);

  assert.equal(answer.ok, true);
  assert.equal(answer.reason, 'already-on');
  assert.equal(answer.jobId, 'job-9');
  assert.equal(fake.state.reportJobs.length, 1);
});

test('switching on refuses in its own words when she is not connected, the reporting service is off in her project or the daily limit is used up', async () => {
  const fake = await startFakeGoogle();
  const session = await openGoogleSession(fake, { environment: { ESTUDIO_NOW: AFTER_28_DAYS } });
  const notConnected = answerOf(await callTool(session.server, 'youtube_reach_switch_on', {}));
  await signIn(fake, session.server);
  fake.state.reportingDisabled = true;
  const disabled = answerOf(await callTool(session.server, 'youtube_reach_switch_on', {}));
  fake.state.reportingDisabled = false;
  fake.state.quotaEnded = true;
  const quota = answerOf(await callTool(session.server, 'youtube_reach_switch_on', {}));

  assert.equal(notConnected.reason, 'not-connected');
  assert.equal(disabled.reason, 'api-not-enabled');
  assert.match(disabled.message, /Reporting API/);
  assert.equal(quota.reason, 'quota-ended');
  assert.equal(jobCreations(fake).length, 0);
});

test('reading before the report was switched on says so and asks for nothing else', async () => {
  const { fake, server } = await connectedTo();

  const answer = await refusedReach(server);

  assert.equal(answer.reason, 'not-switched-on');
  assert.match(answer.message, /youtube_reach_switch_on/);
  assert.equal(reportListings(fake).length, 0);
  assert.equal(jobCreations(fake).length, 0);
});

test('reading with the report on and no report made yet says that the first one takes up to two days', async () => {
  const { server } = await switchedOn();

  const answer = await refusedReach(server);

  assert.equal(answer.reason, 'no-report-yet');
  assert.match(answer.message, /two days/);
});

test('reading when reports exist but none has a row of this Vídeo says there is nothing for it yet', async () => {
  const { fake, server } = await switchedOn();
  fake.state.reports.push(reachReport('2026-12-03', [other(50, 1)]));

  const answer = await refusedReach(server);

  assert.equal(answer.reason, 'no-data');
});

test('a new report is read: the days of the Vídeo with their impressions and rate, the span looked at, and the moment of the newest report', async () => {
  const { fake, server } = await switchedOn();
  fake.state.reports.push(
    reachReport('2026-12-01', [own(1200, 4.5), other(50, 1)]),
    reachReport('2026-12-02', [own(800, 5), other(40, 2)]),
  );

  const reading = await readReach(server);

  assert.equal(reading.ok, true);
  assert.equal(reading.reason, 'read');
  assert.deepEqual(reading.leitura, {
    de: '2026-11-30',
    ate: '2026-12-29',
    dias: [{ dia: '2026-12-01', impressoes: 1200, ctr: 4.5 }, { dia: '2026-12-02', impressoes: 800, ctr: 5 }],
    relatoriosAte: '2026-12-04T06:00:00.000Z',
    expirados: [],
  });
  assert.equal(reading.lidoEm, AFTER_28_DAYS);
  assert.match(reading.message, /registrar-alcance/);
});

test('the rows of other Vídeos never reach the answer and a day with no row of this Vídeo gives no day', async () => {
  const { fake, server } = await switchedOn();
  fake.state.reports.push(reachReport('2026-12-01', [own(1200, 4.5)]), reachReport('2026-12-02', [other(40, 2)]));

  const { leitura } = await readReach(server);

  assert.deepEqual(leitura.dias.map(({ dia }) => dia), ['2026-12-01']);
  assert.ok(!JSON.stringify(leitura).includes(OTHER_VIDEO));
});

test('a report read twice gives the same days and the answer carries each day once', async () => {
  const { fake, server } = await switchedOn();
  fake.state.reports.push(reachReport('2026-12-01', [own(1200, 4.5)]));

  const first = await readReach(server);
  const second = await readReach(server);

  assert.deepEqual(second.leitura, first.leitura);
  assert.equal(second.leitura.dias.length, 1);
});

test('asking only for what is newer than the last reading lists only newer reports, and nothing new is an answer, not a refusal', async () => {
  const { fake, server } = await switchedOn();
  fake.state.reports.push(reachReport('2026-12-01', [own(1200, 4.5)]));
  const first = await readReach(server);
  const marker = first.leitura.relatoriosAte;

  const quiet = await readReach(server, { criadosApos: marker });
  fake.state.reports.push(reachReport('2026-12-03', [own(700, 6)]));
  const news = await readReach(server, { criadosApos: marker });

  assert.equal(quiet.ok, true);
  assert.deepEqual(quiet.leitura.dias, []);
  assert.equal(quiet.leitura.relatoriosAte, marker);
  assert.deepEqual(news.leitura.dias, [{ dia: '2026-12-03', impressoes: 700, ctr: 6 }]);
  assert.equal(news.leitura.relatoriosAte, '2026-12-05T06:00:00.000Z');
  const queries = reportListings(fake).map((request) => new URL(request.url, 'http://fake').searchParams);
  assert.equal(queries[0].get('createdAfter'), null);
  assert.equal(queries[1].get('createdAfter'), marker);
  assert.equal(downloads(fake).filter((request) => request.url.includes('report-2026-12-01')).length, 1);
});

test('the reports are asked for only from the Pacific day of publication on', async () => {
  const { fake, server } = await switchedOn();
  fake.state.reports.push(reachReport('2026-11-20', [own(5, 1)]), reachReport('2026-12-01', [own(1200, 4.5)]));

  const { leitura } = await readReach(server);

  const query = new URL(reportListings(fake)[0].url, 'http://fake').searchParams;
  assert.equal(query.get('startTimeAtOrAfter'), '2026-11-30T00:00:00.000Z');
  assert.deepEqual(leitura.dias.map(({ dia }) => dia), ['2026-12-01']);
});

test('a report that expired before it was collected is simply not there, and the days of the reports that are there are read', async () => {
  const { fake, server } = await switchedOn();
  fake.state.reports.push(
    reachReport('2026-12-01', [own(1200, 4.5)], { expired: true }),
    reachReport('2026-12-02', [own(800, 5)]),
  );

  const { leitura } = await readReach(server);

  assert.deepEqual(leitura.dias.map(({ dia }) => dia), ['2026-12-02']);
  assert.deepEqual(leitura.expirados, []);
});

test('a report listed but gone when it is downloaded is named in expirados and does not stop the others', async () => {
  const { fake, server } = await switchedOn();
  fake.state.reports.push(
    reachReport('2026-12-01', [own(1200, 4.5)], { vanished: true }),
    reachReport('2026-12-02', [own(800, 5)]),
  );

  const reading = await readReach(server);

  assert.equal(reading.ok, true);
  assert.deepEqual(reading.leitura.dias.map(({ dia }) => dia), ['2026-12-02']);
  assert.deepEqual(reading.leitura.expirados, ['2026-12-01']);
});

test('when two reports hold the same day, the one made later wins', async () => {
  const { fake, server } = await switchedOn();
  fake.state.reports.push(
    reachReport('2026-12-01', [own(1200, 4.5)], { id: 'first' }),
    reachReport('2026-12-01', [own(1300, 4.8)], { id: 'revised', createdAt: '2026-12-10T06:00:00.000Z' }),
  );

  const { leitura } = await readReach(server);

  assert.deepEqual(leitura.dias, [{ dia: '2026-12-01', impressoes: 1300, ctr: 4.8 }]);
  assert.equal(leitura.relatoriosAte, '2026-12-10T06:00:00.000Z');
});

test('all the pages of the list of reports are read', async () => {
  const { fake, server } = await switchedOn();
  for (const day of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']) fake.state.reports.push(reachReport(day, [own(100, 2)]));
  fake.state.reportPageSize = 2;

  const { leitura } = await readReach(server);

  assert.equal(leitura.dias.length, 5);
  assert.equal(reportListings(fake).length, 3);
});

test('the columns are found by the names in the header, in any order, and an empty rate is null', async () => {
  const { fake, server } = await switchedOn();
  const csv = `video_thumbnail_impressions_ctr,extra,video_id,video_thumbnail_impressions,date\r\n,x,${OWN_VIDEO},300,20261201\r\n7.5,x,${OWN_VIDEO},200,20261202\r\n`;
  fake.state.reports.push(reachReport('2026-12-01', [], { id: 'odd', csv }));

  const { leitura } = await readReach(server);

  assert.deepEqual(leitura.dias, [{ dia: '2026-12-01', impressoes: 300, ctr: null }, { dia: '2026-12-02', impressoes: 200, ctr: 7.5 }]);
});

test('a day outside the span from publication to today is dropped', async () => {
  const { fake, server } = await switchedOn();
  fake.state.reports.push(reachReport('2026-12-01', [own(10, 1)], { id: 'a' }));
  fake.state.reports.push(reachReport('2027-02-01', [own(99, 9)], { id: 'future' }));

  const { leitura } = await readReach(server);

  assert.deepEqual(leitura.dias.map(({ dia }) => dia), ['2026-12-01']);
});

test('a report without the columns the studio needs is refused in plain words and nothing is invented', async () => {
  const { fake, server } = await switchedOn();
  fake.state.reports.push(reachReport('2026-12-01', [], { csv: 'date,channel_id,video_id\n20261201,UCx,abc\n' }));

  const answer = await refusedReach(server);

  assert.equal(answer.reason, 'unexpected');
  assert.match(answer.message, /columns/);
});

test('a row whose impressions are not a whole number is refused and nothing is invented', async () => {
  const { fake, server } = await switchedOn();
  fake.state.reports.push(reachReport('2026-12-01', [own('muitas', 4)]));

  assert.equal((await refusedReach(server)).reason, 'unexpected');
});

test('a download address on another host than Google\'s reporting service is never fetched', async () => {
  const { fake, server } = await switchedOn();
  fake.state.reports.push(reachReport('2026-12-01', [own(10, 1)], { downloadUrl: 'http://127.0.0.1:9/elsewhere.csv' }));

  const answer = await refusedReach(server);

  assert.equal(answer.reason, 'unexpected');
  assert.equal(downloads(fake).length, 0);
});

test('a Vídeo of another channel, a Vídeo that is not on YouTube and a date that is not a date are refused before any report is asked for', async () => {
  const { fake, server } = await switchedOn();
  fake.state.reports.push(reachReport('2026-12-01', [own(10, 1)]));

  const otherChannel = await refusedReach(server, { video: OTHER_VIDEO });
  const notYoutube = await refusedReach(server, { video: 'https://example.com/watch' });
  const noDate = await refusedReach(server, { publicadoEm: 'ontem' });
  const badMarker = await refusedReach(server, { criadosApos: 'ontem' });

  assert.equal(otherChannel.reason, 'other-channel');
  assert.equal(notYoutube.reason, 'not-youtube');
  assert.equal(noDate.reason, 'invalid');
  assert.equal(badMarker.reason, 'invalid');
  assert.equal(reportListings(fake).length, 0);
});

test('the daily limit ending while the reports are listed stops the reading and is remembered for the rest of the day', async () => {
  const { fake, server } = await switchedOn();
  fake.state.reports.push(reachReport('2026-12-01', [own(10, 1)]));
  fake.state.quotaEnded = true;

  const first = await refusedReach(server);
  fake.state.quotaEnded = false;
  const requestsBefore = fake.requests.length;
  const second = await refusedReach(server);

  assert.equal(first.reason, 'quota-ended');
  assert.equal(second.reason, 'quota-ended');
  assert.equal(fake.requests.length, requestsBefore);
});

test('a reading never carries a token, a code or the client secret', async () => {
  const { fake, server } = await switchedOn({ echoCredentials: true });
  fake.state.reports.push(reachReport('2026-12-01', [own(10, 1)]));

  const answers = JSON.stringify([await switchOnReach(server), await readReach(server), await refusedReach(server, { video: OTHER_VIDEO })]);

  for (const secret of fake.secrets()) assert.ok(!answers.includes(secret));
});

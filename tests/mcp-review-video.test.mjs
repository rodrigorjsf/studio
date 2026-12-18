import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  callTool, openSession as openAnySession, repoRoot, startProvider,
} from './support/mcp-session.mjs';
import { SERVICE_ACCESS, environmentOf } from './support/service-access.mjs';
import {
  AGY_MODEL, REVIEW_MODEL, mp4Of, providerReviewing, reviewAnswer, standInAgy, withoutAgy,
} from './support/fake-review.mjs';
import { encodeCallsLoggedIn, encodersOf, nvencSessionsTakenFfmpegScript } from './support/nvenc-sessions-taken.mjs';
import {
  ffmpeg, loggingFfmpegScript, needsFfmpeg, streamsOf, tools,
} from './support/tools.mjs';

const temporaryFolders = [];
after(() => {
  temporaryFolders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true }));
});

const PLUGIN_VERSION = JSON.parse(fs.readFileSync(new URL('../plugin/estudio/.claude-plugin/plugin.json', import.meta.url), 'utf8')).version;
const GOOD_KEY = 'good-key-123';
const SECRET = 'sk-never-leak-THIS-0123456789';
const GEMINI = SERVICE_ACCESS.gemini;
const RENDER = 'revisao/v01/narrado.mp4';
const PASSED_CHECKS = [
  { check: 'loudness', status: 'passed', integrated: -16.1 },
  { check: 'frames', status: 'passed', quadros: [] },
];

const openSession = (environment) => openAnySession({ ...withoutAgy(), ...environment });

const resultOf = (result) => JSON.parse(result.content[0].text);
const assertReviewed = (result) => {
  assert.notEqual(result.isError, true, result.content[0].text);
  assert.equal(resultOf(result).ok, true, result.content[0].text);
};
const refusalOf = (result) => ({ reason: result.structuredContent.reason, message: result.content[0].text });
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

const SECOND_OPINION_ON = { canal: { segundaOpiniaoGemini: true } };

function videoWithPacote({
  seconds = 600, checks = PASSED_CHECKS, veredito = 'aprovado', bytes = mp4Of(seconds), kit = SECOND_OPINION_ON, kitOf = 'video',
} = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-segunda-opiniao-'));
  temporaryFolders.push(root);
  const folder = kitOf === 'projeto' ? path.join(root, 'projetos', 'Minutos Finais', 'videos', 'Pompeia') : root;
  fs.mkdirSync(folder, { recursive: true });
  if (kit) fs.writeFileSync(kitOf === 'projeto' ? path.join(folder, '..', '..', 'kit.json') : path.join(folder, 'kit.json'), JSON.stringify(kit));
  const file = path.join(folder, ...RENDER.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, bytes);
  const pacoteFile = path.join(folder, 'revisao', 'v01', 'prova', 'narrado.mp4', 'pacote.json');
  fs.mkdirSync(path.dirname(pacoteFile), { recursive: true });
  const pacote = {
    schemaVersion: 1,
    tipo: 'narrado',
    render: RENDER,
    sha256: sha256(bytes),
    geradoEm: '2026-11-30T12:00:00.000Z',
    veredito,
    checks,
    medidas: { duracao: seconds },
    folhaDeContato: null,
  };
  fs.writeFileSync(pacoteFile, `${JSON.stringify(pacote, null, 2)}\n`);
  return { folder, file, pacoteFile, pacote };
}

const pacoteOf = (video) => JSON.parse(fs.readFileSync(video.pacoteFile, 'utf8'));

async function reviewWith(args = {}, {
  key = GOOD_KEY, providerKey = GOOD_KEY, answer, processingPolls, finalState, busyInteractions, retryAfter, extraEnvironment = {}, video = videoWithPacote(),
} = {}) {
  const provider = await providerReviewing(providerKey, {
    answer, processingPolls, finalState, busyInteractions, retryAfter,
  });
  const { server } = await openSession({ ...environmentOf(GEMINI, key, provider.url), ESTUDIO_POLL_INTERVAL_MS: '10', ...extraEnvironment });
  const result = await callTool(server, 'review_video', { folder: video.folder, render: RENDER, ...args });
  return {
    result, provider, server, video,
  };
}

test('Gemini watches the whole MP4 and its verdict enters the Pacote as the second opinion', async () => {
  const { result, video } = await reviewWith();

  const review = resultOf(result);
  assert.notEqual(result.isError, true);
  assert.equal(review.ok, true);
  assert.equal(review.judge, 'gemini');
  assert.equal(review.model, REVIEW_MODEL);
  assert.equal(review.status, 'passed');
  assert.equal(review.veredito, 'aprovado');
  const pacote = pacoteOf(video);
  assert.equal(pacote.veredito, 'aprovado');
  assert.deepEqual(pacote.checks.slice(0, 2), PASSED_CHECKS);
  assert.deepEqual(pacote.checks.at(-1), {
    check: 'second-opinion',
    status: 'passed',
    judge: 'gemini',
    instrument: 'gemini-api',
    agyFallback: 'absent',
    model: REVIEW_MODEL,
    message: 'The pacing holds and the music stays under the voice.',
    findings: [],
    cost: review.cost,
    versaoDoPlugin: PLUGIN_VERSION,
  });
});

test('the Projeto\'s Kit decides when the Vídeo has no Kit of its own', async () => {
  const { result, video } = await reviewWith({}, { video: videoWithPacote({ kitOf: 'projeto' }) });

  assert.equal(resultOf(result).ok, true);
  assert.equal(pacoteOf(video).checks.at(-1).check, 'second-opinion');
});

for (const [label, kit] of [
  ['a Kit that leaves the second opinion off', { canal: { segundaOpiniaoGemini: false } }],
  ['a Kit with no channel block, as every Gravado Projeto has', { formato: '9:16' }],
  ['a Vídeo with no Kit at all', null],
]) {
  for (const estimateOnly of [false, true]) {
    test(`${label} is refused as not enabled, ${estimateOnly ? 'even for the estimate, ' : ''}and nobody is called`, async () => {
      const video = videoWithPacote({ kit, kitOf: 'projeto' });
      const { result, provider } = await reviewWith({ estimateOnly }, { video });

      assert.equal(result.isError, true);
      assert.equal(refusalOf(result).reason, 'not-enabled');
      assert.equal(provider.requests.length, 0);
      assert.deepEqual(pacoteOf(video), video.pacote);
    });
  }
}

test('the whole file goes up through the resumable upload, byte for byte, with the key only on the calls that need it', async () => {
  const { provider, result, video } = await reviewWith();

  assertReviewed(result);
  const [start] = provider.heard.starts;
  const bytes = fs.readFileSync(video.file);
  assert.equal(start.headers['x-goog-api-key'], GOOD_KEY);
  assert.equal(start.headers['x-goog-upload-protocol'], 'resumable');
  assert.equal(start.headers['x-goog-upload-command'], 'start');
  assert.equal(start.headers['x-goog-upload-header-content-length'], String(bytes.length));
  assert.equal(start.headers['x-goog-upload-header-content-type'], 'video/mp4');
  assert.equal(provider.heard.uploads.length, 1);
  const [upload] = provider.heard.uploads;
  assert.equal(upload.headers['x-goog-upload-command'], 'upload, finalize');
  assert.equal(upload.headers['x-goog-upload-offset'], '0');
  assert.equal(upload.headers['x-goog-api-key'], undefined);
  assert.deepEqual(upload.bytes, bytes);
});

test('the model is asked to watch the uploaded video first and read the instructions after it, answering in JSON', async () => {
  const { provider } = await reviewWith();

  const [{ headers, body }] = provider.heard.interactions;
  assert.equal(headers['x-goog-api-key'], GOOD_KEY);
  assert.equal(headers['api-revision'], '2026-05-20');
  assert.equal(body.model, REVIEW_MODEL);
  assert.equal(body.input.length, 2);
  assert.deepEqual(body.input[0], { type: 'video', uri: `${provider.url}/v1beta/files/fake-video-1`, mime_type: 'video/mp4' });
  assert.equal(body.input[1].type, 'text');
  assert.match(body.input[1].text, /did not make this video/);
  assert.equal(body.response_format.type, 'text');
  assert.equal(body.response_format.mime_type, 'application/json');
  assert.deepEqual(body.response_format.schema.required, ['verdict', 'summary', 'findings']);
});

test('the brief the Diretor gives is added after the instructions', async () => {
  const { provider } = await reviewWith({ brief: 'A 25-minute documentary on the 1900 Galveston hurricane.' });

  const { text } = provider.heard.interactions[0].body.input[1];
  assert.ok(text.indexOf('did not make this video') < text.indexOf('Galveston hurricane'));
});

test('the review waits until Gemini has processed the video file', async () => {
  const { provider, result } = await reviewWith({}, { processingPolls: 2 });

  assert.equal(resultOf(result).ok, true);
  assert.equal(provider.heard.polls.length, 3);
  assert.equal(provider.heard.interactions.length, 1);
});

test('the uploaded copy is deleted when the review ends', async () => {
  const { provider } = await reviewWith();

  assert.equal(provider.heard.deletions.length, 1);
  assert.equal(provider.heard.deletions[0].headers['x-goog-api-key'], GOOD_KEY);
});

test('a rejection puts the findings, with their times, into the Pacote and fails it', async () => {
  const answer = reviewAnswer({
    verdict: 'rejected',
    summary: 'Two problems a viewer would notice.',
    findings: [
      { at: '03:12', aspect: 'music-over-voice', message: 'The music drowns the narrator for ten seconds.' },
      { at: '11:40', aspect: 'transitions', message: 'A hard cut lands in the middle of a sentence.' },
    ],
  });

  const { result, video } = await reviewWith({}, { answer });

  const review = resultOf(result);
  assert.equal(review.status, 'failed');
  assert.equal(review.veredito, 'reprovado');
  assert.equal(review.findings.length, 2);
  const pacote = pacoteOf(video);
  assert.equal(pacote.veredito, 'reprovado');
  const opinion = pacote.checks.at(-1);
  assert.equal(opinion.status, 'failed');
  assert.equal(opinion.message, 'Two problems a viewer would notice. 03:12 The music drowns the narrator for ten seconds. 11:40 A hard cut lands in the middle of a sentence.');
  assert.deepEqual(opinion.findings, [
    { at: '03:12', aspect: 'music-over-voice', message: 'The music drowns the narrator for ten seconds.' },
    { at: '11:40', aspect: 'transitions', message: 'A hard cut lands in the middle of a sentence.' },
  ]);
});

test('an approval that still lists a problem does not pass', async () => {
  const answer = reviewAnswer({
    verdict: 'approved',
    summary: 'Good overall.',
    findings: [{ at: '00:40', aspect: 'picture', message: 'The map shows the wrong coast.' }],
  });

  const { result, video } = await reviewWith({}, { answer });

  assert.equal(resultOf(result).status, 'failed');
  assert.equal(pacoteOf(video).veredito, 'reprovado');
});

test('a rejection with no listed problem still fails the Pacote, with its summary', async () => {
  const { result, video } = await reviewWith({}, { answer: reviewAnswer({ verdict: 'rejected', summary: 'The video drags from start to end.' }) });

  assert.equal(resultOf(result).status, 'failed');
  assert.equal(pacoteOf(video).checks.at(-1).message, 'The video drags from start to end.');
});

test('a passing opinion leaves the Pacote as inconclusive when another check could not run', async () => {
  const checks = [...PASSED_CHECKS, { check: 'speech', status: 'inconclusive', message: 'no speech model' }];

  const { video } = await reviewWith({}, { video: videoWithPacote({ checks, veredito: 'inconclusivo' }) });

  assert.equal(pacoteOf(video).veredito, 'inconclusivo');
});

test('a passing opinion never clears a check that failed', async () => {
  const checks = [...PASSED_CHECKS, { check: 'silence', status: 'failed', message: 'silent for 6 s' }];

  const { video } = await reviewWith({}, { video: videoWithPacote({ checks, veredito: 'reprovado' }) });

  const pacote = pacoteOf(video);
  assert.equal(pacote.veredito, 'reprovado');
  assert.equal(pacote.checks.find((entry) => entry.check === 'silence').status, 'failed');
});

test('a second review of the same render replaces the first opinion instead of adding one', async () => {
  const first = await reviewWith({}, { answer: reviewAnswer({ verdict: 'rejected', summary: 'Too slow.' }) });
  assert.equal(pacoteOf(first.video).veredito, 'reprovado');

  await callTool(first.server, 'review_video', { folder: first.video.folder, render: RENDER });

  const opinions = pacoteOf(first.video).checks.filter((entry) => entry.check === 'second-opinion');
  assert.equal(opinions.length, 1);
  assert.equal(opinions[0].status, 'failed');
});

test('the rest of the Pacote is left as the Prova wrote it', async () => {
  const video = videoWithPacote();

  await reviewWith({}, { video });

  const { checks, veredito, ...rest } = pacoteOf(video);
  const { checks: ownChecks, veredito: ownVeredito, ...ownRest } = video.pacote;
  assert.deepEqual(rest, ownRest);
  assert.equal(checks.length, ownChecks.length + 1);
  assert.equal(veredito, ownVeredito);
  assert.deepEqual(fs.readdirSync(path.dirname(video.pacoteFile)), ['pacote.json']);
});

const COST_OF_TEN_MINUTES = { before: 0.04845, after: 0.0969 };

test('the review reports its cost in dollars, priced from the length of the file at the Gemini list price', async () => {
  const { result, video } = await reviewWith();

  const review = resultOf(result);
  assert.equal(review.durationSeconds, 600);
  assert.equal(review.cost.usd, COST_OF_TEN_MINUTES.before);
  assert.equal(review.cost.currency, 'USD');
  assert.match(review.cost.priceDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(review.cost.basis.includes('54600'));
  assert.deepEqual(pacoteOf(video).checks.at(-1).cost, review.cost);
});

test('the Gemini rate that doubles on 2027-01-01 is the rate charged from that day', async () => {
  const { result } = await reviewWith({}, { extraEnvironment: { ESTUDIO_NOW: '2027-01-01' } });

  assert.equal(resultOf(result).cost.usd, COST_OF_TEN_MINUTES.after);
});

test('the length comes from the file, wherever its movie header sits', async () => {
  const video = videoWithPacote({ bytes: mp4Of(90, { timescale: 600, movieAt: 'start' }) });

  const { result } = await reviewWith({}, { video });

  assert.equal(resultOf(result).durationSeconds, 90);
  assert.equal(resultOf(result).cost.usd, 0.013643);
});

test('the estimate quotes the same price as the review and calls nobody', async () => {
  const quote = await reviewWith({ estimateOnly: true });

  const estimate = resultOf(quote.result);
  assert.equal(estimate.ok, true);
  assert.equal(estimate.estimateOnly, true);
  assert.equal(estimate.cost.usd, COST_OF_TEN_MINUTES.before);
  assert.equal(quote.provider.requests.length, 0);
  assert.deepEqual(pacoteOf(quote.video), quote.video.pacote);
});

test('the tool list quotes the review price with its date, so a Plano estimate needs no call', async () => {
  const { server } = await openSession({});

  const { result } = await server.request('tools/list', {});

  const tool = result.tools.find((candidate) => candidate.name === 'review_video');
  assert.match(tool.description, /list price of \d{4}-\d{2}-\d{2}: 0\.004095 USD per minute of video plus 0\.0075 USD per review/);
  assert.match(tool.description, /0\.00819 USD plus 0\.015 USD from 2027-01-01/);
  assert.deepEqual(tool.inputSchema.required, ['folder', 'render']);
});

function assertPlainRefusal({ result, server, video }, reason) {
  assert.equal(result.isError, true);
  assert.equal(refusalOf(result).reason, reason);
  assert.ok(refusalOf(result).message.length > 0);
  assert.ok(!JSON.stringify(result).includes(SECRET), 'the refusal carries the key');
  assert.ok(!server.output().stdout.includes(SECRET));
  assert.equal(server.output().stderr, '');
  assert.deepEqual(pacoteOf(video), video.pacote);
  assert.deepEqual(fs.readdirSync(path.dirname(video.pacoteFile)), ['pacote.json']);
}

const answeringWith = (status) => (request, response) => {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ error: `trouble with key ${request.headers['x-goog-api-key']}` }));
};

async function reviewAgainst(respond, extraEnvironment = {}) {
  const provider = await startProvider(respond);
  const { server } = await openSession({ ...environmentOf(GEMINI, SECRET, provider.url), ...extraEnvironment });
  const video = videoWithPacote();
  const result = await callTool(server, 'review_video', { folder: video.folder, render: RENDER });
  return {
    result, server, video, provider,
  };
}

for (const [status, reason] of [[400, 'rejected'], [401, 'rejected'], [403, 'rejected'], [429, 'limited'], [503, 'unexpected']]) {
  test(`HTTP ${status} on the first call is a refusal with the reason "${reason}", never holds the key and leaves the Pacote as it was`, async () => {
    assertPlainRefusal(await reviewAgainst(answeringWith(status)), reason);
  });
}

test('a busy Gemini (HTTP 503) on the review is asked again with the same upload, and its verdict enters the Pacote', async () => {
  const { result, provider, video } = await reviewWith({}, { busyInteractions: 2, extraEnvironment: { ESTUDIO_BUSY_WAIT_MS: '10' } });

  assert.equal(resultOf(result).ok, true);
  assert.equal(provider.heard.starts.length, 1);
  assert.equal(provider.heard.uploads.length, 1);
  assert.equal(provider.heard.interactions.length, 3);
  assert.equal(provider.heard.deletions.length, 1);
  assert.equal(pacoteOf(video).checks.at(-1).status, 'passed');
});

test('a Gemini still busy after three tries is a refusal, the upload is deleted once and the Pacote is left as it was', async () => {
  const { result, provider, server, video } = await reviewWith({}, { busyInteractions: 3, extraEnvironment: { ESTUDIO_BUSY_WAIT_MS: '10' } });

  assertPlainRefusal({ result, server, video }, 'unexpected');
  assert.equal(provider.heard.uploads.length, 1);
  assert.equal(provider.heard.interactions.length, 3);
  assert.equal(provider.heard.deletions.length, 1);
});

test('a busy Gemini is asked again only after the wait its Retry-After header names', async () => {
  const { result, provider } = await reviewWith({}, { busyInteractions: 1, retryAfter: '1' });

  assert.equal(resultOf(result).ok, true);
  const [first, second] = provider.heard.interactions;
  assert.ok(second.at - first.at >= 950, `asked again after ${second.at - first.at} ms`);
});

test('a provider nobody listens at is a refusal that names the host', async () => {
  const closed = await startProvider(() => {});
  const closedUrl = closed.url;
  await closed.close();
  const { server } = await openSession(environmentOf(GEMINI, SECRET, closedUrl));
  const video = videoWithPacote();

  const result = await callTool(server, 'review_video', { folder: video.folder, render: RENDER });

  assertPlainRefusal({ result, server, video }, 'unreachable');
  assert.ok(refusalOf(result).message.includes(new URL(closedUrl).host));
});

test('a provider that never answers is a refusal once the request timeout passes', async () => {
  assertPlainRefusal(await reviewAgainst(() => {}, { ESTUDIO_REQUEST_TIMEOUT_MS: '200' }), 'unreachable');
});

test('an upload Gemini does not open is a refusal and the video is not sent', async () => {
  const attempt = await reviewAgainst((request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end('{}');
  });

  assertPlainRefusal(attempt, 'unexpected');
  assert.equal(attempt.provider.requests.length, 1);
});

test('a video file Gemini fails to process is a refusal, the review is not asked for and the copy is deleted', async () => {
  const { result, provider, video, server } = await reviewWith({}, { finalState: 'FAILED' });

  assertPlainRefusal({ result, server, video }, 'unexpected');
  assert.equal(provider.heard.interactions.length, 0);
  assert.equal(provider.heard.deletions.length, 1);
});

test('a video file that stays in processing is a refusal once the wait runs out', async () => {
  const { result, server, video } = await reviewWith({}, { processingPolls: 10000, extraEnvironment: { ESTUDIO_REQUEST_TIMEOUT_MS: '300' } });

  assertPlainRefusal({ result, server, video }, 'unexpected');
});

for (const [label, answer] of [
  ['an answer with no model output', { steps: [] }],
  ['a model output that is not JSON', { steps: [{ type: 'model_output', content: [{ type: 'text', text: 'Looks fine to me.' }] }] }],
  ['a verdict the schema does not allow', reviewAnswer({ verdict: 'maybe' })],
  ['a verdict with no summary', reviewAnswer({ summary: ' ' })],
  ['a finding with no time', reviewAnswer({ verdict: 'rejected', findings: [{ aspect: 'pacing', message: 'Slow.' }] })],
  ['a finding of an aspect the schema does not allow', reviewAnswer({ verdict: 'rejected', findings: [{ at: '01:00', aspect: 'taste', message: 'Boring.' }] })],
]) {
  test(`${label} is a refusal, never a verdict, and the Pacote is left as it was`, async () => {
    const { result, server, video } = await reviewWith({}, { answer, key: SECRET, providerKey: SECRET });

    assertPlainRefusal({ result, server, video }, 'unexpected');
  });
}

test('with no Gemini key the review says "missing" and calls nobody, so a Claude Crítico can judge instead', async () => {
  const provider = await providerReviewing(GOOD_KEY);
  const { [GEMINI.keyVariable]: _omitted, ...withoutKey } = environmentOf(GEMINI, GOOD_KEY, provider.url);
  const { server } = await openSession(withoutKey);
  const video = videoWithPacote();

  const result = await callTool(server, 'review_video', { folder: video.folder, render: RENDER });

  assert.equal(result.isError, true);
  assert.equal(refusalOf(result).reason, 'missing');
  assert.match(refusalOf(result).message, /Gemini API key/);
  assert.equal(provider.requests.length, 0);
  assert.deepEqual(pacoteOf(video), video.pacote);
});

test('the estimate says "missing" too, before anything is cleared with the studio', async () => {
  const provider = await providerReviewing(GOOD_KEY);
  const { server } = await openSession({ [GEMINI.baseUrlVariable]: provider.url });
  const video = videoWithPacote();

  const result = await callTool(server, 'review_video', { folder: video.folder, render: RENDER, estimateOnly: true });

  assert.equal(refusalOf(result).reason, 'missing');
  assert.equal(provider.requests.length, 0);
});

test('a render with no Pacote is refused until the Prova has run, and nobody is called', async () => {
  const video = videoWithPacote();
  fs.rmSync(path.dirname(video.pacoteFile), { recursive: true });

  const { result, provider } = await reviewWith({}, { video });

  assert.equal(refusalOf(result).reason, 'no-prova');
  assert.equal(provider.requests.length, 0);
});

test('a Pacote made on other bytes than the render now has is refused as stale, and nobody is called', async () => {
  const video = videoWithPacote();
  fs.writeFileSync(video.file, mp4Of(601));

  const { result, provider } = await reviewWith({}, { video });

  assert.equal(refusalOf(result).reason, 'prova-stale');
  assert.equal(provider.requests.length, 0);
  assert.deepEqual(pacoteOf(video), video.pacote);
});

test('a Pacote that is not readable is refused, and nobody is called', async () => {
  const video = videoWithPacote();
  fs.writeFileSync(video.pacoteFile, '{"checks": ');

  const { result, provider } = await reviewWith({}, { video });

  assert.equal(refusalOf(result).reason, 'invalid-pacote');
  assert.equal(provider.requests.length, 0);
});

test('a Pacote the Prova rewrote on other bytes while Gemini reviewed is refused as stale, and the verdict is not written', async () => {
  const video = videoWithPacote();
  const rewritten = { ...video.pacote, sha256: sha256(mp4Of(602)) };
  const provider = await providerReviewing(GOOD_KEY, {
    onInteraction: () => fs.writeFileSync(video.pacoteFile, `${JSON.stringify(rewritten, null, 2)}\n`),
  });
  const { server } = await openSession({ ...environmentOf(GEMINI, GOOD_KEY, provider.url), ESTUDIO_POLL_INTERVAL_MS: '10' });

  const result = await callTool(server, 'review_video', { folder: video.folder, render: RENDER });

  assert.equal(result.isError, true);
  assert.equal(refusalOf(result).reason, 'prova-stale');
  assert.deepEqual(pacoteOf(video), rewritten);
});

for (const [label, args, reason] of [
  ['a render outside the Vídeo folder', { render: '../fora.mp4' }, 'invalid'],
  ['an absolute render path', { render: '/etc/passwd.mp4' }, 'invalid'],
  ['a render that is not an MP4', { render: 'revisao/v01/narrado.mov' }, 'invalid'],
  ['no render at all', { render: undefined }, 'invalid'],
  ['a render that is not there', { render: 'revisao/v01/outro.mp4' }, 'no-render'],
  ['a brief that is not text', { brief: 42 }, 'invalid'],
  ['a brief that is far too long', { brief: 'x'.repeat(9000) }, 'invalid'],
  ['an estimateOnly that is not true or false', { estimateOnly: 'yes' }, 'invalid'],
  ['a Vídeo folder that is not absolute', { folder: 'relative/folder' }, 'invalid'],
  ['a Vídeo folder that does not exist', { folder: path.join(os.tmpdir(), 'estudio-segunda-opiniao-nao-existe') }, 'invalid'],
]) {
  test(`${label} is refused and nobody is called`, async () => {
    const { result, provider } = await reviewWith(args);

    assert.equal(result.isError, true);
    assert.equal(refusalOf(result).reason, reason);
    assert.equal(provider.requests.length, 0);
  });
}

test('a render that is not an MP4 the studio can measure is refused and nobody is called', async () => {
  const video = videoWithPacote({ bytes: Buffer.from('not a video at all') });

  const { result, provider } = await reviewWith({}, { video });

  assert.equal(refusalOf(result).reason, 'invalid');
  assert.equal(provider.requests.length, 0);
});

test('a key the provider accepts is never in the result, the Pacote or the output', async () => {
  const { result, server, video } = await reviewWith({}, { key: SECRET, providerKey: SECRET });

  await server.stop();
  assert.equal(resultOf(result).ok, true);
  assert.ok(!JSON.stringify(result).includes(SECRET));
  assert.ok(!server.output().stdout.includes(SECRET));
  assert.equal(server.output().stderr, '');
  assert.ok(!fs.readFileSync(video.pacoteFile, 'utf8').includes(SECRET));
});

test('the render folder the Prova wrote beside is where the opinion goes, whatever the folder\'s name', async () => {
  const video = videoWithPacote();
  const entrega = path.join(video.folder, 'entrega');
  fs.mkdirSync(path.join(entrega, 'prova', 'final.mp4'), { recursive: true });
  fs.copyFileSync(video.file, path.join(entrega, 'final.mp4'));
  fs.copyFileSync(video.pacoteFile, path.join(entrega, 'prova', 'final.mp4', 'pacote.json'));

  const provider = await providerReviewing(GOOD_KEY);
  const { server } = await openSession({ ...environmentOf(GEMINI, GOOD_KEY, provider.url), ESTUDIO_POLL_INTERVAL_MS: '10' });
  const result = await callTool(server, 'review_video', { folder: video.folder, render: 'entrega/final.mp4' });

  assert.equal(resultOf(result).pacote, 'entrega/prova/final.mp4/pacote.json');
  const written = JSON.parse(fs.readFileSync(path.join(entrega, 'prova', 'final.mp4', 'pacote.json'), 'utf8'));
  assert.equal(written.checks.at(-1).check, 'second-opinion');
  assert.deepEqual(pacoteOf(video), video.pacote);
});

async function reviewThroughAgy(agy, args = {}, { key = GOOD_KEY, extraEnvironment = {}, video = videoWithPacote() } = {}) {
  const provider = await providerReviewing(GOOD_KEY);
  const environment = key ? environmentOf(GEMINI, key, provider.url) : { [GEMINI.baseUrlVariable]: provider.url };
  const { server } = await openAnySession({
    ...environment, ESTUDIO_POLL_INTERVAL_MS: '10', ...agy.environment, ...extraEnvironment,
  });
  const result = await callTool(server, 'review_video', { folder: video.folder, render: RENDER, ...args });
  return {
    result, provider, server, video,
  };
}

test('a signed-in agy watches the render first, the Gemini API is never called and the Pacote names agy at no API charge', async () => {
  const agy = standInAgy();

  const { result, provider, video } = await reviewThroughAgy(agy);

  const review = resultOf(result);
  assert.equal(review.ok, true);
  assert.equal(review.instrument, 'agy');
  assert.equal(review.model, AGY_MODEL);
  assert.equal(review.cost.usd, 0);
  assert.match(review.cost.basis, /Antigravity plan/);
  assert.equal(provider.requests.length, 0);
  assert.deepEqual(pacoteOf(video).checks.at(-1), {
    check: 'second-opinion',
    status: 'passed',
    judge: 'gemini',
    instrument: 'agy',
    model: AGY_MODEL,
    message: 'agy watched it and found nothing wrong.',
    findings: [],
    cost: review.cost,
    versaoDoPlugin: PLUGIN_VERSION,
  });
});

test('agy gets only a copy of the render in a folder of its own, the review schema and the Gemini model, and the folder is gone afterwards', async () => {
  const agy = standInAgy();

  const { video } = await reviewThroughAgy(agy, { brief: 'A documentary on the Mars Climate Orbiter.' });

  const [asked] = agy.tasks();
  assert.deepEqual(asked.files, ['video.mp4']);
  assert.equal(Buffer.from(asked.video, 'base64').equals(fs.readFileSync(video.file)), true);
  assert.equal(fs.existsSync(asked.folder), false);
  const option = (name) => asked.args[asked.args.indexOf(name) + 1];
  assert.equal(option('--model'), AGY_MODEL);
  assert.equal(option('--output-format'), 'json');
  assert.equal(option('--mode'), 'plan');
  assert.deepEqual(JSON.parse(option('--json-schema')).required, ['verdict', 'summary', 'findings', 'watched']);
  assert.match(option('-p'), /set watched to false/);
  assert.match(option('-p'), /did not make this video/);
  assert.match(option('-p'), /Mars Climate Orbiter/);
  assert.match(option('--print-timeout'), /^\d+s$/);
  assert.equal(asked.keys.includes(GEMINI.keyVariable), false);
});

test('agy\'s time limit grows with the length of the render', async () => {
  const agy = standInAgy();

  await reviewThroughAgy(agy, {}, { video: videoWithPacote({ seconds: 47 }) });

  const [asked] = agy.tasks();
  assert.equal(asked.args[asked.args.indexOf('--print-timeout') + 1], '590s');
});

test('agy\'s rejection fails the Pacote with its findings', async () => {
  const agy = standInAgy({
    opinion: { verdict: 'rejected', summary: 'One problem.', findings: [{ at: '00:22', aspect: 'picture', message: 'The card covers the subject.' }] },
  });

  const { result, video } = await reviewThroughAgy(agy);

  assert.equal(resultOf(result).status, 'failed');
  assert.equal(pacoteOf(video).veredito, 'reprovado');
  assert.equal(pacoteOf(video).checks.at(-1).message, 'One problem. 00:22 The card covers the subject.');
});

test('the estimate with agy signed in quotes agy at 0 USD with its time limit, at most an hour, and runs no review', async () => {
  const agy = standInAgy();

  const { result, provider, video } = await reviewThroughAgy(agy, { estimateOnly: true });

  const estimate = resultOf(result);
  assert.equal(estimate.instrument, 'agy');
  assert.equal(estimate.cost.usd, 0);
  assert.equal(estimate.timeLimitSeconds, 3600);
  assert.equal(agy.tasks().length, 0);
  assert.equal(provider.requests.length, 0);
  assert.deepEqual(pacoteOf(video), video.pacote);
});

test('with agy signed in and no Gemini key, agy still judges', async () => {
  const { result } = await reviewThroughAgy(standInAgy(), {}, { key: null });

  assert.equal(resultOf(result).instrument, 'agy');
});

for (const [label, agy, agyFallback] of [
  ['an agy that is not installed', { environment: withoutAgy(), tasks: () => [] }, 'absent'],
  ['an agy that is not signed in', standInAgy({ signedIn: false }), 'not-signed-in'],
  ['an agy whose plan has no Gemini model', standInAgy({ model: 'claude-opus-5-5-high' }), 'no-gemini-model'],
]) {
  test(`${label} is skipped: the Gemini API judges, and the Pacote says why agy did not`, async () => {
    const { result, provider, video } = await reviewThroughAgy(agy);

    const review = resultOf(result);
    assert.equal(review.instrument, 'gemini-api');
    assert.equal(review.agyFallback, agyFallback);
    assert.equal(review.model, REVIEW_MODEL);
    assert.equal(provider.heard.interactions.length, 1);
    assert.equal(agy.tasks().length, 0);
    const opinion = pacoteOf(video).checks.at(-1);
    assert.equal(opinion.instrument, 'gemini-api');
    assert.equal(opinion.agyFallback, agyFallback);
    assert.equal(opinion.cost.usd, COST_OF_TEN_MINUTES.before);
  });
}

test('an agy that is not signed in and no Gemini key is the refusal "missing" that names both', async () => {
  const { result, provider } = await reviewThroughAgy(standInAgy({ signedIn: false }), {}, { key: null });

  assert.equal(refusalOf(result).reason, 'missing');
  assert.match(refusalOf(result).message, /not signed in/);
  assert.match(refusalOf(result).message, /Gemini API key/);
  assert.equal(result.structuredContent.agyFallback, 'not-signed-in');
  assert.equal(provider.requests.length, 0);
});

for (const [label, behaviour, agyReason, extraEnvironment] of [
  ['an agy review that fails', 'fails', 'failed', {}],
  ['an agy review that answers no readable verdict', 'unreadable', 'unreadable', {}],
  ['an agy review that runs out of time', 'hangs', 'timed-out', { ESTUDIO_AGY_TIMEOUT_MS: '300' }],
]) {
  test(`${label} is the refusal agy-failed, charges nothing, leaves the Pacote and its folder is deleted`, async () => {
    const agy = standInAgy({ review: behaviour });

    const { result, provider, video } = await reviewThroughAgy(agy, {}, { extraEnvironment });

    assert.equal(refusalOf(result).reason, 'agy-failed');
    assert.equal(result.structuredContent.agyReason, agyReason);
    assert.match(refusalOf(result).message, /afterAgyFailed/);
    assert.equal(provider.requests.length, 0);
    assert.deepEqual(pacoteOf(video), video.pacote);
    const [asked] = agy.tasks();
    assert.equal(fs.existsSync(asked.folder), false);
  });
}

test('the agy-failed refusal of a review that exits with an error says how agy stopped', async () => {
  const { result } = await reviewThroughAgy(standInAgy({ review: 'fails' }));

  assert.match(refusalOf(result).message, /The Antigravity CLI \(agy\) stopped without a review \(exit 3, status none\): quota exhausted for this plan Nothing was charged/);
});

test('the agy-failed refusal of a review with no readable verdict names the tools agy was refused', async () => {
  const agy = standInAgy({ review: 'unreadable', deniedActions: [{ display_name: 'Bash' }, { action: 'write_file' }] });

  const { result } = await reviewThroughAgy(agy);

  assert.match(refusalOf(result).message, /The Antigravity CLI \(agy\) answered without a verdict the studio can read \(it was refused the tools Bash, write_file\)\./);
});

test('the agy-failed refusal of a review that runs out of time says how long agy was given', async () => {
  const { result } = await reviewThroughAgy(standInAgy({ review: 'hangs' }), {}, { extraEnvironment: { ESTUDIO_AGY_TIMEOUT_MS: '1000' } });

  assert.match(refusalOf(result).message, /The Antigravity CLI \(agy\) had not finished after 1 s and was stopped\./);
});

test('after agy failed, the Gemini API is quoted and asks for the review without trying agy again, and the Pacote records why', async () => {
  const agy = standInAgy({ review: 'fails' });

  const quote = await reviewThroughAgy(agy, { afterAgyFailed: 'failed', estimateOnly: true });
  const { result, video, provider } = await reviewThroughAgy(agy, { afterAgyFailed: 'failed' });

  assert.equal(resultOf(quote.result).instrument, 'gemini-api');
  assert.equal(resultOf(quote.result).cost.usd, COST_OF_TEN_MINUTES.before);
  assert.equal(agy.calls().length, 0);
  assert.equal(resultOf(result).instrument, 'gemini-api');
  assert.equal(provider.heard.interactions.length, 1);
  assert.equal(pacoteOf(video).checks.at(-1).agyFallback, 'failed');
});

test('an afterAgyFailed that is not a reason agy gives is refused and nobody is called', async () => {
  const agy = standInAgy();

  const { result, provider } = await reviewThroughAgy(agy, { afterAgyFailed: 'bored' });

  assert.equal(refusalOf(result).reason, 'invalid');
  assert.equal(agy.calls().length, 0);
  assert.equal(provider.requests.length, 0);
});

function temporaryFolder(prefix) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  temporaryFolders.push(folder);
  return folder;
}

const realRenders = new Map();

function realRender(size, { noise = 0 } = {}) {
  const key = `${size}/${noise}`;
  if (!realRenders.has(key)) {
    const file = path.join(temporaryFolder('estudio-real-render-'), 'render.mp4');
    const picture = `testsrc2=s=${size}:r=30:d=2${noise ? `,noise=alls=${noise}:allf=t` : ''}`;
    ffmpeg('-f', 'lavfi', '-i', picture, '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file);
    realRenders.set(key, fs.readFileSync(file));
  }
  return realRenders.get(key);
}


const failingEncodeFfmpeg = `#!/bin/sh
case "$*" in
  *-c:v*) echo "Conversion failed!" >&2; exit 1 ;;
esac
exec "${tools.ffmpeg}" "$@"
`;

function nvidiaStandIn({ lists, opens }) {
  const folder = temporaryFolder('estudio-stand-in-');
  const log = path.join(folder, 'ffmpeg.log');
  const output = path.join(folder, 'copy.mp4');
  const copy = realRender('640x360');
  fs.writeFileSync(output, copy);
  const script = `#!/bin/sh
printf '%s\\n' "$*" >> "${log}"
case "$*" in
  *-encoders*) echo " V....D libx264 libx264 H.264"; ${lists ? 'echo " V....D h264_nvenc NVIDIA NVENC H.264 encoder (codec h264)"' : ':'} ;;
  *lavfi*h264_nvenc*) ${opens ? 'exit 0' : 'echo "Cannot load libcuda.so.1" >&2; exit 1'} ;;
  *) for last; do :; done; /bin/cp "${output}" "$last" ;;
esac
`;
  const encodes = () => fs.readFileSync(log, 'utf8').split('\n').filter((call) => call.includes(path.basename(RENDER)));
  return { script, copy, encodes };
}

function pluginDataWith(ffmpegScript) {
  const data = temporaryFolder('estudio-dados-');
  const folder = path.join(data, 'runtime', 'ffmpeg');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'ffmpeg'), ffmpegScript, { mode: 0o755 });
  fs.symlinkSync(tools.ffprobe, path.join(folder, 'ffprobe'));
  return data;
}

const ffmpegWithoutNvenc = () => `#!/bin/sh
case "$*" in
  *-encoders*) "${tools.ffmpeg}" "$@" | /usr/bin/grep -v h264_nvenc ;;
  *) exec "${tools.ffmpeg}" "$@" ;;
esac
`;

const realFfmpeg = () => `#!/bin/sh\nexec "${tools.ffmpeg}" "$@"\n`;

function reviewOf(bytes, {
  ffmpegScript = realFfmpeg(), args = {}, extraEnvironment = {}, ...reviewOptions
} = {}) {
  return reviewWith(args, {
    video: videoWithPacote({ bytes, seconds: 2 }),
    extraEnvironment: { CLAUDE_PLUGIN_DATA: pluginDataWith(ffmpegScript), ...extraEnvironment },
    ...reviewOptions,
  });
}

function probedUpload(bytes) {
  const file = path.join(temporaryFolder('estudio-uploaded-'), 'uploaded.mp4');
  fs.writeFileSync(file, bytes);
  const streams = streamsOf(file);
  const picture = streams.find((stream) => stream.codec_type === 'video');
  return {
    width: picture.width, height: picture.height, audio: streams.filter((stream) => stream.codec_type === 'audio'), bitsPerSecond: (bytes.length * 8) / 2,
  };
}

const encodesLoggedIn = (log) => encodeCallsLoggedIn(log, path.basename(RENDER));

const reviewCopyFolders = () => fs.readdirSync(os.tmpdir()).filter((name) => name.startsWith('estudio-review-copy-'));

test('a render larger than 1080 px on its short side goes up as a copy of at most 1080 px, with its audio, smaller than the original', needsFfmpeg, async () => {
  const original = realRender('2560x1440');

  const { provider, result } = await reviewOf(original);

  assertReviewed(result);
  const [upload] = provider.heard.uploads;
  const sent = probedUpload(upload.bytes);
  assert.deepEqual([sent.width, sent.height], [1920, 1080]);
  assert.equal(sent.audio.length, 1);
  assert.ok(upload.bytes.length < original.length, `${upload.bytes.length} bytes against the original's ${original.length}`);
  assert.equal(resultOf(result).upload, 'reduced-copy');
});

test('a computer without a usable NVIDIA card gets the same copy from libx264', { ...needsFfmpeg, skip: needsFfmpeg.skip ?? (fs.existsSync('/usr/bin/grep') ? false : 'no /usr/bin/grep') }, async () => {
  const original = realRender('2560x1440');

  const { provider, result } = await reviewOf(original, { ffmpegScript: ffmpegWithoutNvenc() });

  assertReviewed(result);
  const upload = provider.heard.uploads[0];
  const sent = probedUpload(upload.bytes);
  assert.deepEqual([sent.width, sent.height], [1920, 1080]);
  assert.equal(sent.audio.length, 1);
  assert.ok(upload.bytes.length < original.length);
  assert.ok(upload.bytes.includes(Buffer.from('libx264')), 'the copy was not encoded by libx264');
});

test('a vertical render is reduced on its short side, which is its width', needsFfmpeg, async () => {
  const original = realRender('1440x2560');

  const { provider, result } = await reviewOf(original);

  assertReviewed(result);
  const sent = probedUpload(provider.heard.uploads[0].bytes);
  assert.deepEqual([sent.width, sent.height], [1080, 1920]);
  assert.equal(sent.audio.length, 1);
});

test('a render of 1080 px at a high bitrate goes up as a copy under the bitrate cap, still 1080 px', needsFfmpeg, async () => {
  const original = realRender('1920x1080', { noise: 2 });
  const originalBitsPerSecond = (original.length * 8) / 2;
  assert.ok(originalBitsPerSecond > 5000000, 'the fixture must be a high bitrate render');

  const { provider, result } = await reviewOf(original);

  assertReviewed(result);
  const sent = probedUpload(provider.heard.uploads[0].bytes);
  assert.deepEqual([sent.width, sent.height], [1920, 1080]);
  assert.equal(sent.audio.length, 1);
  assert.ok(sent.bitsPerSecond < originalBitsPerSecond / 2, `${sent.bitsPerSecond} bits per second against the original's ${originalBitsPerSecond}`);
  assert.ok(provider.heard.uploads[0].bytes.length < original.length);
});

test('the verdict names the original render in the Pacote, never the copy that was watched', needsFfmpeg, async () => {
  const original = realRender('2560x1440');

  const { provider, result, video } = await reviewOf(original);

  assertReviewed(result);
  const pacote = pacoteOf(video);
  assert.equal(pacote.sha256, sha256(original));
  assert.notEqual(pacote.sha256, sha256(provider.heard.uploads[0].bytes));
  assert.equal(pacote.checks.at(-1).check, 'second-opinion');
  assert.equal(pacote.checks.at(-1).status, 'passed');
  assert.deepEqual(fs.readFileSync(video.file), original);
});

test('the Pacote still belongs to the render after the review, so a second review is accepted', needsFfmpeg, async () => {
  const { server, video } = await reviewOf(realRender('2560x1440'));

  const again = await callTool(server, 'review_video', { folder: video.folder, render: RENDER });

  assert.equal(resultOf(again).ok, true);
  assert.equal(pacoteOf(video).checks.filter((entry) => entry.check === 'second-opinion').length, 1);
});

test('a render already within the limits is uploaded as it is, without a re-encode', needsFfmpeg, async () => {
  const original = realRender('640x360');
  const log = path.join(temporaryFolder('estudio-calls-'), 'ffmpeg.log');

  const { provider, result } = await reviewOf(original, { ffmpegScript: loggingFfmpegScript(log) });

  assertReviewed(result);
  assert.equal(resultOf(result).upload, 'original-within-limits');
  assert.deepEqual(provider.heard.uploads[0].bytes, original);
  assert.equal(fs.existsSync(log), false, 'ffmpeg ran');
});

test('a render ffprobe cannot read goes up as it is, and the answer says it was not measured', needsFfmpeg, async () => {
  const original = mp4Of(60);

  const { provider, result } = await reviewOf(original);

  assertReviewed(result);
  assert.equal(resultOf(result).upload, 'original-unreadable');
  assert.deepEqual(provider.heard.uploads[0].bytes, original);
});

test('a computer with no ffmpeg uploads the render as it is, and the answer says so', async () => {
  const original = mp4Of(60);

  const { provider, result } = await reviewWith({}, { video: videoWithPacote({ bytes: original }) });

  assertReviewed(result);
  assert.equal(resultOf(result).upload, 'original-no-ffmpeg');
  assert.deepEqual(provider.heard.uploads[0].bytes, original);
});

test('a large render already lighter than its copy would be goes up as it is', needsFfmpeg, async () => {
  const file = path.join(temporaryFolder('estudio-light-render-'), 'render.mp4');
  ffmpeg('-f', 'lavfi', '-i', 'color=c=black:s=2560x1440:r=30:d=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-c:v', 'libx264', '-crf', '45', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '32k', '-shortest', file);
  const original = fs.readFileSync(file);
  const before = new Set(reviewCopyFolders());

  const { provider, result } = await reviewWith({}, {
    video: videoWithPacote({ bytes: original, seconds: 4 }),
    extraEnvironment: { CLAUDE_PLUGIN_DATA: pluginDataWith(realFfmpeg()) },
  });

  assertReviewed(result);
  assert.equal(resultOf(result).upload, 'original-lighter');
  assert.deepEqual(provider.heard.uploads[0].bytes, original);
  assert.deepEqual(reviewCopyFolders().filter((name) => !before.has(name)), []);
});

test('ffmpeg and ffprobe are found on the computer\'s PATH when the plugin data folder has none', needsFfmpeg, async () => {
  const programs = temporaryFolder('estudio-path-');
  fs.writeFileSync(path.join(programs, 'ffmpeg'), realFfmpeg(), { mode: 0o755 });
  fs.symlinkSync(tools.ffprobe, path.join(programs, 'ffprobe'));
  const original = realRender('2560x1440');

  const { provider, result } = await reviewWith({}, {
    video: videoWithPacote({ bytes: original, seconds: 2 }),
    extraEnvironment: { PATH: programs },
  });

  assertReviewed(result);
  assert.ok(provider.heard.uploads[0].bytes.length < original.length);
});

test('the estimate re-encodes nothing and calls nobody', needsFfmpeg, async () => {
  const log = path.join(temporaryFolder('estudio-calls-'), 'ffmpeg.log');

  const { provider, result } = await reviewOf(realRender('2560x1440'), { ffmpegScript: loggingFfmpegScript(log), args: { estimateOnly: true } });

  assert.equal(resultOf(result).estimateOnly, true);
  assert.equal(provider.requests.length, 0);
  assert.equal(fs.existsSync(log), false, 'ffmpeg ran');
});

test('on a computer whose NVIDIA card opens, the copy is encoded through NVENC under the review bitrate cap', needsFfmpeg, async () => {
  const standIn = nvidiaStandIn({ lists: true, opens: true });

  const { provider, result } = await reviewOf(realRender('2560x1440'), { ffmpegScript: standIn.script });

  assertReviewed(result);
  const [encode] = standIn.encodes();
  assert.match(encode, /-c:v h264_nvenc .*-cq 32/);
  assert.match(encode, /-maxrate 2000k -bufsize 4000k/);
  assert.match(encode, /-c:a aac -b:a 128k/);
  assert.deepEqual(provider.heard.uploads[0].bytes, standIn.copy);
});

test('on a computer whose NVIDIA card does not open, the copy is encoded with libx264 under the same bitrate cap', needsFfmpeg, async () => {
  const standIn = nvidiaStandIn({ lists: true, opens: false });

  const { provider, result } = await reviewOf(realRender('2560x1440'), { ffmpegScript: standIn.script });

  assertReviewed(result);
  const [encode] = standIn.encodes();
  assert.match(encode, /-c:v libx264 .*-crf 30/);
  assert.doesNotMatch(encode, /nvenc/);
  assert.match(encode, /-maxrate 2000k -bufsize 4000k/);
  assert.deepEqual(provider.heard.uploads[0].bytes, standIn.copy);
});

test('a copy whose NVENC encode fails after the card opened is encoded again with libx264, and goes up as 1920x1080', needsFfmpeg, async () => {
  const log = path.join(temporaryFolder('estudio-calls-'), 'ffmpeg.log');

  const { provider, result } = await reviewOf(realRender('2560x1440'), { ffmpegScript: nvencSessionsTakenFfmpegScript(log) });

  assertReviewed(result);
  assert.equal(resultOf(result).upload, 'reduced-copy');
  const upload = provider.heard.uploads[0];
  const sent = probedUpload(upload.bytes);
  assert.deepEqual([sent.width, sent.height], [1920, 1080]);
  assert.equal(sent.audio.length, 1);
  assert.ok(upload.bytes.includes(Buffer.from('libx264')), 'the copy was not encoded by libx264');
  const [first, second, ...others] = encodesLoggedIn(log);
  assert.match(first, /-c:v h264_nvenc /);
  assert.match(second, /-c:v libx264 .*-crf 30/);
  assert.match(second, /-maxrate 2000k -bufsize 4000k/);
  assert.deepEqual(others, []);
});

test('a copy that neither NVENC nor libx264 can encode is the same refusal after both were tried, with nothing uploaded', needsFfmpeg, async () => {
  const log = path.join(temporaryFolder('estudio-calls-'), 'ffmpeg.log');
  const before = new Set(reviewCopyFolders());
  const video = videoWithPacote({ bytes: realRender('2560x1440'), seconds: 2 });

  const { result, provider } = await reviewWith({}, {
    video,
    extraEnvironment: { CLAUDE_PLUGIN_DATA: pluginDataWith(nvencSessionsTakenFfmpegScript(log, { x264Works: false })) },
  });

  assert.equal(result.isError, true);
  assert.equal(refusalOf(result).reason, 'unexpected');
  assert.match(refusalOf(result).message, /could not encode the reduced copy/);
  assert.equal(provider.requests.length, 0);
  assert.deepEqual(pacoteOf(video), video.pacote);
  assert.deepEqual(reviewCopyFolders().filter((name) => !before.has(name)), []);
  assert.deepEqual(encodersOf(encodesLoggedIn(log)), ['h264_nvenc', 'libx264']);
});

test('a copy that cannot be encoded is a refusal, nothing is uploaded and the Pacote is left as it was', needsFfmpeg, async () => {
  const before = new Set(reviewCopyFolders());
  const video = videoWithPacote({ bytes: realRender('2560x1440'), seconds: 2 });

  const { result, provider } = await reviewWith({}, {
    video,
    extraEnvironment: { CLAUDE_PLUGIN_DATA: pluginDataWith(failingEncodeFfmpeg) },
  });

  assert.equal(result.isError, true);
  assert.equal(refusalOf(result).reason, 'unexpected');
  assert.match(refusalOf(result).message, /could not encode the reduced copy/);
  assert.match(refusalOf(result).message, /time limit of \d+ minutes/);
  assert.match(refusalOf(result).message, /Nothing was charged and the Pacote is as it was/);
  assert.match(refusalOf(result).message, /Preparação/);
  assert.equal(provider.requests.length, 0);
  assert.deepEqual(pacoteOf(video), video.pacote);
  assert.deepEqual(reviewCopyFolders().filter((name) => !before.has(name)), []);
});

for (const [label, options] of [
  ['the review ends', {}],
  ['Gemini rejects the key after the copy was made', { providerKey: 'another-key' }],
]) {
  test(`the copy is deleted when ${label}`, needsFfmpeg, async () => {
    const before = new Set(reviewCopyFolders());
    const log = path.join(temporaryFolder('estudio-calls-'), 'ffmpeg.log');

    await reviewOf(realRender('2560x1440'), { ffmpegScript: loggingFfmpegScript(log), ...options });

    assert.equal(fs.existsSync(log), true, 'the copy was never made');
    assert.deepEqual(reviewCopyFolders().filter((name) => !before.has(name)), []);
  });
}

test('the tool says the upload is a reduced copy that the Pacote does not name', async () => {
  const { server } = await openSession({});

  const { result } = await server.request('tools/list', {});

  const { description } = result.tools.find((candidate) => candidate.name === 'review_video');
  assert.match(description, /reduced copy of the render, at most 1080 px on its short side/);
  assert.match(description, /the Pacote still names the original render/);
});

const PILOT = path.join(repoRoot, '.git', 'verify-estudio', 'runs', '20261201-134834', 'estudio', 'tree', 'projetos', 'Órbita Perdida', 'videos', 'Piloto', 'entrega', 'Piloto 16x9.mp4');

function signedInAgy() {
  if (process.env.ESTUDIO_TESTE_REDE !== '1') return 'set ESTUDIO_TESTE_REDE=1 to have the real agy service watch the pilot render';
  const run = spawnSync('agy', ['models'], { encoding: 'utf8', timeout: 30000 });
  if (run.error) return 'agy is not installed on this computer';
  if (run.status !== 0 || /sign in/i.test(`${run.stdout}${run.stderr}`)) return 'agy is not signed in on this computer';
  if (!run.stdout.split('\n').some((line) => line.startsWith(AGY_MODEL))) return `agy does not offer ${AGY_MODEL}`;
  if (!fs.existsSync(PILOT)) return 'the pilot render of the verify-estudio run is not on this computer';
  return null;
}

const agySkip = signedInAgy();

test('the real agy watches the pilot render and its verdict enters the Pacote', { skip: agySkip ?? false }, async (t) => {
  const agyFolders = () => fs.readdirSync(os.tmpdir()).filter((name) => name.startsWith('estudio-agy-'));
  const before = new Set(agyFolders());
  const video = videoWithPacote({ bytes: fs.readFileSync(PILOT), seconds: 47 });
  const { server } = await openAnySession({ PATH: process.env.PATH, HOME: os.homedir(), ESTUDIO_AGY_TIMEOUT_MS: '3600000' });

  const result = await callTool(server, 'review_video', { folder: video.folder, render: RENDER, brief: 'A 47-second documentary opening on the Mars Climate Orbiter, lost in 1999 over a units mix-up.' });

  const review = resultOf(result);
  t.diagnostic(JSON.stringify(review));
  assert.equal(review.ok, true, JSON.stringify(result));
  assert.equal(review.instrument, 'agy');
  assert.ok(['passed', 'failed'].includes(review.status));
  const opinion = pacoteOf(video).checks.at(-1);
  assert.equal(opinion.instrument, 'agy');
  assert.equal(opinion.model, AGY_MODEL);
  assert.equal(opinion.cost.usd, 0);
  assert.deepEqual(agyFolders().filter((name) => !before.has(name)), [], 'the run leaves none of its own temporary folders');
});

const agyCopyFolders = () => fs.readdirSync(os.tmpdir()).filter((name) => name.startsWith('estudio-agy-copy-'));

test('a render larger than agy can open reaches agy as a copy under its limit, and the Pacote still names the original', needsFfmpeg, async () => {
  const original = realRender('1920x1080', { noise: 2 });
  const limit = Math.floor(original.length / 3);
  const agy = standInAgy();
  const before = agyCopyFolders();

  const { result, video } = await reviewThroughAgy(agy, {}, {
    video: videoWithPacote({ bytes: original, seconds: 2 }),
    extraEnvironment: { CLAUDE_PLUGIN_DATA: pluginDataWith(realFfmpeg()), ESTUDIO_AGY_MAX_BYTES: String(limit) },
  });

  assert.equal(resultOf(result).instrument, 'agy');
  const [asked] = agy.tasks();
  const sent = Buffer.from(asked.video, 'base64');
  assert.ok(sent.length <= limit, `agy got ${sent.length} bytes, above its limit of ${limit}`);
  assert.equal(sent.equals(original), false);
  assert.equal(probedUpload(sent).audio.length, 1);
  assert.equal(pacoteOf(video).checks.at(-1).instrument, 'agy');
  assert.deepEqual(agyCopyFolders(), before);
});

test('a render too long to fit agy\'s limit is agy-failed too-large, agy is never asked and the Pacote is as it was', async () => {
  const agy = standInAgy();
  const video = videoWithPacote({ seconds: 600 });

  const { result } = await reviewThroughAgy(agy, {}, { video, extraEnvironment: { ESTUDIO_AGY_MAX_BYTES: '1000' } });

  assert.equal(result.isError, true);
  assert.equal(refusalOf(result).reason, 'agy-failed');
  assert.equal(result.structuredContent.agyReason, 'too-large');
  assert.equal(agy.tasks().length, 0);
  assert.deepEqual(pacoteOf(video), video.pacote);
});

test('an agy that says it could not watch the file is agy-failed unwatched, never a rejection in the Pacote', async () => {
  const agy = standInAgy({
    opinion: {
      verdict: 'rejected', summary: 'The file video.mp4 is 1.7 GB, above the 100 MB read_file limit, so it could not be opened.', findings: [], watched: false,
    },
  });
  const video = videoWithPacote();

  const { result } = await reviewThroughAgy(agy, {}, { video });

  assert.equal(result.isError, true);
  assert.equal(refusalOf(result).reason, 'agy-failed');
  assert.equal(result.structuredContent.agyReason, 'unwatched');
  assert.match(refusalOf(result).message, /100 MB read_file limit/);
  assert.deepEqual(pacoteOf(video), video.pacote);
});

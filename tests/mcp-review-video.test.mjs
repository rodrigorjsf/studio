import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { callTool, openSession, startProvider } from './support/mcp-session.mjs';
import { SERVICE_ACCESS, environmentOf } from './support/service-access.mjs';
import {
  REVIEW_MODEL, SESSION_PATH, UPLOADED_FILE, mp4Of, providerReviewing, reviewAnswer,
} from './support/fake-review.mjs';

const temporaryFolders = [];
after(() => {
  temporaryFolders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true }));
});

const GOOD_KEY = 'good-key-123';
const SECRET = 'sk-never-leak-THIS-0123456789';
const GEMINI = SERVICE_ACCESS.gemini;
const RENDER = 'revisao/v01/narrado.mp4';
const PASSED_CHECKS = [
  { check: 'loudness', status: 'passed', integrated: -16.1 },
  { check: 'frames', status: 'passed', quadros: [] },
];

const resultOf = (result) => JSON.parse(result.content[0].text);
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
  key = GOOD_KEY, providerKey = GOOD_KEY, answer, processingPolls, finalState, extraEnvironment = {}, video = videoWithPacote(),
} = {}) {
  const provider = await providerReviewing(providerKey, { answer, processingPolls, finalState });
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
    model: REVIEW_MODEL,
    message: 'The pacing holds and the music stays under the voice.',
    findings: [],
    cost: review.cost,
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
  const { provider, video } = await reviewWith();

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

const COST_OF_TEN_MINUTES = { before: 0.1455, after: 0.291 };

test('the review reports its cost in dollars, priced from the length of the file at the Gemini list price', async () => {
  const { result, video } = await reviewWith();

  const review = resultOf(result);
  assert.equal(review.durationSeconds, 600);
  assert.equal(review.cost.usd, COST_OF_TEN_MINUTES.before);
  assert.equal(review.cost.currency, 'USD');
  assert.match(review.cost.priceDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(review.cost.basis.includes('174000'));
  assert.deepEqual(pacoteOf(video).checks.at(-1).cost, review.cost);
});

test('the Gemini rate that doubles on 2027-01-01 is the rate charged from that day', async () => {
  const { result } = await reviewWith({}, { extraEnvironment: { ESTUDIO_TODAY: '2027-01-01' } });

  assert.equal(resultOf(result).cost.usd, COST_OF_TEN_MINUTES.after);
});

test('the length comes from the file, wherever its movie header sits', async () => {
  const video = videoWithPacote({ bytes: mp4Of(90, { timescale: 600, movieAt: 'start' }) });

  const { result } = await reviewWith({}, { video });

  assert.equal(resultOf(result).durationSeconds, 90);
  assert.equal(resultOf(result).cost.usd, 0.034575);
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
  assert.match(tool.description, /list price of \d{4}-\d{2}-\d{2}: 0\.01305 USD per minute of video plus 0\.015 USD per review/);
  assert.match(tool.description, /0\.0261 USD plus 0\.03 USD from 2027-01-01/);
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

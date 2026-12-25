// Seam 4 — the services server, against a local fake Gemini API (issue #223): the server tells a
// minute limit, a day limit and an empty balance apart from the error body's own fields (the
// Interactions API's `error.code`, or the QuotaFailure `quotaId` of the older shape), and does the
// right thing for each: it waits on the minute limit, draws with Nano Banana 2.1 on the day limit
// (and keeps it for the rest of that Vídeo), stops at once when there is no balance, and never
// changes the voice or the model of a narration.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { callTool, openSession, startProvider } from './support/mcp-session.mjs';
import { SERVICE_ACCESS, environmentOf } from './support/service-access.mjs';
import {
  PNG_BYTES, imageAnswer, refusalOf, resultOf, videoFolderFactory,
} from './support/fake-images.mjs';
import { pcmBytes, toneClip } from './support/fake-voices.mjs';
import { pluginText } from './support/shipped.mjs';

const newVideoFolder = videoFolderFactory('estudio-limites-');

const SECRET = 'sk-never-leak-THIS-0123456789';
const GEMINI = SERVICE_ACCESS.gemini;
const MODEL_3 = 'gemini-nano-banana-3';
const MODEL_2_1 = 'gemini-nano-banana-2.1';
const SPEECH_MODEL = 'gemini-3.8-flash-tts';
// Every wait of these tests runs at a hundredth of the provider's seconds; the maximum is still
// compared with the seconds the provider asked for.
const FAST_WAITS = { ESTUDIO_LIMIT_WAIT_SCALE: '0.01' };

const errorBody = (code, extra = {}) => ({ error: { code, message: `Limit hit for the key ${SECRET}. Please retry later.`, ...extra } });
const MINUTE = { status: 429, body: errorBody('rate_limit_exceeded'), retryAfter: '30' };
const DAY = { status: 429, body: errorBody('quota_exceeded') };
const NO_BALANCE = { status: 402, body: errorBody('payment_required') };
const UNCLASSIFIED = { status: 429, body: { error: `something limited the key ${SECRET}` } };
const SPEND_ON_429 = { status: 429, body: errorBody('payment_required') };
// The older generateContent shape: the class is in the QuotaFailure's quotaId.
const OLD_SHAPE_DAY = {
  status: 429,
  body: {
    error: {
      code: 429,
      status: 'RESOURCE_EXHAUSTED',
      message: 'You exceeded your current quota.',
      details: [
        { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaMetric: 'generativelanguage.googleapis.com/generate_content_requests', quotaId: 'GenerateRequestsPerDayPerProjectPerModel' }] },
        { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '1s' },
      ],
    },
  },
};
const OLD_SHAPE_MINUTE = {
  status: 429,
  body: {
    error: {
      code: 429,
      status: 'RESOURCE_EXHAUSTED',
      message: 'You exceeded your current quota.',
      details: [
        { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier' }] },
        { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '20s' },
      ],
    },
  },
};

// A fake Gemini API that answers each request with the next answer of `script` for its model
// (`ok` draws or speaks), and keeps what it heard and when.
async function fakeGemini(script) {
  const heard = [];
  const turns = {};
  const provider = await startProvider((request, response, recorded) => {
    const body = JSON.parse(recorded.body);
    heard.push({ model: body.model, at: Date.now(), body });
    const plan = script[body.model] ?? ['ok'];
    const index = turns[body.model] ?? 0;
    turns[body.model] = index + 1;
    const answer = plan[Math.min(index, plan.length - 1)];
    if (answer === 'ok') {
      response.writeHead(200, { 'content-type': 'application/json' });
      const isSpeech = body.response_format?.type === 'audio';
      response.end(JSON.stringify(isSpeech
        ? { steps: [{ type: 'model_output', content: [{ type: 'audio', mime_type: 'audio/l16', data: pcmBytes(toneClip()).toString('base64') }] }] }
        : imageAnswer()));
      return;
    }
    response.writeHead(answer.status, { 'content-type': 'application/json', ...(answer.retryAfter ? { 'retry-after': answer.retryAfter } : {}) });
    response.end(JSON.stringify(answer.body));
  });
  return { ...provider, heard, models: () => heard.map(({ model }) => model) };
}

async function sessionWith(script, environment = FAST_WAITS) {
  const provider = await fakeGemini(script);
  const { server } = await openSession({ ...environmentOf(GEMINI, SECRET, provider.url), ...environment });
  return { provider, server };
}

const drawIn = (server, folder, fileName = '01_farol.jpg') => callTool(server, 'generate_image', {
  prompt: 'A lighthouse on a cliff at dusk', shows: 'place', era: 'today', people: 0, folder, fileName,
});

function assertNoKey(result, server) {
  assert.ok(!JSON.stringify(result).includes(SECRET), 'the answer carries the key');
  assert.ok(!server.output().stdout.includes(SECRET));
}

test('a minute limit waits as long as the provider asked, then the image is drawn by the same model', async () => {
  const { provider, server } = await sessionWith({ [MODEL_3]: [MINUTE, 'ok'] });
  const folder = newVideoFolder();

  const result = await drawIn(server, folder);

  const image = resultOf(result);
  assert.notEqual(result.isError, true, JSON.stringify(result));
  assert.equal(image.model, MODEL_3);
  assert.equal(image.modelChange, undefined);
  assert.deepEqual(provider.models(), [MODEL_3, MODEL_3]);
  assert.ok(provider.heard[1].at - provider.heard[0].at >= 250, 'the retry came before the 30 s the provider asked (scaled)');
});

test('the older error shape is read too: a QuotaFailure per minute waits and tries again', async () => {
  const { provider, server } = await sessionWith({ [MODEL_3]: [OLD_SHAPE_MINUTE, 'ok'] });

  const result = await drawIn(server, newVideoFolder());

  assert.equal(resultOf(result).model, MODEL_3);
  assert.deepEqual(provider.models(), [MODEL_3, MODEL_3]);
});

test('a minute limit that does not clear stops after a few waits, with the provider\'s words and never the key', async () => {
  const { provider, server } = await sessionWith({ [MODEL_3]: [MINUTE] });

  const result = await drawIn(server, newVideoFolder());

  assert.equal(result.isError, true);
  const refusal = refusalOf(result);
  assert.equal(refusal.reason, 'limited');
  assert.equal(refusal.details.limite, 'minuto');
  assert.deepEqual(provider.models(), [MODEL_3, MODEL_3, MODEL_3]);
  assert.match(refusal.message, /Please retry later/);
  assertNoKey(result, server);
});

test('a wait longer than the studio\'s maximum is a refusal that says how long the provider asked for, with no second request', async () => {
  const { provider, server } = await sessionWith({ [MODEL_3]: [{ ...MINUTE, retryAfter: '600' }] });

  const result = await drawIn(server, newVideoFolder());

  const refusal = refusalOf(result);
  assert.equal(refusal.reason, 'limited');
  assert.equal(refusal.details.esperaPedidaSegundos, 600);
  assert.ok(refusal.details.esperaMaximaSegundos < 600);
  assert.match(refusal.message, /600 s/);
  assert.deepEqual(provider.models(), [MODEL_3]);
  assertNoKey(result, server);
});

test('a day limit draws the image with Nano Banana 2.1, and the answer says which model and why', async () => {
  const { provider, server } = await sessionWith({ [MODEL_3]: [DAY] });
  const folder = newVideoFolder();

  const result = await drawIn(server, folder);

  const image = resultOf(result);
  assert.notEqual(result.isError, true, JSON.stringify(result));
  assert.equal(image.model, MODEL_2_1);
  assert.deepEqual(image.modelChange, { from: MODEL_3, to: MODEL_2_1, reason: 'daily-limit' });
  assert.deepEqual(fs.readFileSync(image.path), PNG_BYTES);
  assert.deepEqual(provider.models(), [MODEL_3, MODEL_2_1]);
  assert.match(image.cost.basis, /Nano Banana 2\.1/);
  assert.equal(image.cost.usd, 0.0336);
});

test('2.1 gets the whole request 3 got: text, references, JPEG, frame and size', async () => {
  const { provider, server } = await sessionWith({ [MODEL_3]: [DAY] });
  const folder = newVideoFolder();
  const reference = path.join(folder, 'ancora.png');
  fs.writeFileSync(reference, PNG_BYTES);

  await callTool(server, 'generate_image', {
    prompt: 'A lighthouse on a cliff at dusk', shows: 'place', era: 'today', people: 0, folder, fileName: '01_farol.jpg', references: [reference], aspectRatio: '9:16', imageSize: '1K',
  });

  const [first, second] = provider.heard.map(({ body }) => body);
  assert.deepEqual({ ...second, model: MODEL_3 }, first);
});

test('the older error shape is read too: a QuotaFailure per day draws with 2.1', async () => {
  const { provider, server } = await sessionWith({ [MODEL_3]: [OLD_SHAPE_DAY] });

  const result = await drawIn(server, newVideoFolder());

  assert.equal(resultOf(result).model, MODEL_2_1);
  assert.deepEqual(provider.models(), [MODEL_3, MODEL_2_1]);
});

test('after the change, the next image of the same Vídeo goes straight to 2.1, also in a new session; another Vídeo starts on 3', async () => {
  const { provider, server } = await sessionWith({ [MODEL_3]: [DAY, 'ok'] });
  const folder = newVideoFolder();
  await drawIn(server, folder, '01.jpg');

  const next = resultOf(await drawIn(server, folder, '02.jpg'));
  const { server: later } = await openSession({ ...environmentOf(GEMINI, SECRET, provider.url), ...FAST_WAITS });
  const afterRestart = resultOf(await drawIn(later, folder, '03.jpg'));
  const other = resultOf(await drawIn(server, newVideoFolder(), '01.jpg'));

  assert.equal(next.model, MODEL_2_1);
  assert.deepEqual(next.modelChange, { from: MODEL_3, to: MODEL_2_1, reason: 'daily-limit' });
  assert.equal(afterRestart.model, MODEL_2_1);
  assert.equal(other.model, MODEL_3);
  assert.equal(other.modelChange, undefined);
  assert.deepEqual(provider.models(), [MODEL_3, MODEL_2_1, MODEL_2_1, MODEL_2_1, MODEL_3]);
});

test('when 2.1 is limited too, the studio stops and names both limits', async () => {
  const { provider, server } = await sessionWith({ [MODEL_3]: [DAY], [MODEL_2_1]: [DAY] });
  const folder = newVideoFolder();

  const result = await drawIn(server, folder);

  const refusal = refusalOf(result);
  assert.equal(refusal.reason, 'daily-limit');
  assert.match(refusal.message, /Nano Banana 3/);
  assert.match(refusal.message, /Nano Banana 2\.1/);
  assert.deepEqual(provider.models(), [MODEL_3, MODEL_2_1]);
  assert.equal(fs.existsSync(path.join(folder, 'gerados', '01_farol.jpg')), false);
  assert.equal(fs.existsSync(path.join(folder, 'modelo-de-imagem.json')), false, 'the Vídeo moves to 2.1 only once 2.1 drew');
  assertNoKey(result, server);
});

for (const [name, answer] of [['HTTP 402', NO_BALANCE], ['a 429 that says payment_required', SPEND_ON_429]]) {
  test(`${name} stops at once, with no second request and no change of model`, async () => {
    const { provider, server } = await sessionWith({ [MODEL_3]: [answer] });
    const folder = newVideoFolder();

    const result = await drawIn(server, folder);

    const refusal = refusalOf(result);
    assert.equal(refusal.reason, 'no-balance');
    assert.equal(refusal.details.limite, 'saldo');
    assert.deepEqual(provider.models(), [MODEL_3]);
    assertNoKey(result, server);
    const again = await drawIn(server, folder, '02.jpg');
    assert.equal(refusalOf(again).reason, 'no-balance');
    assert.deepEqual(provider.models(), [MODEL_3, MODEL_3], 'the Vídeo stays on 3');
  });
}

test('a 429 that cannot be classified waits and tries once, then tries 2.1 once', async () => {
  const { provider, server } = await sessionWith({ [MODEL_3]: [UNCLASSIFIED] });

  const result = await drawIn(server, newVideoFolder());

  const image = resultOf(result);
  assert.equal(image.model, MODEL_2_1);
  assert.deepEqual(image.modelChange, { from: MODEL_3, to: MODEL_2_1, reason: 'unclassified-limit' });
  assert.deepEqual(provider.models(), [MODEL_3, MODEL_3, MODEL_2_1]);
});

test('an unclassified 429 that 2.1 meets too stops, naming both limits', async () => {
  const { provider, server } = await sessionWith({ [MODEL_3]: [UNCLASSIFIED], [MODEL_2_1]: [UNCLASSIFIED] });

  const result = await drawIn(server, newVideoFolder());

  const refusal = refusalOf(result);
  assert.equal(refusal.reason, 'limited');
  assert.match(refusal.message, /Nano Banana 3/);
  assert.match(refusal.message, /Nano Banana 2\.1/);
  assert.deepEqual(provider.models(), [MODEL_3, MODEL_3, MODEL_2_1]);
  assertNoKey(result, server);
});

const VARIANTS = [
  { prompt: 'A lone lighthouse keeper on a cliff at dusk', shows: 'invented-figure', era: 'today', people: 1, fileName: 'miniatura-1.jpg' },
  { prompt: 'A coastal town below a huge dark cloud', shows: 'place', era: 'today', people: 0, fileName: 'miniatura-2.jpg' },
  { prompt: 'A crowd of villagers running along a pier at night', shows: 'crowd', era: 'today', fileName: 'miniatura-3.jpg' },
];

test('a thumbnail variant that meets the day limit is drawn by 2.1, the later ones too, and each image names its model', async () => {
  const { provider, server } = await sessionWith({ [MODEL_3]: ['ok', DAY] });
  const folder = newVideoFolder();

  const answer = resultOf(await callTool(server, 'generate_thumbnails', { variants: VARIANTS, folder }));

  assert.deepEqual(answer.images.map(({ model }) => model), [MODEL_3, MODEL_2_1, MODEL_2_1]);
  assert.deepEqual(answer.modelChange, { from: MODEL_3, to: MODEL_2_1, reason: 'daily-limit' });
  assert.deepEqual(provider.models(), [MODEL_3, MODEL_3, MODEL_2_1, MODEL_2_1]);
  assert.deepEqual(fs.readdirSync(path.join(folder, 'gerados')).filter((name) => name.endsWith('.jpg')).sort(), VARIANTS.map(({ fileName }) => fileName));
});

test('thumbnails already drawn are kept when a later variant meets both limits', async () => {
  const { server } = await sessionWith({ [MODEL_3]: ['ok', DAY], [MODEL_2_1]: [DAY] });
  const folder = newVideoFolder();

  const result = await callTool(server, 'generate_thumbnails', { variants: VARIANTS, folder });

  const refusal = refusalOf(result);
  assert.equal(refusal.reason, 'daily-limit');
  assert.deepEqual(refusal.details.feitas, ['gerados/miniatura-1.jpg']);
  assert.deepEqual(refusal.details.modelos, { 'gerados/miniatura-1.jpg': MODEL_3 });
  assert.match(refusal.message, /gerados\/miniatura-1\.jpg \(gemini-nano-banana-3\)/);
  assert.ok(fs.existsSync(path.join(folder, 'gerados', 'miniatura-1.jpg')));
  assertNoKey(result, server);
});

const narrateIn = (server, folder, args = {}) => callTool(server, 'narrate', {
  provider: 'gemini', voice: 'Kore', folder, text: 'Uma frase curta para narrar.', ...args,
});

test('narration waits on a minute limit and goes on with the same model and voice', async () => {
  const { provider, server } = await sessionWith({ [SPEECH_MODEL]: [MINUTE, 'ok'] });

  const result = await narrateIn(server, newVideoFolder());

  assert.notEqual(result.isError, true, JSON.stringify(result));
  assert.deepEqual(provider.models(), [SPEECH_MODEL, SPEECH_MODEL]);
  assert.deepEqual(provider.heard.map(({ body }) => body.generation_config.speech_config[0].voice), ['Kore', 'Kore']);
});

test('a day limit on narration stops with a refusal of its own, keeps what was narrated, and never changes the voice or the model', async () => {
  const { provider, server } = await sessionWith({ [SPEECH_MODEL]: ['ok', DAY] });
  const folder = newVideoFolder();
  fs.mkdirSync(path.join(folder, 'narracao'));
  fs.writeFileSync(path.join(folder, 'narracao', 'pendentes.json'), JSON.stringify({
    schemaVersion: 1,
    trechos: [
      { id: 1, arquivo: 'narracao/trecho-01.wav', texto: 'Primeiro trecho.' },
      { id: 2, arquivo: 'narracao/trecho-02.wav', texto: 'Segundo trecho.' },
    ],
  }));

  const result = await narrateIn(server, folder, { text: undefined, pendentes: true });

  const refusal = refusalOf(result);
  assert.equal(refusal.reason, 'daily-limit');
  assert.equal(refusal.details.limite, 'dia');
  assert.deepEqual(refusal.details.narrados.map(({ id }) => id), [1]);
  assert.deepEqual(refusal.details.restantes.map(({ id }) => id), [2]);
  assert.ok(fs.existsSync(path.join(folder, 'narracao', 'trecho-01.wav')));
  assert.deepEqual(provider.models(), [SPEECH_MODEL, SPEECH_MODEL]);
  assert.deepEqual(provider.heard.map(({ body }) => body.generation_config.speech_config[0].voice), ['Kore', 'Kore']);
  assertNoKey(result, server);
});

test('an unclassified 429 on narration waits and tries once, then stops', async () => {
  const { provider, server } = await sessionWith({ [SPEECH_MODEL]: [UNCLASSIFIED] });

  const result = await narrateIn(server, newVideoFolder());

  assert.equal(refusalOf(result).reason, 'limited');
  assert.deepEqual(provider.models(), [SPEECH_MODEL, SPEECH_MODEL]);
});

test('no balance on narration stops at once', async () => {
  const { provider, server } = await sessionWith({ [SPEECH_MODEL]: [NO_BALANCE] });

  const result = await narrateIn(server, newVideoFolder());

  assert.equal(refusalOf(result).reason, 'no-balance');
  assert.deepEqual(provider.models(), [SPEECH_MODEL]);
});

test('the Artista generativo, the edicao skill and the novo-video skill say what to do and tell her for each limit', () => {
  const artista = pluginText('agents', 'artista-generativo.md');
  const edicao = pluginText('skills', 'edicao', 'SKILL.md');
  const novoVideo = pluginText('skills', 'novo-video', 'SKILL.md');

  for (const word of ['modelChange', '`daily-limit`', '`no-balance`', '`limited`', 'gemini-nano-banana-2.1', 'anular-custo']) assert.ok(artista.includes(word), `the Artista misses ${word}`);
  assert.match(edicao, /"arquivo": "<render>"/, 'the second opinion clears with its render, so a refusal can be voided');
  assert.ok(edicao.includes('anular-custo'), 'edicao voids a refused second opinion');
  for (const word of ['modelChange', '`daily-limit`', '`unclassified-limit`', '`no-balance`', 'Guardião da marca']) assert.ok(edicao.includes(word), `edicao misses ${word}`);
  for (const word of ['`daily-limit`', '`no-balance`', 'never changes the voice or the model']) assert.ok(novoVideo.includes(word), `novo-video misses ${word}`);
});

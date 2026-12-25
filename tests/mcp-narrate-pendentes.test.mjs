import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import { callTool, openSession, startProvider } from './support/mcp-session.mjs';
import { environmentOf } from './support/service-access.mjs';
import { KOKORO_SAMPLE_RATE, KOKORO_VOICE, installKokoroVoice } from './support/kokoro-voice.mjs';
import {
  SAMPLE_RATE, VOICE_PROVIDERS, providerVoicing, readWavFile, toneClip,
} from './support/fake-voices.mjs';
import {
  PROJETO, VIDEO, hasShell, heardByStretch, narracaoFile, narrarTudo, pastaDoVideo, speechStandIn, toneSamples, videoNarrando,
} from './support/narracao.mjs';

after(cleanup);

const GOOGLE = VOICE_PROVIDERS.find((spec) => spec.id === 'google-tts');
const GEMINI = VOICE_PROVIDERS.find((spec) => spec.id === 'gemini');
const KEY = 'sk-pendentes-NEVER-LEAK-0123456789';
const STRETCH_TEXTS = [
  'A manhã de 24 de outubro de 79 começou como qualquer outra. O silêncio caiu sobre a baía.',
  'Plínio, o Jovem, viu a nuvem subir sobre o Vesúvio.',
  'Ninguém soube o que vinha depois.',
];

const voiceOf = (spec) => ({ provedor: spec.id, voz: spec.voice, estilo: '' });
const stageOf = (dir) => run('narracao', dir, PROJETO, VIDEO).out;
const narracaoFolder = (dir) => path.join(pastaDoVideo(dir), 'narracao');
const answerOf = (result) => JSON.parse(result.content[0].text);
const filesIn = (dir) => fs.readdirSync(narracaoFolder(dir), { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name !== 'pronuncia.json').map(({ name }) => name).sort();

async function openBatch(spec, provider) {
  const { server } = await openSession(environmentOf(spec, KEY, provider.url));
  return (dir, extra = {}) => callTool(server, 'narrate', {
    provider: spec.id, voice: spec.voice, folder: narracaoFolder(dir), pendentes: true, ...extra,
  });
}

async function providerFailingAfter(spec, succeeded, status = 429) {
  const requests = [];
  const heardTexts = [];
  const provider = await startProvider((request, response, recorded) => {
    requests.push(recorded);
    heardTexts.push(spec.heard(recorded).text);
    if (requests.length > succeeded) {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: { message: `quota used up, key ${request.headers[spec.keyHeader]}` } }));
      return;
    }
    spec.answer(response, toneClip(), spec.heard(recorded));
  });
  return { ...provider, heardTexts };
}

test('one call narrates every pending stretch in order, each into its own file, and answers with each one', async () => {
  const dir = videoNarrando({ voz: voiceOf(GOOGLE) });
  assert.equal(stageOf(dir).pendentes, 3);
  const provider = await providerVoicing(GOOGLE, KEY);
  const batch = await openBatch(GOOGLE, provider);

  const result = await batch(dir);

  assert.notEqual(result.isError, true);
  assert.deepEqual(provider.heardTexts, STRETCH_TEXTS);
  const answer = answerOf(result);
  assert.equal(answer.ok, true);
  assert.deepEqual(answer.narrados.map(({ id, arquivo, path: file }) => [id, arquivo, file]), [1, 2, 3].map((id) => [
    id, `narracao/trecho-00${id}.wav`, narracaoFile(dir, `trecho-00${id}.wav`),
  ]));
  for (const narrated of answer.narrados) {
    assert.equal(narrated.durationSeconds, 1);
    assert.equal(narrated.sampleRate, SAMPLE_RATE);
    assert.equal(narrated.chunks, 1);
    assert.equal(narrated.cost.currency, 'USD');
    assert.equal(readWavFile(fs.readFileSync(narrated.path)).samples.length, SAMPLE_RATE);
  }
  assert.equal(answer.cost.usd, Number(answer.narrados.reduce((sum, narrated) => sum + narrated.cost.usd, 0).toFixed(6)));
  assert.equal(stageOf(dir).pendentes, 0);
  assert.deepEqual(stageOf(dir).trechos.map(({ narrado }) => narrado), [true, true, true]);
});

test('the text of a stretch never comes from the call: a batch call that carries text or a file name is refused, calling no provider', async () => {
  const dir = videoNarrando({ voz: voiceOf(GOOGLE) });
  stageOf(dir);
  const provider = await providerVoicing(GOOGLE, KEY);
  const batch = await openBatch(GOOGLE, provider);

  const withText = await batch(dir, { text: 'Outra versão.' });
  const withFileName = await batch(dir, { fileName: 'trecho-002.wav' });

  for (const refused of [withText, withFileName]) {
    assert.equal(refused.isError, true);
    assert.equal(refused.structuredContent.reason, 'invalid');
  }
  assert.deepEqual(provider.requests, []);
  assert.deepEqual(filesIn(dir), ['pendentes.json']);
});

test('a batch call before narracao wrote the list refuses with no-plan, calling no provider', async () => {
  const dir = videoNarrando({ voz: voiceOf(GOOGLE) });
  fs.mkdirSync(narracaoFolder(dir), { recursive: true });
  const provider = await providerVoicing(GOOGLE, KEY);
  const batch = await openBatch(GOOGLE, provider);

  const refused = await batch(dir);

  assert.equal(refused.isError, true);
  assert.equal(refused.structuredContent.reason, 'no-plan');
  assert.match(refused.structuredContent.message, /narracao/);
  assert.deepEqual(provider.requests, []);
});

test('a failure midway stops the batch: the stretches already narrated stay, the answer says what was spent and what is left, and narracao reports the rest pending', async () => {
  const dir = videoNarrando({ voz: voiceOf(GOOGLE) });
  stageOf(dir);
  const provider = await providerFailingAfter(GOOGLE, 1);
  const batch = await openBatch(GOOGLE, provider);

  const failed = await batch(dir);

  assert.equal(failed.isError, true);
  assert.equal(failed.structuredContent.reason, 'limited');
  assert.deepEqual(failed.structuredContent.narrados.map(({ id }) => id), [1]);
  assert.equal(failed.structuredContent.narrados[0].cost.usd, 0.00267);
  assert.deepEqual(failed.structuredContent.restantes, [{ id: 2, arquivo: 'narracao/trecho-002.wav' }, { id: 3, arquivo: 'narracao/trecho-003.wav' }]);
  assert.match(failed.content[0].text, /Narrated: 1 \(0\.00267 USD\)\. Still to narrate: 2, 3\. Call narrate with pendentes again/);
  assert.deepEqual(provider.heardTexts, STRETCH_TEXTS.slice(0, 2));
  assert.deepEqual(filesIn(dir), ['pendentes.json', 'trecho-001.wav']);
  const stage = stageOf(dir);
  assert.equal(stage.pendentes, 2);
  assert.deepEqual(stage.trechos.map(({ narrado }) => narrado), [true, false, false]);
});

test('after a failure the same call goes on from the stretch that failed, and no stretch is narrated twice', async () => {
  const dir = videoNarrando({ voz: voiceOf(GOOGLE) });
  stageOf(dir);
  const failing = await providerFailingAfter(GOOGLE, 1);
  assert.equal((await (await openBatch(GOOGLE, failing))(dir)).isError, true);
  const firstTake = fs.readFileSync(narracaoFile(dir, 'trecho-001.wav'));
  const provider = await providerVoicing(GOOGLE, KEY, { clip: toneSamples(2, 700, SAMPLE_RATE) });

  const resumed = await (await openBatch(GOOGLE, provider))(dir);

  assert.notEqual(resumed.isError, true);
  assert.deepEqual(provider.heardTexts, STRETCH_TEXTS.slice(1));
  assert.deepEqual(answerOf(resumed).narrados.map(({ id }) => id), [2, 3]);
  assert.deepEqual(fs.readFileSync(narracaoFile(dir, 'trecho-001.wav')), firstTake);
  assert.equal(stageOf(dir).pendentes, 0);
});

test('a batch with nothing pending narrates nothing and calls no provider', async () => {
  const dir = videoNarrando({ voz: voiceOf(GOOGLE) });
  narrarTudo(dir);
  assert.equal(stageOf(dir).pendentes, 0);
  const provider = await providerVoicing(GOOGLE, KEY);
  const batch = await openBatch(GOOGLE, provider);

  const result = await batch(dir);

  assert.notEqual(result.isError, true);
  assert.deepEqual(answerOf(result).narrados, []);
  assert.deepEqual(provider.requests, []);
});

test('the style of the voice reaches every stretch of the batch', async () => {
  const dir = videoNarrando({ voz: { provedor: GEMINI.id, voz: GEMINI.voice, estilo: 'calmo' } });
  stageOf(dir);
  const provider = await providerVoicing(GEMINI, KEY);
  const batch = await openBatch(GEMINI, provider);

  await batch(dir, { style: 'calmo' });

  assert.deepEqual(provider.heardRequests.map(({ style }) => style), ['calmo', 'calmo', 'calmo']);
});

test('no key reaches an answer, a failure or a file the batch wrote', async () => {
  const dir = videoNarrando({ voz: voiceOf(GOOGLE) });
  stageOf(dir);
  const provider = await providerFailingAfter(GOOGLE, 2);
  const batch = await openBatch(GOOGLE, provider);

  const failed = await batch(dir);

  assert.equal(failed.isError, true);
  assert.equal(JSON.stringify(failed).includes(KEY), false);
  for (const name of filesIn(dir)) assert.equal(fs.readFileSync(narracaoFile(dir, name)).includes(KEY), false);
  const finished = await (await openBatch(GOOGLE, await providerVoicing(GOOGLE, KEY)))(dir);
  assert.equal(JSON.stringify(finished).includes(KEY), false);
  for (const name of filesIn(dir)) assert.equal(fs.readFileSync(narracaoFile(dir, name)).includes(KEY), false);
});

test('once the Narração is locked the batch call is refused with locked: no provider is called and no file changes', { skip: !hasShell && 'needs /bin/sh to stand in for the computer\'s Python' }, async () => {
  const speech = speechStandIn();
  after(speech.remove);
  const dir = videoNarrando({ voz: voiceOf(GOOGLE) });
  assert.equal(stageOf(dir).pendentes, 3);
  narrarTudo(dir);
  run('montar-narracao', dir, PROJETO, VIDEO);
  assert.equal(speech.align(dir, heardByStretch()).pronto, true);
  assert.equal(run('aprovar-narracao', dir, PROJETO, VIDEO).out.approved, true);
  assert.equal(JSON.parse(fs.readFileSync(narracaoFile(dir, 'pendentes.json'), 'utf8')).trechos.length, 3);
  const before = filesIn(dir).map((name) => [name, fs.readFileSync(narracaoFile(dir, name))]);
  const provider = await providerVoicing(GOOGLE, KEY);
  const batch = await openBatch(GOOGLE, provider);

  const refused = await batch(dir);
  const refusedFromVideoFolder = await batch(dir, { folder: pastaDoVideo(dir) });

  for (const result of [refused, refusedFromVideoFolder]) {
    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.reason, 'locked');
  }
  assert.deepEqual(provider.requests, []);
  assert.equal(stageOf(dir).travada.intacta, true);
  assert.deepEqual(filesIn(dir).map((name) => [name, fs.readFileSync(narracaoFile(dir, name))]), before);
});

test('a Narração she reopened is narrated again by the batch only for the stretches she named, and a take of another stretch is still refused', { skip: !hasShell && 'needs /bin/sh to stand in for the computer\'s Python' }, async () => {
  const speech = speechStandIn();
  after(speech.remove);
  const dir = videoNarrando({ voz: voiceOf(GOOGLE) });
  narrarTudo(dir);
  run('montar-narracao', dir, PROJETO, VIDEO);
  assert.equal(speech.align(dir, heardByStretch()).pronto, true);
  assert.equal(run('aprovar-narracao', dir, PROJETO, VIDEO).out.approved, true);
  const pedido = JSON.stringify({ trechos: [2], pedido: 'Regrave o trecho 2.' });
  assert.equal(run('reabrir-trechos', dir, PROJETO, VIDEO, pedido).out.reopened, true);
  const untouched = [1, 3].map((id) => fs.readFileSync(narracaoFile(dir, `trecho-00${id}.wav`)));
  stageOf(dir);
  const provider = await providerVoicing(GOOGLE, KEY, { clip: toneSamples(1.5, 700, SAMPLE_RATE) });
  const batch = await openBatch(GOOGLE, provider);

  const result = await batch(dir);

  assert.notEqual(result.isError, true);
  assert.deepEqual(provider.heardTexts, [STRETCH_TEXTS[1]]);
  assert.deepEqual(answerOf(result).narrados.map(({ id }) => id), [2]);
  assert.equal(readWavFile(fs.readFileSync(narracaoFile(dir, 'trecho-002.wav'))).samples.length, 1.5 * SAMPLE_RATE);
  assert.deepEqual([1, 3].map((id) => fs.readFileSync(narracaoFile(dir, `trecho-00${id}.wav`))), untouched);
  assert.equal(stageOf(dir).reaberta.trechos[0].narradoDeNovo, true);
});

test('a list of pending stretches written before the lock, naming a stretch she did not reopen, is refused with locked and a message that says to run narracao again', { skip: !hasShell && 'needs /bin/sh to stand in for the computer\'s Python' }, async () => {
  const speech = speechStandIn();
  after(speech.remove);
  const dir = videoNarrando({ voz: voiceOf(GOOGLE) });
  assert.equal(stageOf(dir).pendentes, 3);
  narrarTudo(dir);
  run('montar-narracao', dir, PROJETO, VIDEO);
  assert.equal(speech.align(dir, heardByStretch()).pronto, true);
  assert.equal(run('aprovar-narracao', dir, PROJETO, VIDEO).out.approved, true);
  assert.equal(run('reabrir-trechos', dir, PROJETO, VIDEO, JSON.stringify({ trechos: [2], pedido: 'Regrave o trecho 2.' })).out.reopened, true);
  const provider = await providerVoicing(GOOGLE, KEY);
  const batch = await openBatch(GOOGLE, provider);

  const refused = await batch(dir);

  assert.equal(refused.isError, true);
  assert.equal(refused.structuredContent.reason, 'locked');
  assert.match(refused.structuredContent.message, /names a stretch that is not reopened: run narracao again, then call narrate with pendentes/);
  assert.deepEqual(provider.requests, []);
});

test('the free voice loads its model once for the whole batch, asks for the espeak files once, and speaks every stretch in that one process', async () => {
  const installation = installKokoroVoice();
  const dir = videoNarrando({ voz: { provedor: 'kokoro', voz: KOKORO_VOICE, estilo: '' } });
  stageOf(dir);
  const { server } = await openSession(installation.environment);

  const result = await callTool(server, 'narrate', {
    provider: 'kokoro', voice: KOKORO_VOICE, folder: narracaoFolder(dir), pendentes: true,
  });

  assert.notEqual(result.isError, true);
  const answer = answerOf(result);
  assert.deepEqual(answer.narrados.map(({ id }) => id), [1, 2, 3]);
  assert.equal(answer.cost.usd, 0);
  for (const narrated of answer.narrados) {
    assert.equal(readWavFile(fs.readFileSync(narrated.path)).sampleRate, KOKORO_SAMPLE_RATE);
    assert.ok(Array.isArray(narrated.numbersLeftAsDigits));
  }
  assert.equal(installation.modelLoads().length, 1);
  assert.equal(installation.pathRuns().length, 1);
  assert.equal(installation.phonemizeRuns().length, 3);
  assert.equal(installation.spokenRuns().length, 3);
  assert.equal(installation.modelEnds().length, 1);
  assert.deepEqual(filesIn(dir), ['pendentes.json', 'trecho-001.wav', 'trecho-002.wav', 'trecho-003.wav']);
});

test('a stretch the free voice cannot speak stops the batch, the stretches before it stay and the model is loaded once', async () => {
  const installation = installKokoroVoice();
  const dir = videoNarrando({ voz: { provedor: 'kokoro', voz: KOKORO_VOICE, estilo: '' } });
  stageOf(dir);
  const { server } = await openSession({ ...installation.environment, STAND_IN_PYTHON_DIES_AFTER: '1' });

  const failed = await callTool(server, 'narrate', {
    provider: 'kokoro', voice: KOKORO_VOICE, folder: narracaoFolder(dir), pendentes: true,
  });

  assert.equal(failed.isError, true);
  assert.deepEqual(failed.structuredContent.narrados.map(({ id }) => id), [1]);
  assert.deepEqual(failed.structuredContent.restantes.map(({ id }) => id), [2, 3]);
  assert.equal(installation.modelLoads().length, 1);
  assert.deepEqual(filesIn(dir), ['pendentes.json', 'trecho-001.wav']);
  assert.equal(stageOf(dir).pendentes, 2);
});

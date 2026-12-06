import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import { callTool, openSession } from './support/mcp-session.mjs';
import { environmentOf } from './support/service-access.mjs';
import {
  CLIP_FRAMES, SAMPLE_RATE, VOICE_PROVIDERS, providerVoicing, readWavFile, toneClip,
} from './support/fake-voices.mjs';
import {
  LONG_TEXTS, PROJETO, VIDEO, hasShell, heardByStretch, narracaoFile, narrarTudo, pastaDoVideo, plannedStretches, speechStandIn, toneSamples, videoNarrando,
} from './support/narracao.mjs';

after(cleanup);

const GOOGLE = VOICE_PROVIDERS.find((spec) => spec.id === 'google-tts');
const KEY = 'sk-stretch-NEVER-LEAK-0123456789';
const NEW_TAKE_SECONDS = 2;

async function narrateStretches(dir, stretches, clip, spec = GOOGLE) {
  const provider = await providerVoicing(spec, KEY, { clip });
  const { server } = await openSession(environmentOf(spec, KEY, provider.url));
  const results = [];
  for (const { arquivo, texto } of stretches) {
    results.push(await callTool(server, 'narrate', {
      provider: spec.id,
      voice: spec.voice,
      text: texto,
      folder: path.join(pastaDoVideo(dir), path.dirname(arquivo)),
      fileName: path.basename(arquivo),
    }));
  }
  return { provider, results };
}

const stageOf = (dir) => run('narracao', dir, PROJETO, VIDEO).out;
const assemble = (dir) => run('montar-narracao', dir, PROJETO, VIDEO).out;

test('re-narrating one stretch calls the provider for that stretch alone and replaces only its audio in the narration', async () => {
  const dir = videoNarrando({ voz: { provedor: GOOGLE.id, voz: GOOGLE.voice, estilo: '' } });
  const stage = stageOf(dir);
  assert.deepEqual(stage.voz, { provedor: GOOGLE.id, voz: GOOGLE.voice, estilo: '' });
  const first = await narrateStretches(dir, stage.trechos, toneClip());
  assert.equal(first.provider.heardTexts.length, 3);
  assert.deepEqual(assemble(dir).trechos, [{ id: 1, inicio: 0, fim: 1 }, { id: 2, inicio: 1.9, fim: 2.9 }, { id: 3, inicio: 4.2, fim: 5.2 }]);
  const filesBefore = [1, 2, 3].map((id) => fs.readFileSync(narracaoFile(dir, `trecho-00${id}.wav`)));
  const narrationBefore = readWavFile(fs.readFileSync(narracaoFile(dir, 'narracao.wav'))).samples;

  const newTake = toneSamples(NEW_TAKE_SECONDS, 700, SAMPLE_RATE);
  const again = await narrateStretches(dir, [stage.trechos[1]], newTake);

  assert.deepEqual(again.provider.heardTexts, ['Plínio, o Jovem, viu a nuvem subir sobre o Vesúvio.']);
  assert.notEqual(again.results[0].isError, true);
  assert.equal(JSON.parse(again.results[0].content[0].text).durationSeconds, NEW_TAKE_SECONDS);
  assert.deepEqual(fs.readFileSync(narracaoFile(dir, 'trecho-001.wav')), filesBefore[0]);
  assert.deepEqual(fs.readFileSync(narracaoFile(dir, 'trecho-003.wav')), filesBefore[2]);
  assert.notDeepEqual(fs.readFileSync(narracaoFile(dir, 'trecho-002.wav')), filesBefore[1]);
  assert.equal(stageOf(dir).montada, false);

  assert.deepEqual(assemble(dir).trechos, [{ id: 1, inicio: 0, fim: 1 }, { id: 2, inicio: 1.9, fim: 3.9 }, { id: 3, inicio: 5.2, fim: 6.2 }]);
  const narrationAfter = readWavFile(fs.readFileSync(narracaoFile(dir, 'narracao.wav'))).samples;
  const frames = (seconds) => Math.round(seconds * SAMPLE_RATE);
  // A tone's zero-crossing edge samples count as silence, so the pause top-up may differ by a frame or two.
  assert.ok(Math.abs(narrationAfter.length - frames(6.2)) <= 2);
  assert.deepEqual(narrationAfter.slice(0, CLIP_FRAMES), narrationBefore.slice(0, CLIP_FRAMES));
  assert.deepEqual(narrationAfter.slice(-CLIP_FRAMES), narrationBefore.slice(-CLIP_FRAMES));
  assert.equal(stageOf(dir).montada, true);
});

for (const spec of VOICE_PROVIDERS) {
  for (const [name, text] of LONG_TEXTS) {
    test(`${spec.id}: ${name} is planned as several stretches, each narrated in one provider request`, async () => {
      const { dir, trechos } = plannedStretches(text);

      const { provider, results } = await narrateStretches(dir, trechos, toneClip(), spec);

      assert.ok(trechos.length > 1);
      assert.deepEqual(provider.heardTexts, trechos.map(({ texto }) => texto));
      for (const result of results) assert.equal(JSON.parse(result.content[0].text).chunks, 1);
    });
  }
}

test('no key reaches a result or a file the stretches wrote', async () => {
  const dir = videoNarrando({ voz: { provedor: GOOGLE.id, voz: GOOGLE.voice, estilo: '' } });
  const { results } = await narrateStretches(dir, stageOf(dir).trechos, toneClip());

  for (const result of results) assert.equal(JSON.stringify(result).includes(KEY), false);
  const folder = path.join(pastaDoVideo(dir), 'narracao');
  for (const name of fs.readdirSync(folder)) assert.equal(fs.readFileSync(path.join(folder, name)).includes(KEY), false);
});

test('once the Narração is locked the server refuses to narrate into its folder, calls no provider and changes no file', { skip: !hasShell && 'needs /bin/sh to stand in for the computer\'s Python' }, async () => {
  const speech = speechStandIn();
  after(speech.remove);
  const dir = videoNarrando({ voz: { provedor: GOOGLE.id, voz: GOOGLE.voice, estilo: '' } });
  narrarTudo(dir);
  assemble(dir);
  assert.equal(speech.align(dir, heardByStretch()).pronto, true);
  assert.equal(run('aprovar-narracao', dir, PROJETO, VIDEO).out.approved, true);
  const locked = fs.readFileSync(narracaoFile(dir, 'narracao.wav'));
  const stretch = fs.readFileSync(narracaoFile(dir, 'trecho-002.wav'));

  const provider = await providerVoicing(GOOGLE, KEY, { clip: toneSamples(NEW_TAKE_SECONDS, 700, SAMPLE_RATE) });
  const { server } = await openSession(environmentOf(GOOGLE, KEY, provider.url));
  const folder = path.join(pastaDoVideo(dir), 'narracao');
  const again = await callTool(server, 'narrate', {
    provider: GOOGLE.id, voice: GOOGLE.voice, text: 'Outra versão.', folder, fileName: 'trecho-002.wav',
  });
  const overwrite = await callTool(server, 'narrate', {
    provider: GOOGLE.id, voice: GOOGLE.voice, text: 'Outra versão.', folder,
  });
  const fromVideoFolder = await callTool(server, 'narrate', {
    provider: GOOGLE.id, voice: GOOGLE.voice, text: 'Outra versão.', folder: pastaDoVideo(dir), fileName: 'trecho-002.wav',
  });

  for (const refused of [again, overwrite, fromVideoFolder]) {
    assert.equal(refused.isError, true);
    assert.equal(refused.structuredContent.reason, 'locked');
  }
  assert.deepEqual(provider.requests, []);
  assert.deepEqual(fs.readFileSync(narracaoFile(dir, 'narracao.wav')), locked);
  assert.deepEqual(fs.readFileSync(narracaoFile(dir, 'trecho-002.wav')), stretch);
  assert.equal(stageOf(dir).travada.intacta, true);
});

test('a Narração she reopened takes a new take only of the stretches she named, and every other stretch is still refused', { skip: !hasShell && 'needs /bin/sh to stand in for the computer\'s Python' }, async () => {
  const speech = speechStandIn();
  after(speech.remove);
  const dir = videoNarrando({ voz: { provedor: GOOGLE.id, voz: GOOGLE.voice, estilo: '' } });
  narrarTudo(dir);
  assemble(dir);
  assert.equal(speech.align(dir, heardByStretch()).pronto, true);
  assert.equal(run('aprovar-narracao', dir, PROJETO, VIDEO).out.approved, true);
  const pedido = JSON.stringify({ trechos: [2], pedido: 'Regrave o trecho 2.' });
  assert.equal(run('reabrir-trechos', dir, PROJETO, VIDEO, pedido).out.reopened, true);
  const third = fs.readFileSync(narracaoFile(dir, 'trecho-003.wav'));

  const provider = await providerVoicing(GOOGLE, KEY, { clip: toneSamples(1.5, 700, SAMPLE_RATE) });
  const { server } = await openSession(environmentOf(GOOGLE, KEY, provider.url));
  const folder = path.join(pastaDoVideo(dir), 'narracao');
  const reopened = await callTool(server, 'narrate', {
    provider: GOOGLE.id, voice: GOOGLE.voice, text: 'Plínio, o Jovem, viu a nuvem subir sobre o Vesúvio.', folder, fileName: 'trecho-002.wav',
  });
  const other = await callTool(server, 'narrate', {
    provider: GOOGLE.id, voice: GOOGLE.voice, text: 'Outra versão.', folder, fileName: 'trecho-003.wav',
  });

  assert.equal(reopened.isError, undefined);
  assert.equal(readWavFile(fs.readFileSync(narracaoFile(dir, 'trecho-002.wav'))).samples.length, 1.5 * SAMPLE_RATE);
  assert.equal(other.isError, true);
  assert.equal(other.structuredContent.reason, 'locked');
  assert.equal(provider.requests.length, 1);
  assert.deepEqual(fs.readFileSync(narracaoFile(dir, 'trecho-003.wav')), third);
  assert.equal(stageOf(dir).reaberta.trechos[0].narradoDeNovo, true);
});

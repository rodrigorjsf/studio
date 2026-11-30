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
  PROJETO, VIDEO, narracaoFile, pastaDoVideo, toneSamples, videoNarrando,
} from './support/narracao.mjs';

after(cleanup);

const GOOGLE = VOICE_PROVIDERS.find((spec) => spec.id === 'google-tts');
const KEY = 'sk-stretch-NEVER-LEAK-0123456789';
const NEW_TAKE_SECONDS = 2;

async function narrateStretches(dir, stretches, clip) {
  const provider = await providerVoicing(GOOGLE, KEY, { clip });
  const { server } = await openSession(environmentOf(GOOGLE, KEY, provider.url));
  const results = [];
  for (const { arquivo, texto } of stretches) {
    results.push(await callTool(server, 'narrate', {
      provider: GOOGLE.id,
      voice: GOOGLE.voice,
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
  assert.deepEqual(assemble(dir).trechos, [{ id: 1, inicio: 0, fim: 1 }, { id: 2, inicio: 1, fim: 2 }, { id: 3, inicio: 2, fim: 3 }]);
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

  assert.deepEqual(assemble(dir).trechos, [{ id: 1, inicio: 0, fim: 1 }, { id: 2, inicio: 1, fim: 3 }, { id: 3, inicio: 3, fim: 4 }]);
  const narrationAfter = readWavFile(fs.readFileSync(narracaoFile(dir, 'narracao.wav'))).samples;
  assert.equal(narrationAfter.length, 4 * SAMPLE_RATE);
  assert.deepEqual(narrationAfter.slice(0, CLIP_FRAMES), narrationBefore.slice(0, CLIP_FRAMES));
  assert.deepEqual(narrationAfter.slice(3 * SAMPLE_RATE), narrationBefore.slice(2 * SAMPLE_RATE));
  assert.equal(stageOf(dir).montada, true);
});

test('no key reaches a result or a file the stretches wrote', async () => {
  const dir = videoNarrando({ voz: { provedor: GOOGLE.id, voz: GOOGLE.voice, estilo: '' } });
  const { results } = await narrateStretches(dir, stageOf(dir).trechos, toneClip());

  for (const result of results) assert.equal(JSON.stringify(result).includes(KEY), false);
  const folder = path.join(pastaDoVideo(dir), 'narracao');
  for (const name of fs.readdirSync(folder)) assert.equal(fs.readFileSync(path.join(folder, name)).includes(KEY), false);
});

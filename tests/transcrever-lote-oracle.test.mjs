import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Fixtures, cacheFolderOf } from '../scripts/bench/fixtures.mjs';
import { discoverTools } from '../scripts/bench/tools.mjs';
import { BAKE_OFF_SCRIPT } from './support/bake-off-script.mjs';
import { verdictOf } from './support/speech-oracle.mjs';
import { keptSpikeTake } from './support/spike-takes.mjs';

export const resourceClasses = ['fala-gpu'];

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const transcrever = path.join(repoRoot, 'plugin', 'estudio', 'scripts', 'transcrever.py');
const dataFolder = process.env.ESTUDIO_DADOS ?? '';
const modelsFolder = process.env.ESTUDIO_MODELOS ?? '';
const SPIKE_VOICES = ['pt-BR-AntonioNeural', 'pt-BR-FranciscaNeural', 'pt-BR-ThalitaMultilingualNeural'];
const MASTER_SECONDS = 60;
const NARRADO_SECONDS = 20;
const SAMPLE_RATE = 16000;
const TRANSCRIPTION_TIMEOUT_MS = 10 * 60 * 1000;
const NARRATION_TIMEOUT_MS = 15 * 60 * 1000;
const LEAST_BATCH = 2;

const tools = dataFolder && modelsFolder ? discoverTools({ repoRoot, dataFolder }) : null;
const takes = dataFolder ? SPIKE_VOICES.map((voice) => ({ name: voice, file: keptSpikeTake(dataFolder, voice) })) : [];

function reasonToSkip() {
  if (!tools) return 'set ESTUDIO_DADOS and ESTUDIO_MODELOS to a prepared test environment (run through "node scripts/test-env.mjs run -- …")';
  if (!tools.python || !tools.ffmpeg) return 'the computer check found no Python with faster-whisper, or no ffmpeg';
  if (tools.speechGpu !== 'ok') return `needs an NVIDIA card whose libraries the python step installed (speechGpu "${tools.speechGpu}")`;
  if (!tools.freeVoice) return 'the free voice is not installed: run the installer\'s voz step into the test environment';
  const missing = takes.find(({ file }) => !file);
  return missing ? `no kept take by ${missing.name}: run tests/transcrever.test.mjs once with ESTUDIO_TESTE_REDE=1 to keep the spike's takes` : null;
}

let root;
before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio fala em lotes '));
});
after(() => root && fs.rmSync(root, { recursive: true, force: true }));

function hear(file, name, extra) {
  const out = path.join(root, `${name} ${extra.join('') || 'em lotes'}`);
  const run = spawnSync(tools.python, [transcrever, file, out, '--modelos', modelsFolder, ...extra], { encoding: 'utf8', timeout: TRANSCRIPTION_TIMEOUT_MS });
  assert.equal(run.status, 0, run.stderr);
  return { summary: JSON.parse(run.stdout), words: JSON.parse(fs.readFileSync(path.join(out, 'palavras.json'), 'utf8')) };
}

function readOneAfterTheOther(files) {
  const wavs = files.map((file, index) => {
    const wav = path.join(root, `parte ${index}.wav`);
    const made = spawnSync(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-ar', String(SAMPLE_RATE), '-ac', '1', wav], { encoding: 'utf8' });
    assert.equal(made.status, 0, made.stderr);
    return wav;
  });
  const list = path.join(root, 'partes.txt');
  fs.writeFileSync(list, wavs.map((wav) => `file '${wav}'`).join('\n'));
  const joined = path.join(root, 'quatro lidas em seguida.wav');
  const made = spawnSync(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', joined], { encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  return joined;
}

async function benchmarkNarration() {
  const fixtures = new Fixtures({
    repoRoot, dataFolder, tools, workFolder: root, cacheFolder: cacheFolderOf(), speech: 'voice', masterSeconds: MASTER_SECONDS, narradoSeconds: NARRADO_SECONDS, node: process.execPath, environment: {}, timeoutMs: NARRATION_TIMEOUT_MS,
  });
  return fixtures.voiceFile('master');
}

test('on the card the batched speech model hears the benchmark narration, the spike takes and a recording of ingest length as the sequential model does: no more word errors, at most 0.07, with word starts within 20 ms at the median and 60 ms at p95', { skip: reasonToSkip() ?? false, timeout: 30 * 60 * 1000 }, async (t) => {
  const narration = await benchmarkNarration();
  const singles = [{ name: 'the benchmark narration', file: narration }, ...takes];
  const ingestLength = { name: 'the four read one after another', file: readOneAfterTheOther([...takes.map(({ file }) => file), narration]) };
  const audios = [...singles, ingestLength];
  const ingestReads = singles.length;

  const judged = audios.map(({ name, file }) => {
    const sequential = hear(file, name, ['--sequencial']);
    const batched = hear(file, name, []);
    assert.equal('lote' in sequential.summary, false, `${name}: --sequencial decoded in batches`);
    assert.ok(batched.summary.lote >= LEAST_BATCH, `${name}: the card decoded in batches (summary ${JSON.stringify(batched.summary)})`);
    assert.equal(batched.summary.dispositivo, 'cuda');
    const script = name === ingestLength.name ? Array(ingestReads).fill(BAKE_OFF_SCRIPT).join(' ') : BAKE_OFF_SCRIPT;
    return {
      name, script, sequentialWords: sequential.words, batchedWords: batched.words,
    };
  });

  const verdict = verdictOf(judged);
  t.diagnostic(JSON.stringify(verdict));
  assert.deepEqual(verdict.failures, []);
});

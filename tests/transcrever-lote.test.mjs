import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { preparedSpeechModel, speechEngineStandIn } from './support/speech-engine.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const transcrever = path.join(repoRoot, 'plugin', 'estudio', 'scripts', 'transcrever.py');
const anyPython = spawnSync('/bin/sh', ['-c', 'command -v python3'], { encoding: 'utf8' }).stdout.trim();
const needsPython = anyPython ? {} : { skip: 'no Python 3 on this computer' };

let root;
before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio transcrição em lotes '));
});
after(() => root && fs.rmSync(root, { recursive: true, force: true }));

function hear(name, {
  card = true, freeVramMb = 'none', processors = 12, batchedFailure = false, samplingFallback = false, extra = [], env = {},
} = {}) {
  const engine = speechEngineStandIn(root, `motor ${name}`, {
    card, processors, freeVramMb, batchedFailure, samplingFallback,
  });
  const { models, clip, out } = preparedSpeechModel(root, `modelo ${name}`);
  const run = spawnSync(anyPython, [transcrever, clip, out, '--modelos', models, ...extra], { encoding: 'utf8', env: { ...engine.env, ...env } });
  assert.equal(run.status, 0, run.stderr);
  return { engine, out, summary: JSON.parse(run.stdout.trim().split('\n')[0]), run };
}

test('on a card with plenty of free memory the speech model decodes in batches of 16 windows and the summary says so', needsPython, () => {
  const { engine, summary } = hear('com muita memória', { freeVramMb: 11000 });
  assert.equal(summary.dispositivo, 'cuda');
  assert.equal(summary.lote, 16);
  assert.deepEqual(engine.decodes().map(({ mode, batch_size: batch }) => [mode, batch]), [['batched', 16]]);
  assert.deepEqual(engine.constructions().map(({ device }) => device), ['cuda']);
});

for (const [freeVramMb, batch] of [[3400, 3], [5000, 13], [7000, 16]]) {
  test(`on a card with ${freeVramMb} MB free the batch is ${batch} windows`, needsPython, () => {
    const { engine, summary } = hear(`com ${freeVramMb} MB livres`, { freeVramMb });
    assert.equal(summary.lote, batch);
    assert.equal(engine.decodes()[0].batch_size, batch);
  });
}

test('a window the speech model hears by sampling is heard the same way every time, so the same audio always gives the same words', needsPython, () => {
  const heardWords = (name) => fs.readFileSync(path.join(hear(name, { card: false, samplingFallback: true }).out, 'palavras.json'), 'utf8');

  assert.equal(heardWords('que amostra 1'), heardWords('que amostra 2'));
});

test('on a card with too little free memory to batch, the speech model decodes one window at a time on the card', needsPython, () => {
  const { engine, summary } = hear('com pouca memória', { freeVramMb: 3000 });
  assert.equal(summary.dispositivo, 'cuda');
  assert.equal('lote' in summary, false);
  assert.deepEqual(engine.decodes(), [{ mode: 'sequential' }]);
});

test('on a card whose free memory is not known the speech model decodes one window at a time', needsPython, () => {
  const { engine, summary } = hear('sem saber a memória', { freeVramMb: 'none' });
  assert.equal(summary.dispositivo, 'cuda');
  assert.equal('lote' in summary, false);
  assert.deepEqual(engine.decodes(), [{ mode: 'sequential' }]);
});

test('--sequencial decodes one window at a time on a card with plenty of free memory', needsPython, () => {
  const { engine, summary } = hear('pedido sequencial', { freeVramMb: 11000, extra: ['--sequencial'] });
  assert.equal(summary.dispositivo, 'cuda');
  assert.equal('lote' in summary, false);
  assert.deepEqual(engine.decodes(), [{ mode: 'sequential' }]);
});

test('with the card hidden from CUDA the free memory is not read and the speech model stays on the processor, one window at a time', needsPython, () => {
  const { engine, summary } = hear('placa escondida', { card: false, freeVramMb: 11000, env: { CUDA_VISIBLE_DEVICES: '-1' } });
  assert.equal(summary.dispositivo, 'cpu');
  assert.equal('lote' in summary, false);
  assert.deepEqual(engine.decodes(), [{ mode: 'sequential' }]);
});

test('on the processor the speech model is never batched, whatever the card would have had', needsPython, () => {
  const { engine, summary } = hear('só processador', { card: false, freeVramMb: 11000 });
  assert.equal(summary.dispositivo, 'cpu');
  assert.equal('lote' in summary, false);
  assert.deepEqual(engine.decodes(), [{ mode: 'sequential' }]);
});

function hearWithNvidiaSmi(name, script) {
  const bin = path.join(root, `programas ${name}`);
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'nvidia-smi'), script(path.join(bin, 'perguntas.txt')), { mode: 0o755 });
  const engine = speechEngineStandIn(root, `motor ${name}`, { card: true, processors: 12 });
  const { models, clip, out } = preparedSpeechModel(root, `modelo ${name}`);
  const { ESTUDIO_FREE_VRAM_MB: _stated, ...environment } = engine.env;
  const run = spawnSync(anyPython, [transcrever, clip, out, '--modelos', models], { encoding: 'utf8', env: { ...environment, PATH: `${bin}:${process.env.PATH}` } });
  assert.equal(run.status, 0, run.stderr);
  return { engine, summary: JSON.parse(run.stdout), asked: path.join(bin, 'perguntas.txt') };
}

test('the free memory is read from nvidia-smi when nothing states it', needsPython, () => {
  const { summary, asked } = hearWithNvidiaSmi('nvidia-smi', (log) => `#!/bin/sh\necho "$@" >> "${log}"\necho 5000\n`);
  assert.equal(summary.lote, 13);
  assert.match(fs.readFileSync(asked, 'utf8'), /memory\.free/);
});

test('a card whose memory nvidia-smi cannot tell is decoded one window at a time', needsPython, () => {
  const { engine, summary } = hearWithNvidiaSmi('nvidia-smi quebrado', () => '#!/bin/sh\necho "NVIDIA-SMI has failed" >&2\nexit 9\n');
  assert.equal('lote' in summary, false);
  assert.deepEqual(engine.decodes(), [{ mode: 'sequential' }]);
});

test('a batched decode that fails is decoded again one window at a time on the same card, with the model loaded once', needsPython, () => {
  const { engine, summary } = hear('lote que falha', { freeVramMb: 11000, batchedFailure: true });
  assert.equal(summary.dispositivo, 'cuda');
  assert.equal('lote' in summary, false);
  assert.deepEqual(engine.decodes().map(({ mode }) => mode), ['batched', 'sequential']);
  assert.deepEqual(engine.constructions().map(({ device }) => device), ['cuda']);
});

test('a batched decode is written as palavras.json and as one transcript line for each sentence, not for each window', needsPython, () => {
  const { out, summary } = hear('frases do lote', { freeVramMb: 11000 });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out, 'palavras.json'), 'utf8')), [
    { w: 'Olá', s: 0.1, e: 0.5 }, { w: 'mundo.', s: 0.6, e: 1 }, { w: 'Tudo', s: 2, e: 2.4 }, { w: 'bem?', s: 2.5, e: 3 },
  ]);
  assert.equal(summary.frases, 2);
  assert.equal(summary.palavras, 4);
  assert.equal(fs.readFileSync(path.join(out, 'transcript.md'), 'utf8'), '<!-- large-v3-turbo | cuda | 2.000s -->\n[00:00.100] Olá mundo.\n[00:02.000] Tudo bem?\n');
});

test('several files given with --outro-video are heard in batches by one load of the speech model', needsPython, () => {
  const second = path.join(root, 'segunda fala.mp4');
  fs.writeFileSync(second, 'x');
  const outSecond = path.join(root, 'saída da segunda fala');
  const { engine, out, run } = hear('vários arquivos em lote', { freeVramMb: 11000, extra: ['--outro-video', second, outSecond] });
  assert.equal(engine.constructions().length, 1);
  assert.deepEqual(engine.decodes().map(({ mode }) => mode), ['batched', 'batched']);
  assert.deepEqual(run.stdout.trim().split('\n').map((line) => JSON.parse(line).saida), [out, outSecond]);
  assert.equal(fs.existsSync(path.join(outSecond, 'palavras.json')), true);
});

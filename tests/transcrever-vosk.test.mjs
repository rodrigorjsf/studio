import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const resourceClasses = ['fala-cpu'];

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const listener = path.join(repoRoot, 'plugin', 'estudio', 'scripts', 'transcrever-vosk.py');
const MODEL = 'vosk-model-small-pt-0.3';
const SAMPLE_RATE = 16000;
const EXIT_USAGE = 2;
const EXIT_NOT_PREPARED = 3;

const anyPython = spawnSync('/bin/sh', ['-c', 'command -v python3'], { encoding: 'utf8' }).stdout.trim();
const needsPython = anyPython ? {} : { skip: 'no Python 3 on this computer' };
const holdsVosk = (python) => spawnSync(python, ['-c', 'import vosk'], { stdio: 'ignore' }).status === 0;
const withoutVosk = anyPython && !holdsVosk(anyPython) ? {} : { skip: 'the Python of this computer holds vosk' };
const voskPython = process.env.ESTUDIO_VOSK_PYTHON;
const needsRealModel = voskPython && process.env.ESTUDIO_MODELOS && fs.existsSync(path.join(process.env.ESTUDIO_MODELOS, MODEL))
  ? {}
  : { skip: 'set ESTUDIO_VOSK_PYTHON (a Python holding vosk) and ESTUDIO_MODELOS (a folder holding the Vosk model) to listen for real' };

let root;
let wavFile;

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio vosk '));
  wavFile = path.join(root, 'tom.wav');
  const samples = Buffer.alloc(SAMPLE_RATE * 2);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + samples.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(samples.length, 40);
  fs.writeFileSync(wavFile, Buffer.concat([header, samples]));
});
after(() => fs.rmSync(root, { recursive: true, force: true }));

const listen = (python, ...args) => spawnSync(python, [listener, wavFile, path.join(root, 'saida'), ...args], { encoding: 'utf8' });
const written = () => fs.existsSync(path.join(root, 'saida', 'palavras.json'));

test('the second listener refuses a language its Portuguese model cannot hear, before it loads anything', needsPython, () => {
  const run = listen(anyPython, '--modelos', path.join(root, 'modelos'), '--idioma', 'en');
  assert.equal(run.status, EXIT_USAGE, run.stderr);
  assert.match(run.stderr, /Portuguese|português/i);
  assert.equal(written(), false);
});

test('the second listener exits 3 and writes nothing when its model is not prepared', needsPython, () => {
  const run = listen(anyPython, '--modelos', path.join(root, 'modelos'));
  assert.equal(run.status, EXIT_NOT_PREPARED, run.stderr);
  assert.match(run.stderr, new RegExp(MODEL));
  assert.equal(written(), false);
});

test('the second listener exits 3 and writes nothing when the model is there but the vosk package is not', { ...needsPython, ...withoutVosk }, () => {
  fs.mkdirSync(path.join(root, 'modelos-feitos', MODEL), { recursive: true });
  fs.writeFileSync(path.join(root, 'modelos-feitos', MODEL, 'final.mdl'), 'model');
  const run = listen(anyPython, '--modelos', path.join(root, 'modelos-feitos'));
  assert.equal(run.status, EXIT_NOT_PREPARED, run.stderr);
  assert.match(run.stderr, /vosk/);
  assert.equal(written(), false);
});

test('the second listener writes the words it heard, and none for a silent track', needsRealModel, () => {
  const run = listen(voskPython, '--modelos', process.env.ESTUDIO_MODELOS);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'saida', 'palavras.json'), 'utf8')), []);
  assert.equal(JSON.parse(run.stdout).modelo, MODEL);
});

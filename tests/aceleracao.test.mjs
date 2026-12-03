import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { remotionAcceleration } from '../plugin/estudio/scripts/lib/codificador.mjs';
import { pluginRoot, repoRoot } from './support/narrado.mjs';

const cli = path.join(pluginRoot, 'scripts', 'estudio.mjs');
const tempRoots = [];
after(() => tempRoots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

// An Estúdio whose @remotion/renderer stands in for the real one: it resolves to a stand-in
// ffmpeg that records what it was asked and whether it received a PNG frame on its input, and
// then behaves as `behaviour` says: opens the NVIDIA device, fails to, hangs, or crashes.
function estudioWithRemotion({ behaviour = 'opens' } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio aceleração '));
  tempRoots.push(root);
  const bin = path.join(root, 'node_modules', '@remotion', 'compositor-stand-in');
  fs.mkdirSync(bin, { recursive: true });
  const log = path.join(root, 'chamadas.log');
  const ffmpeg = path.join(bin, 'ffmpeg');
  fs.writeFileSync(ffmpeg, `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
const input = args.includes('-') && args.indexOf('-i') === args.indexOf('-') - 1 ? fs.readFileSync(0) : Buffer.alloc(0);
const png = input.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args, png, libraries: process.env.LD_LIBRARY_PATH ?? '' }) + '\\n');
const behaviour = ${JSON.stringify(behaviour)};
if (behaviour === 'hangs') setInterval(() => {}, 1000);
else if (behaviour === 'crashes') process.kill(process.pid, 'SIGSEGV');
else if (behaviour === 'opens') process.exit(0);
else { process.stderr.write('[h264_nvenc @ 0x1] Cannot load libcuda.so.1\\nError while opening encoder\\n'); process.exit(1); }
`);
  fs.chmodSync(ffmpeg, 0o755);
  const renderer = path.join(root, 'node_modules', '@remotion', 'renderer');
  fs.mkdirSync(renderer, { recursive: true });
  fs.writeFileSync(path.join(renderer, 'package.json'), '{"name": "@remotion/renderer", "main": "index.js"}');
  fs.writeFileSync(path.join(renderer, 'index.js'), `const path = require('node:path');
exports.RenderInternals = {
  getExecutablePath: ({ type }) => path.join(${JSON.stringify(bin)}, type === 'compositor' ? 'remotion' : type),
  makeFileExecutableIfItIsNot: () => {},
};
`);
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []);
  return { root, bin, calls };
}

const standInFfmpeg = process.platform === 'win32' ? { skip: 'the stand-in ffmpeg is a script with a shebang' } : {};

function aceleracao(folder) {
  const r = spawnSync(process.execPath, [cli, 'aceleracao', folder], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test('an Estúdio whose Remotion ffmpeg opens an NVIDIA device renders with hardware acceleration through NVENC', standInFfmpeg, () => {
  const estudio = estudioWithRemotion({ behaviour: 'opens' });
  assert.deepEqual(aceleracao(estudio.root), {
    aceleracao: 'if-possible',
    flag: '--hardware-acceleration=if-possible',
    codificador: 'h264_nvenc',
  });
  const [probe, ...rest] = estudio.calls();
  assert.deepEqual(rest, [], 'one probe encode');
  assert.ok(probe.args.includes('h264_nvenc'));
  assert.equal(probe.png, true, 'the probe hands Remotion\'s ffmpeg one PNG frame, the only picture input it decodes');
  assert.ok(probe.libraries.split(':').includes(estudio.bin), 'ffmpeg runs with the libraries Remotion ships beside it');
});

test('an Estúdio whose Remotion ffmpeg finds no NVIDIA device renders without hardware acceleration and says what ffmpeg said', standInFfmpeg, () => {
  const estudio = estudioWithRemotion({ behaviour: 'fails' });
  assert.deepEqual(aceleracao(estudio.root), {
    aceleracao: 'disable',
    flag: '--hardware-acceleration=disable',
    codificador: 'libx264',
    motivo: 'nvenc-did-not-open',
    detalhe: '[h264_nvenc @ 0x1] Cannot load libcuda.so.1',
  });
});

test('an ffmpeg that crashes while opening NVENC is never read as success', standInFfmpeg, () => {
  const estudio = estudioWithRemotion({ behaviour: 'crashes' });
  const answer = remotionAcceleration(estudio.root, { platform: 'linux' });
  assert.equal(answer.aceleracao, 'disable', JSON.stringify(answer));
  assert.equal(answer.motivo, 'nvenc-did-not-open');
});

test('an ffmpeg stuck opening the card is killed at the timeout and the answer is no hardware acceleration', standInFfmpeg, () => {
  const estudio = estudioWithRemotion({ behaviour: 'hangs' });
  const started = Date.now();
  const answer = remotionAcceleration(estudio.root, { platform: 'linux', timeoutMs: 1000 });
  assert.equal(answer.aceleracao, 'disable', JSON.stringify(answer));
  assert.equal(answer.motivo, 'probe-timeout');
  assert.ok(Date.now() - started < 10_000, `the probe returned after ${Date.now() - started} ms`);
});

test('a folder without the Remotion dependencies answers no hardware acceleration and says why', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio sem remotion '));
  tempRoots.push(root);
  assert.deepEqual(remotionAcceleration(root, { platform: 'linux' }), {
    aceleracao: 'disable',
    flag: '--hardware-acceleration=disable',
    codificador: 'libx264',
    motivo: 'no-remotion',
  });
});

test('on a Mac, Remotion encodes through VideoToolbox, which every Mac has, so nothing is probed', () => {
  const estudio = estudioWithRemotion({ behaviour: 'fails' });
  assert.deepEqual(remotionAcceleration(estudio.root, { platform: 'darwin' }), {
    aceleracao: 'if-possible',
    flag: '--hardware-acceleration=if-possible',
    codificador: 'h264_videotoolbox',
  });
  assert.deepEqual(estudio.calls(), []);
});

const realRemotion = fs.existsSync(path.join(repoRoot, 'node_modules', '@remotion', 'renderer'));
const nvidiaHere = spawnSync('nvidia-smi', ['-L'], { encoding: 'utf8' }).status === 0;

test('the real Remotion ffmpeg decodes the probe frame and opens NVENC exactly when an NVIDIA card answers', realRemotion && process.platform !== 'darwin' ? {} : { skip: 'needs the Remotion dependencies (npm ci) on Linux or Windows' }, () => {
  const answer = remotionAcceleration(repoRoot);
  assert.equal(answer.codificador, nvidiaHere ? 'h264_nvenc' : 'libx264', JSON.stringify(answer));
});

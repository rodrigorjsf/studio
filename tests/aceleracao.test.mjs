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

// An Estúdio whose Remotion command line stands in for the real one: its `ffmpeg` subcommand
// records what it was asked and whether it received a PNG frame on its input, and opens an
// NVIDIA device only when `opens` says so.
function estudioWithRemotion({ opens }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio aceleração '));
  tempRoots.push(root);
  const cliDir = path.join(root, 'node_modules', '@remotion', 'cli');
  fs.mkdirSync(cliDir, { recursive: true });
  const log = path.join(root, 'chamadas.log');
  fs.writeFileSync(path.join(cliDir, 'remotion-cli.js'), `const fs = require('node:fs');
const args = process.argv.slice(2);
const input = args.includes('-') && args.indexOf('-i') === args.indexOf('-') - 1 ? fs.readFileSync(0) : Buffer.alloc(0);
const png = input.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args, png }) + '\\n');
if (args[0] !== 'ffmpeg') process.exit(9);
if (args.includes('h264_nvenc')) {
  if (${opens}) process.exit(0);
  process.stderr.write('Cannot load libcuda.so.1\\n');
  process.exit(1);
}
process.exit(0);
`);
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []);
  return { root, calls };
}

function aceleracao(folder) {
  const r = spawnSync(process.execPath, [cli, 'aceleracao', folder], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test('an Estúdio whose Remotion ffmpeg opens an NVIDIA device renders with hardware acceleration through NVENC', { skip: process.platform === 'darwin' }, () => {
  const estudio = estudioWithRemotion({ opens: true });
  assert.deepEqual(aceleracao(estudio.root), {
    aceleracao: 'if-possible',
    flag: '--hardware-acceleration=if-possible',
    codificador: 'h264_nvenc',
  });
  const [probe, ...rest] = estudio.calls();
  assert.deepEqual(rest, [], 'one probe encode');
  assert.equal(probe.args[0], 'ffmpeg');
  assert.ok(probe.args.includes('h264_nvenc'));
  assert.equal(probe.png, true, 'the probe hands Remotion\'s ffmpeg one PNG frame, the only picture input it decodes');
});

test('an Estúdio whose Remotion ffmpeg lists NVENC but finds no NVIDIA device renders without hardware acceleration', { skip: process.platform === 'darwin' }, () => {
  const estudio = estudioWithRemotion({ opens: false });
  assert.deepEqual(aceleracao(estudio.root), {
    aceleracao: 'disable',
    flag: '--hardware-acceleration=disable',
    codificador: 'libx264',
  });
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
  const estudio = estudioWithRemotion({ opens: false });
  assert.deepEqual(remotionAcceleration(estudio.root, { platform: 'darwin' }), {
    aceleracao: 'if-possible',
    flag: '--hardware-acceleration=if-possible',
    codificador: 'h264_videotoolbox',
  });
  assert.deepEqual(estudio.calls(), []);
});

const realRemotion = fs.existsSync(path.join(repoRoot, 'node_modules', '@remotion', 'cli', 'remotion-cli.js'));
const nvidiaHere = spawnSync('nvidia-smi', ['-L'], { encoding: 'utf8' }).status === 0;

test('the real Remotion ffmpeg decodes the probe frame and opens NVENC exactly when an NVIDIA card answers', realRemotion && process.platform !== 'darwin' ? {} : { skip: 'needs the Remotion dependencies (npm ci) on Linux or Windows' }, () => {
  const answer = remotionAcceleration(repoRoot);
  assert.equal(answer.codificador, nvidiaHere ? 'h264_nvenc' : 'libx264', JSON.stringify(answer));
});

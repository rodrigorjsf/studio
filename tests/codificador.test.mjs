import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { h264Encoder } from '../plugin/estudio/scripts/lib/codificador.mjs';
import { tools, needsFfmpeg, streamsOf } from './support/tools.mjs';

const tempRoots = [];
after(() => tempRoots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

function needsShebangScripts({ lists, opens }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio codificador '));
  tempRoots.push(root);
  const log = path.join(root, 'chamadas.log');
  const program = path.join(root, 'ffmpeg');
  fs.writeFileSync(program, `#!/bin/sh
echo "$*" >> "${log}"
case "$*" in
  *-encoders*) echo " V....D libx264              libx264 H.264"; ${lists ? 'echo " V....D h264_nvenc           NVIDIA NVENC H.264 encoder (codec h264)"' : ':'} ;;
  *h264_nvenc*) ${opens ? 'exit 0' : 'echo "Cannot load libcuda.so.1" >&2; exit 1'} ;;
esac
`);
  fs.chmodSync(program, 0o755);
  return { program, calls: () => fs.readFileSync(log, 'utf8').trim().split('\n') };
}

const X264 = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '18'];

test('an ffmpeg without NVENC encodes with libx264 at the quality the studio always used, and is never asked to open a graphics card', () => {
  const ffmpeg = needsShebangScripts({ lists: false, opens: false });
  assert.deepEqual(h264Encoder(ffmpeg.program), { codificador: 'libx264', args: X264 });
  assert.equal(ffmpeg.calls().some((call) => call.includes('h264_nvenc')), false);
});

test('an ffmpeg that lists NVENC but finds no NVIDIA device to open falls back to libx264', () => {
  const ffmpeg = needsShebangScripts({ lists: true, opens: false });
  assert.deepEqual(h264Encoder(ffmpeg.program), { codificador: 'libx264', args: X264 });
  assert.equal(ffmpeg.calls().filter((call) => call.includes('h264_nvenc')).length, 1);
});

test('an ffmpeg that opens an NVIDIA device encodes with NVENC at constant quality, and the probe runs once per ffmpeg', () => {
  const ffmpeg = needsShebangScripts({ lists: true, opens: true });
  const first = h264Encoder(ffmpeg.program);
  assert.equal(first.codificador, 'h264_nvenc');
  assert.deepEqual(first.args, ['-c:v', 'h264_nvenc', '-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', '-cq', '19', '-b:v', '0']);
  assert.deepEqual(h264Encoder(ffmpeg.program), first);
  assert.equal(ffmpeg.calls().length, 2, 'one encoder listing and one probe encode, then the cached answer');
});

const nvencHere = tools.ffmpeg && h264Encoder(tools.ffmpeg).codificador === 'h264_nvenc';

test('on a computer with an NVIDIA card the real ffmpeg encodes through NVENC into the same H.264 yuv420p file', nvencHere ? needsFfmpeg : { skip: 'the provisioned ffmpeg opens no NVIDIA device here' }, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio nvenc '));
  tempRoots.push(root);
  const file = path.join(root, 'saida.mp4');
  const r = spawnSync(tools.ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=1280x720:r=30:d=2',
    ...h264Encoder(tools.ffmpeg).args, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-f', 'mp4', file,
  ], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const [video] = streamsOf(file, 'codec_name,pix_fmt,nb_frames');
  assert.deepEqual(video, { codec_name: 'h264', pix_fmt: 'yuv420p', nb_frames: '60' });
});

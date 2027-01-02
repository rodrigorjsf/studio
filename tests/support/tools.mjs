import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pluginRoot, repoRoot } from './narrado.mjs';

const check = spawnSync('/bin/sh', [path.join(pluginRoot, 'scripts', 'verificar.sh'), '--json', process.env.ESTUDIO_DADOS ?? '', '.'], { encoding: 'utf8' });
export const { tools } = JSON.parse(check.stdout || '{"tools":{}}');

export const remotionCli = path.join(repoRoot, 'node_modules', '@remotion', 'cli', 'remotion-cli.js');
export const withFfmpeg = (agy) => ({ PATH: [agy.environment.PATH, path.dirname(tools.ffmpeg)].join(path.delimiter) });
export const needsFfmpeg = tools.ffmpeg && tools.ffprobe ? {} : { skip: 'no provisioned ffmpeg (set ESTUDIO_DADOS to an installed plugin data folder)' };
export const needsRender = fs.existsSync(remotionCli) ? needsFfmpeg : { skip: 'run `npm ci` first: the Remotion dependencies are missing' };

export const loggingFfmpegScript = (log) => `#!/bin/sh\nprintf '%s\\n' "$*" >> "${log}"\nexec "${tools.ffmpeg}" "$@"\n`;
export const failingFfmpegScript = (message) => `#!/bin/sh\n[ "$1" = "-version" ] && exit 0\necho "${message}" >&2\nexit 1\n`;

export function ffmpeg(...args) {
  const r = spawnSync(tools.ffmpeg, ['-v', 'error', '-y', ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}

export function streamsOf(file, entries = 'codec_type,codec_name,duration,width,height,sample_rate,channels,nb_frames,avg_frame_rate') {
  const r = spawnSync(tools.ffprobe, ['-v', 'error', '-show_entries', `stream=${entries}`, '-of', 'json', file], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout).streams;
}

export function loudnessOf(file, ...filters) {
  const graph = [...filters, 'ebur128=peak=true'].join(',');
  const r = spawnSync(tools.ffmpeg, ['-hide_banner', '-nostats', '-i', file, '-af', graph, '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  assert.equal(r.status, 0, r.stderr);
  const summary = r.stderr.slice(r.stderr.lastIndexOf('Summary:'));
  const read = (label) => Number(new RegExp(`${label}:\\s+(-?[\\d.]+) `).exec(summary)?.[1]);
  return { integrated: read('I'), truePeak: read('Peak') };
}

export function meanVolumeOf(file, from, to) {
  const r = spawnSync(tools.ffmpeg, ['-hide_banner', '-ss', String(from), '-t', String(to - from), '-i', file, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return Number(/mean_volume: (-?[\d.]+) dB/.exec(r.stderr)?.[1]);
}

export function pixelsNear(file, hex, { region = null, tolerance = 24 } = {}) {
  const crop = region ? `crop=${region.width}:${region.height}:${region.x}:${region.y},` : '';
  const r = spawnSync(tools.ffmpeg, ['-v', 'error', '-i', file, '-vf', `${crop}format=rgb24`, '-f', 'rawvideo', '-'], { encoding: 'buffer', maxBuffer: 256 * 1024 * 1024 });
  assert.equal(r.status, 0, String(r.stderr));
  const wanted = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
  let count = 0;
  for (let offset = 0; offset < r.stdout.length; offset += 3) {
    if (wanted.every((channel, index) => Math.abs(r.stdout[offset + index] - channel) <= tolerance)) count += 1;
  }
  return count;
}

export function pngSize(file) {
  const png = fs.readFileSync(file);
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

export function solidImage(file, hex, size = '1920x1080') {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  ffmpeg('-f', 'lavfi', '-i', `color=c=0x${hex.slice(1)}:s=${size}:d=1`, '-frames:v', '1', file);
}

export function texturedImage(file, size = '1920x1080') {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  ffmpeg('-f', 'lavfi', '-i', `testsrc2=s=${size}:r=1:d=1`, '-frames:v', '1', file);
}

// The mean color of each frame, [red, green, blue] from 0 to 255.
export function pictureColors(file) {
  const r = spawnSync(tools.ffmpeg, ['-v', 'error', '-i', file, '-an', '-vf', 'scale=1:1,format=rgb24', '-f', 'rawvideo', '-'], { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 });
  assert.equal(r.status, 0, String(r.stderr));
  return Array.from({ length: r.stdout.length / 3 }, (_, frame) => [...r.stdout.subarray(frame * 3, frame * 3 + 3)]);
}

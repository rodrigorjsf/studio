import { spawnSync } from 'node:child_process';

const NVENC = { codificador: 'h264_nvenc', args: ['-c:v', 'h264_nvenc', '-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', '-cq', '19', '-b:v', '0'] };
const X264 = { codificador: 'libx264', args: ['-c:v', 'libx264', '-preset', 'medium', '-crf', '18'] };
const PROBE_TIMEOUT_MS = 30_000;
const chosenByFfmpeg = new Map();

function listsNvenc(ffmpeg) {
  const listing = spawnSync(ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8' });
  return listing.status === 0 && /\bh264_nvenc\b/.test(listing.stdout);
}

function opensNvidiaDevice(ffmpeg) {
  const probe = spawnSync(ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=256x256:r=30:d=0.1',
    '-frames:v', '1', '-c:v', 'h264_nvenc', '-f', 'null', '-',
  ], { encoding: 'utf8', timeout: PROBE_TIMEOUT_MS });
  return probe.status === 0;
}

export function h264Encoder(ffmpeg) {
  if (!chosenByFfmpeg.has(ffmpeg)) {
    chosenByFfmpeg.set(ffmpeg, listsNvenc(ffmpeg) && opensNvidiaDevice(ffmpeg) ? NVENC : X264);
  }
  return chosenByFfmpeg.get(ffmpeg);
}

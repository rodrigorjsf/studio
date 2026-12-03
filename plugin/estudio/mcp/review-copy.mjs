import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { h264CappedArgs } from '../scripts/lib/codificador.mjs';
import { ffmpegProgram } from './programs.mjs';
import { Refusal } from './refusal.mjs';
import { withoutKeys } from './services.mjs';

export const REVIEW_COPY_MAX_SHORT_SIDE = 1080;

const VIDEO_CEILING = '2000k';
const VIDEO_BUFFER = '4000k';
const AUDIO_BITRATE = '128k';
const MAX_BITS_PER_SECOND = 2200000;
const PROBE_TIMEOUT_MS = 60000;
const ENCODE_BASE_MS = 300000;
const ENCODE_MS_PER_VIDEO_SECOND = 1500;
const ENCODE_MAX_MS = 7200000;
const FOLDER_PREFIX = 'estudio-review-copy-';
const COPY_NAME = 'review.mp4';
const SCALE_TO_SHORT_SIDE = `scale='if(gt(iw,ih),-2,min(iw,${REVIEW_COPY_MAX_SHORT_SIDE}))':'if(gt(iw,ih),min(ih,${REVIEW_COPY_MAX_SHORT_SIDE}),-2)'`;

function run(program, args, { environment, timeoutMs }) {
  return new Promise((resolve) => {
    const child = spawn(program, args, {
      env: withoutKeys(environment),
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: timeoutMs,
      killSignal: 'SIGKILL',
      windowsHide: true,
    });
    let stdout = '';
    child.stdout.on('data', (part) => { stdout += part; });
    child.once('error', () => resolve({ code: null, stdout }));
    child.once('close', (code) => resolve({ code, stdout }));
  });
}

async function pictureOf(ffprobe, file, environment) {
  const probe = await run(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', file], { environment, timeoutMs: PROBE_TIMEOUT_MS });
  if (probe.code !== 0) return null;
  try {
    const [stream] = JSON.parse(probe.stdout).streams ?? [];
    return Number.isInteger(stream?.width) && Number.isInteger(stream?.height) ? stream : null;
  } catch {
    return null;
  }
}

const exceedsLimits = ({ width, height }, renderFile, durationSeconds) => Math.min(width, height) > REVIEW_COPY_MAX_SHORT_SIDE
  || (fs.statSync(renderFile).size * 8) / durationSeconds > MAX_BITS_PER_SECOND;

const encodeArgs = (ffmpeg, renderFile, copyFile) => [
  '-hide_banner', '-loglevel', 'error', '-y', '-i', renderFile,
  '-map', '0:v:0', '-map', '0:a:0?', '-vf', SCALE_TO_SHORT_SIDE,
  ...h264CappedArgs(ffmpeg, { ceiling: VIDEO_CEILING, buffer: VIDEO_BUFFER }), '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', AUDIO_BITRATE, '-movflags', '+faststart', copyFile,
];

async function encodedCopy({ ffmpeg, renderFile, durationSeconds, environment }) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), FOLDER_PREFIX));
  const discard = () => fs.rmSync(folder, { recursive: true, force: true });
  const file = path.join(folder, COPY_NAME);
  const timeoutMs = Math.min(ENCODE_MAX_MS, ENCODE_BASE_MS + Math.ceil(durationSeconds) * ENCODE_MS_PER_VIDEO_SECOND);
  const encoded = await run(ffmpeg, encodeArgs(ffmpeg, renderFile, file), { environment, timeoutMs });
  if (encoded.code !== 0 || !fs.existsSync(file)) {
    discard();
    throw new Refusal('unexpected', 'The studio could not make the reduced copy of the video that Gemini watches, so it was not reviewed. Check that the render plays, then try again.');
  }
  return { file, discard };
}

export async function reviewCopyOf({ renderFile, durationSeconds, environment }) {
  const original = (upload) => ({ file: renderFile, discard() {}, upload });
  const ffmpeg = ffmpegProgram('ffmpeg', environment);
  const ffprobe = ffmpegProgram('ffprobe', environment);
  if (!ffmpeg || !ffprobe) return original('original-no-ffmpeg');
  const picture = await pictureOf(ffprobe, renderFile, environment);
  if (!picture) return original('original-unreadable');
  if (!exceedsLimits(picture, renderFile, durationSeconds)) return original('original-within-limits');
  const copy = await encodedCopy({
    ffmpeg, renderFile, durationSeconds, environment,
  });
  if (fs.statSync(copy.file).size >= fs.statSync(renderFile).size) {
    copy.discard();
    return original('original-lighter');
  }
  return { ...copy, upload: 'reduced-copy' };
}

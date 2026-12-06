import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { h264CappedArgs } from '../scripts/lib/codificador.mjs';
import { outputOf, scaledTimeLimitMs } from '../scripts/lib/programa.mjs';
import { ffmpegProgram } from './programs.mjs';
import { Refusal } from './refusal.mjs';
import { withoutKeys } from './services.mjs';

export const REVIEW_COPY_MAX_SHORT_SIDE = 1080;

const VIDEO_CEILING = '2000k';
const VIDEO_BUFFER = '4000k';
const AUDIO_BITRATE = '128k';
const MAX_BITS_PER_SECOND = 2200000;
const PROBE_TIMEOUT_MS = 60000;
const ENCODE_TIME_LIMIT = { baseMs: 300000, msPerSecond: 1500, maxMs: 7200000 };
const FOLDER_PREFIX = 'estudio-review-copy-';
const COPY_NAME = 'review.mp4';
const SCALE_TO_SHORT_SIDE = `scale='if(gt(iw,ih),-2,min(iw,${REVIEW_COPY_MAX_SHORT_SIDE}))':'if(gt(iw,ih),min(ih,${REVIEW_COPY_MAX_SHORT_SIDE}),-2)'`;

const run = (program, args, { environment, timeoutMs }) => outputOf(program, args, { env: withoutKeys(environment), timeoutMs });

async function pictureOf(ffprobe, file, environment) {
  const probe = await run(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', file], { environment, timeoutMs: PROBE_TIMEOUT_MS });
  if (probe.code !== 0) return null;
  try {
    const [stream] = JSON.parse(probe.stdout.toString('utf8')).streams ?? [];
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
  const timeoutMs = scaledTimeLimitMs(ENCODE_TIME_LIMIT, durationSeconds);
  const encoded = await run(ffmpeg, encodeArgs(ffmpeg, renderFile, file), { environment, timeoutMs });
  if (encoded.code !== 0 || !fs.existsSync(file)) {
    discard();
    throw new Refusal('unexpected', `The studio could not encode the reduced copy of the video that Gemini watches: ffmpeg failed or ran past its time limit of ${Math.ceil(timeoutMs / 60000)} minutes, so nothing was uploaded. Nothing was charged and the Pacote is as it was. Run the Preparação again to repair ffmpeg and ask again, or have a Claude Crítico judge the render instead.`);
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

// agy's read_file loads a video only up to 100 MB (a 1.7 GB, 27-minute render was refused
// and its "review" came back as a rejection). agy gets the render itself when it fits, or else
// a copy encoded to fit: the bitrate is spread over the render's length with a margin, the
// picture is scaled down to match it, and the copy is checked against the limit.
export const AGY_MAX_BYTES = 95_000_000;
const AGY_SIZE_MARGIN = 0.9;
const AGY_AUDIO_BITS_PER_SECOND = 64_000;
const AGY_MIN_VIDEO_BITS_PER_SECOND = 120_000;
const AGY_SHORT_SIDES = [[1_200_000, 720], [500_000, 480], [0, 360]];
const AGY_FOLDER_PREFIX = 'estudio-agy-copy-';

export const agyMaxBytes = (environment) => {
  const configured = Number(environment.ESTUDIO_AGY_MAX_BYTES);
  return configured > 0 ? configured : AGY_MAX_BYTES;
};

const agyEncodeArgs = (ffmpeg, renderFile, copyFile, { videoBitsPerSecond, shortSide }) => [
  '-hide_banner', '-loglevel', 'error', '-y', '-i', renderFile,
  '-map', '0:v:0', '-map', '0:a:0?',
  '-vf', `scale='if(gt(iw,ih),-2,min(iw,${shortSide}))':'if(gt(iw,ih),min(ih,${shortSide}),-2)'`,
  '-c:v', 'libx264', '-preset', 'veryfast', '-b:v', String(videoBitsPerSecond), '-maxrate', String(videoBitsPerSecond), '-bufsize', String(videoBitsPerSecond * 2),
  '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', String(AGY_AUDIO_BITS_PER_SECOND), '-movflags', '+faststart', copyFile,
];

export async function agyCopyOf({ renderFile, durationSeconds, environment }) {
  const maxBytes = agyMaxBytes(environment);
  const limitText = `${Math.round(maxBytes / 1_000_000)} MB`;
  if (fs.statSync(renderFile).size <= maxBytes) return { file: renderFile, discard() {}, upload: 'original-within-limits' };
  const tooLarge = (why) => ({ tooLarge: `The render is larger than the ${limitText} the Antigravity CLI (agy) can open, and ${why}.` });
  const ffmpeg = ffmpegProgram('ffmpeg', environment);
  if (!ffmpeg) return tooLarge('the studio has no ffmpeg to make a smaller copy');
  const videoBitsPerSecond = Math.floor((maxBytes * 8 * AGY_SIZE_MARGIN) / durationSeconds) - AGY_AUDIO_BITS_PER_SECOND;
  if (videoBitsPerSecond < AGY_MIN_VIDEO_BITS_PER_SECOND) return tooLarge('it is too long for a copy that small to stay watchable');
  const [, shortSide] = AGY_SHORT_SIDES.find(([from]) => videoBitsPerSecond >= from);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), AGY_FOLDER_PREFIX));
  const discard = () => fs.rmSync(folder, { recursive: true, force: true });
  const file = path.join(folder, COPY_NAME);
  const timeoutMs = scaledTimeLimitMs(ENCODE_TIME_LIMIT, durationSeconds);
  const encoded = await run(ffmpeg, agyEncodeArgs(ffmpeg, renderFile, file, { videoBitsPerSecond, shortSide }), { environment, timeoutMs });
  if (encoded.code !== 0 || !fs.existsSync(file)) {
    discard();
    return tooLarge('ffmpeg could not make the smaller copy');
  }
  if (fs.statSync(file).size > maxBytes) {
    discard();
    return tooLarge(`its smaller copy still came out above ${limitText}`);
  }
  return { file, discard, upload: 'agy-copy' };
}

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transcriptProblem } from './ingest.mjs';
import { kitOfVideo } from './kit.mjs';
import { measure } from './qc.mjs';
import { readJson } from './valores.mjs';
import { runTool, runToolAsync } from './programa.mjs';
import {
  HEAVY_CPU, STEP_RAM_MB, URGENT,
} from './scheduler.mjs';

const SCRIPTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TRANSCRIBER = path.join(SCRIPTS, 'transcrever.py');
const INDEPENDENT_TRANSCRIBER = path.join(SCRIPTS, 'transcrever-vosk.py');
const SAMPLER = path.join(SCRIPTS, 'frames', 'amostrar.py');

const EXIT_MODEL_NOT_PREPARED = 3;
const DEFAULT_LANGUAGE = 'pt';
const SCENE_THRESHOLD = 0.3;
const SAME_SHOT_SECONDS = 1.5;
const LONGEST_REFERENCE_SECONDS = 3 * 60 * 60;
const LONGEST_HEIGHT = 480;
const OVERVIEW_FRAMES = 30;
const FRAME_WIDTH = 384;
const BUFFER_BYTES = 256 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 30 * 60 * 1000;
const TRANSCRIPTION_TIMEOUT_MS = 90 * 60 * 1000;

export const VIDEO_STEM = 'video';
export const TRANSCRIPTION_FOLDER = 'transcricao';
export const FRAMES_FOLDER = 'quadros';
export const WORDS_FILE = 'palavras.json';
export const TRANSCRIPT_FILE = 'transcript.md';

const tail = (text, length = 600) => String(text ?? '').trim().slice(-length);
const lastLine = (text) => String(text ?? '').trim().split('\n').at(-1) ?? '';
const deviceOf = (stdout) => {
  try {
    const { dispositivo } = JSON.parse(lastLine(stdout));
    return typeof dispositivo === 'string' ? { dispositivo } : {};
  } catch {
    return {};
  }
};
const firstLine = (text) => String(text ?? '').split('\n').map((line) => line.trim()).find(Boolean) ?? '';

export function downloadedVideo(folder) {
  const stem = `${VIDEO_STEM}.`;
  return fs.readdirSync(folder).find((name) => name.startsWith(stem) && !name.endsWith('.part')) ?? null;
}

export function download({ ytdlp, ffmpeg, link, folder }) {
  const args = [
    '--no-playlist', '--no-warnings', '--no-simulate', '--no-cache-dir',
    '--ffmpeg-location', ffmpeg,
    '--js-runtimes', `node:${process.execPath}`,
    '--match-filters', `!is_live & duration<=?${LONGEST_REFERENCE_SECONDS}`,
    '-f', `bv*[height<=${LONGEST_HEIGHT}]+ba/b[height<=${LONGEST_HEIGHT}]/b`,
    '-o', path.join(folder, `${VIDEO_STEM}.%(ext)s`),
    '--print', '%(title)s',
    '--', link,
  ];
  const r = runTool(ytdlp, args, { encoding: 'utf8', timeout: DOWNLOAD_TIMEOUT_MS, maxBuffer: BUFFER_BYTES });
  if (r.error || r.status !== 0) return { message: tail(r.error?.message ?? r.stderr) };
  const name = downloadedVideo(folder);
  if (!name) return { message: 'nothing was downloaded: the video may be live or longer than 3 hours' };
  return { titulo: firstLine(r.stdout), file: path.join(folder, name) };
}

export const speechLanguageOf = (videoDir) => String(kitOfVideo(videoDir)?.canal?.idioma ?? DEFAULT_LANGUAGE).split('-')[0].toLowerCase();

export function heardWordsIn(folder) {
  const words = readJson(path.join(folder, WORDS_FILE));
  return { words, problem: transcriptProblem(words) };
}

const TRANSCRIPTION_OPTIONS = { encoding: 'utf8', timeout: TRANSCRIPTION_TIMEOUT_MS, maxBuffer: BUFFER_BYTES };

function transcriberArguments(transcriber, { files, modelos, idioma }) {
  const [first, ...others] = files;
  return [
    transcriber, first.video, first.folder, '--modelos', modelos, '--idioma', idioma,
    ...others.flatMap(({ video, folder }) => ['--outro-video', video, folder]),
  ];
}

function transcriptionOf(r, files) {
  if (r.status === EXIT_MODEL_NOT_PREPARED) return { reason: 'speech-model-missing', message: tail(r.stderr) };
  if (r.error || r.status !== 0) return { reason: 'transcription-failed', message: tail(r.error?.message ?? r.stderr) };
  const heard = [];
  for (const { video, folder } of files) {
    const { words, problem } = heardWordsIn(folder);
    if (problem) return { reason: 'transcription-failed', message: `${WORDS_FILE} of ${path.basename(video)} ${problem}` };
    heard.push(words);
  }
  return { heard, ...deviceOf(r.stdout) };
}

function transcribeFilesWith(transcriber, options) {
  return transcriptionOf(runTool(options.python, transcriberArguments(transcriber, options), TRANSCRIPTION_OPTIONS), options.files);
}

const ofOneFile = ({ heard, ...rest }) => (heard ? { words: heard[0], ...rest } : rest);

function transcribeWith(transcriber, { video, folder, ...options }) {
  return ofOneFile(transcribeFilesWith(transcriber, { ...options, files: [{ video, folder }] }));
}

async function transcribeScheduledWith(transcriber, step, { scheduler, video, folder, ...options }) {
  const files = [{ video, folder }];
  const run = await scheduler.run(step, () => runToolAsync(options.python, transcriberArguments(transcriber, { ...options, files }), TRANSCRIPTION_OPTIONS));
  return ofOneFile(transcriptionOf(run, files));
}

export const transcribe = (options) => transcribeWith(TRANSCRIBER, options);

export const transcribeEach = (options) => transcribeFilesWith(TRANSCRIBER, options);

export const transcribeIndependently = (options) => transcribeWith(INDEPENDENT_TRANSCRIBER, options);

export const transcribeScheduled = (options) => transcribeScheduledWith(TRANSCRIBER, { resource: options.scheduler.speechResource, ramMb: STEP_RAM_MB.speechModel, priority: URGENT }, options);

export const transcribeIndependentlyScheduled = (options) => transcribeScheduledWith(INDEPENDENT_TRANSCRIBER, { resource: HEAVY_CPU, ramMb: STEP_RAM_MB.vosk, priority: URGENT }, options);

export function sampleFrames({ python, ffmpeg, ffprobe, video, folder }) {
  const r = runTool(python, [
    SAMPLER, video, folder, '--modo', 'visao-geral', '--ffmpeg', ffmpeg, '--ffprobe', ffprobe,
    '--max-frames', String(OVERVIEW_FRAMES), '--resolution', String(FRAME_WIDTH),
  ], { encoding: 'utf8', maxBuffer: BUFFER_BYTES });
  if (r.error || r.status !== 0) return { message: tail(r.error?.message ?? r.stderr) };
  try {
    const sampled = JSON.parse(r.stdout);
    fs.writeFileSync(path.join(folder, 'amostras.json'), `${JSON.stringify(sampled, null, 2)}\n`);
    return { frames: sampled.frames.map((frame) => ({ t: frame.timestamp_seconds, arquivo: frame.path })) };
  } catch (err) {
    return { message: `the frame sampler printed no JSON (${err.message})` };
  }
}

export function shotCuts(ffmpeg, video) {
  const r = runTool(ffmpeg, [
    '-hide_banner', '-nostats', '-i', video,
    '-vf', `select='gt(scene,${SCENE_THRESHOLD})',showinfo`, '-an', '-f', 'null', '-',
  ], { encoding: 'utf8', maxBuffer: BUFFER_BYTES });
  if (r.status !== 0) return null;
  const cuts = [];
  for (const [, time] of r.stderr.matchAll(/pts_time:(-?[\d.]+)/g)) {
    const seconds = Number(time);
    if (cuts.length === 0 || seconds - cuts.at(-1) >= SAME_SHOT_SECONDS) cuts.push(seconds);
  }
  return cuts;
}

export function measureReference({ ffmpeg, ffprobe, video, words }) {
  const media = measure(ffmpeg, ffprobe, video);
  const cuts = media && shotCuts(ffmpeg, video);
  if (!cuts) return null;
  const minutes = media.duracao / 60;
  return {
    duracaoSeg: media.duracao,
    duracaoMin: minutes,
    palavras: words.length,
    palavrasPorMinuto: words.length / minutes,
    cortes: cuts.length,
    planosPorMinuto: (cuts.length + 1) / minutes,
    loudnessLufs: media.loudnessIntegrado,
  };
}

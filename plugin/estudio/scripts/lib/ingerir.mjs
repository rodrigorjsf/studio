import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kitFileOfVideo } from './kit.mjs';
import {
  AMOSTRAS_ROSTO, AMOSTRAS_VISAO_GERAL, FRAMES_ROSTO, FRAMES_VISAO_GERAL, PALAVRAS,
} from './layout.mjs';
import { runToolAsync } from './programa.mjs';
import {
  DETECTOR_STEP, FFMPEG_STEP, HEAVY_CPU, schedulerOfThisComputer,
} from './scheduler.mjs';
import { findRecordedVideo, readVideoRecord } from './video.mjs';

const SCRIPTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TRANSCRIBER = path.join(SCRIPTS, 'transcrever.py');
const SAMPLER = path.join(SCRIPTS, 'frames', 'amostrar.py');
const DETECTOR = path.join(SCRIPTS, 'frames', 'detectar-rosto.py');

const EXIT_NOT_PREPARED = 3;
const MINUTE_MS = 60 * 1000;
const TRANSCRIPTION_TIMEOUT_MS = 90 * MINUTE_MS;
const SAMPLING_TIMEOUT_MS = 30 * MINUTE_MS;
const DETECTION_TIMEOUT_MS = 30 * MINUTE_MS;
const BUFFER_BYTES = 256 * 1024 * 1024;
const MESSAGE_CHARS = 600;

const TRANSCRIPTION_FOLDER = path.posix.dirname(PALAVRAS);
const OVERVIEW_MODE = 'visao-geral';
const FACE_ZONE_MODE = 'zona-do-rosto';

const at = (dir, relative) => path.join(dir, ...relative.split('/'));
const tail = (text) => String(text ?? '').trim().slice(-MESSAGE_CHARS);
const failure = (reason, run) => ({ done: false, reason, message: tail(run.error?.message ?? run.stderr) });
const reported = (reason, step) => step.catch((error) => ({ done: false, reason, message: tail(error.message) }));
const notAnswered = (reason, what) => ({ done: false, reason, message: `${what} printed no JSON answer` });

function jsonOf(text) {
  const lines = String(text).trim().split('\n');
  for (const candidate of [lines.join('\n'), lines.at(-1)]) {
    try {
      return JSON.parse(candidate);
    } catch {
      continue;
    }
  }
  return undefined;
}

export async function ingerir(folder, projetoNome, videoNome, ffmpeg, ffprobe, python, modelos) {
  const { projeto, video, dir, refusal } = findRecordedVideo(folder, projetoNome, videoNome);
  if (refusal) return { ingested: false, ...refusal };
  const { record, refusal: unreadable } = readVideoRecord({ dir, projeto, video });
  if (unreadable) return { ingested: false, ...unreadable };
  const master = typeof record.master === 'string' ? at(dir, record.master) : null;
  if (!master || !fs.statSync(master, { throwIfNoEntry: false })?.isFile()) return { ingested: false, reason: 'master-not-found', projeto, video };
  for (const frames of [FRAMES_VISAO_GERAL, FRAMES_ROSTO]) fs.mkdirSync(at(dir, frames), { recursive: true });

  const scheduler = schedulerOfThisComputer();
  const runPython = (scriptArguments, timeout) => runToolAsync(python, scriptArguments, { encoding: 'utf8', timeout, maxBuffer: BUFFER_BYTES });

  async function transcribe() {
    const output = at(dir, TRANSCRIPTION_FOLDER);
    const run = await scheduler.run(scheduler.speechStep, () => runPython(
      [TRANSCRIBER, master, output, '--modelos', modelos, '--kit', kitFileOfVideo(dir)],
      TRANSCRIPTION_TIMEOUT_MS,
    ));
    if (run.status === EXIT_NOT_PREPARED) return failure('speech-model-missing', run);
    if (run.error || run.status !== 0) return failure('transcription-failed', run);
    const summary = jsonOf(run.stdout);
    return summary ? { done: true, ...summary } : notAnswered('transcription-failed', 'the transcriber');
  }

  async function sample(mode, framesFolder, samplesFile) {
    const run = await scheduler.run(FFMPEG_STEP, () => runPython(
      [SAMPLER, master, at(dir, framesFolder), '--modo', mode, '--ffmpeg', ffmpeg, '--ffprobe', ffprobe],
      SAMPLING_TIMEOUT_MS,
    ));
    if (run.error || run.status !== 0) return failure('sampling-failed', run);
    const samples = jsonOf(run.stdout);
    if (!Array.isArray(samples?.frames)) return notAnswered('sampling-failed', 'the frame sampler');
    fs.writeFileSync(at(dir, samplesFile), run.stdout);
    return {
      done: true, amostras: at(dir, samplesFile), quadros: samples.frames.length, meta: samples.meta,
    };
  }

  async function detect(zoneSampling, transcription) {
    if (!zoneSampling.done) return { done: false, reason: 'no-samples', message: 'the face-zone sampling did not finish' };
    if (scheduler.speechResource === HEAVY_CPU) await transcription;
    const run = await scheduler.run(DETECTOR_STEP, () => runPython(
      [DETECTOR, zoneSampling.amostras, '--modelos', modelos, '--ffmpeg', ffmpeg],
      DETECTION_TIMEOUT_MS,
    ));
    if (run.status === EXIT_NOT_PREPARED) return failure('face-detector-missing', run);
    if (run.error || run.status !== 0) return failure('detection-failed', run);
    const report = jsonOf(run.stdout);
    return report ? { done: true, ...report } : notAnswered('detection-failed', 'the face detector');
  }

  const transcription = reported('transcription-failed', transcribe());
  const overview = reported('sampling-failed', sample(OVERVIEW_MODE, FRAMES_VISAO_GERAL, AMOSTRAS_VISAO_GERAL));
  const zoneSampling = reported('sampling-failed', sample(FACE_ZONE_MODE, FRAMES_ROSTO, AMOSTRAS_ROSTO));
  const detection = zoneSampling.then((sampled) => reported('detection-failed', detect(sampled, transcription)));
  const passos = {
    transcricao: await transcription,
    visaoGeral: await overview,
    zonaDoRosto: await zoneSampling,
    deteccao: await detection,
  };
  return {
    ingested: Object.values(passos).every(({ done }) => done), projeto, video, master: record.master, passos,
  };
}

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kitFileOfVideo } from './kit.mjs';
import {
  AMOSTRAS_ROSTO, AMOSTRAS_VISAO_GERAL, FRAMES_ROSTO, FRAMES_VISAO_GERAL, PALAVRAS,
} from './layout.mjs';
import {
  EXIT_NOT_PREPARED, TRANSCRIPTION_TIMEOUT_MS, runToolAsync, tail,
} from './programa.mjs';
import {
  DETECTOR_STEP, FFMPEG_STEP, schedulerOfThisComputer,
} from './scheduler.mjs';
import { findRecordedVideo, readVideoRecord } from './video.mjs';

const SCRIPTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TRANSCRIBER = path.join(SCRIPTS, 'transcrever.py');
const SAMPLER = path.join(SCRIPTS, 'frames', 'amostrar.py');
const DETECTOR = path.join(SCRIPTS, 'frames', 'detectar-rosto.py');

const MINUTE_MS = 60 * 1000;
const SAMPLING_TIMEOUT_MS = 30 * MINUTE_MS;
const DETECTION_TIMEOUT_MS = 30 * MINUTE_MS;

const TRANSCRIPTION_FOLDER = path.posix.dirname(PALAVRAS);
const OVERVIEW_MODE = 'visao-geral';
const FACE_ZONE_MODE = 'zona-do-rosto';

const failure = (reason, run) => ({ done: false, reason, message: tail(run.error?.message ?? run.stderr) });
const asFailedStep = (reason, step) => step.catch((error) => ({ done: false, reason, message: tail(error.message) }));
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
  const master = typeof record.master === 'string' ? path.join(dir, record.master) : null;
  if (!master || !fs.statSync(master, { throwIfNoEntry: false })?.isFile()) {
    return {
      ingested: false, reason: 'master-not-found', projeto, video, message: `the Vídeo's Master is not a file any more: ${record.master ?? 'none is recorded'}`,
    };
  }
  for (const frames of [FRAMES_VISAO_GERAL, FRAMES_ROSTO]) fs.mkdirSync(path.join(dir, frames), { recursive: true });

  const scheduler = schedulerOfThisComputer();
  const runPython = (scriptArguments, timeout) => runToolAsync(python, scriptArguments, { encoding: 'utf8', timeout });

  async function transcribe() {
    const output = path.join(dir, TRANSCRIPTION_FOLDER);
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
      [SAMPLER, master, path.join(dir, framesFolder), '--modo', mode, '--ffmpeg', ffmpeg, '--ffprobe', ffprobe],
      SAMPLING_TIMEOUT_MS,
    ));
    if (run.error || run.status !== 0) return failure('sampling-failed', run);
    const samples = jsonOf(run.stdout);
    if (!Array.isArray(samples?.frames)) return notAnswered('sampling-failed', 'the frame sampler');
    fs.writeFileSync(path.join(dir, samplesFile), run.stdout);
    return {
      done: true, amostras: path.join(dir, samplesFile), quadros: samples.frames.length, meta: samples.meta,
    };
  }

  async function detect(zoneSampling) {
    if (!zoneSampling.done) return { done: false, reason: 'no-samples', message: 'the face-zone sampling did not finish' };
    const run = await scheduler.run(DETECTOR_STEP, () => runPython(
      [DETECTOR, zoneSampling.amostras, '--modelos', modelos, '--ffmpeg', ffmpeg],
      DETECTION_TIMEOUT_MS,
    ));
    if (run.status === EXIT_NOT_PREPARED) return failure('face-detector-missing', run);
    if (run.error || run.status !== 0) return failure('detection-failed', run);
    const report = jsonOf(run.stdout);
    return report ? { done: true, ...report } : notAnswered('detection-failed', 'the face detector');
  }

  const transcription = asFailedStep('transcription-failed', transcribe());
  const overview = asFailedStep('sampling-failed', sample(OVERVIEW_MODE, FRAMES_VISAO_GERAL, AMOSTRAS_VISAO_GERAL));
  const zoneSampling = asFailedStep('sampling-failed', sample(FACE_ZONE_MODE, FRAMES_ROSTO, AMOSTRAS_ROSTO));
  const detection = zoneSampling.then((sampled) => asFailedStep('detection-failed', detect(sampled)));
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

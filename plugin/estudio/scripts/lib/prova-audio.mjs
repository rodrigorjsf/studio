import { spawnSync } from 'node:child_process';
import {
  formatStretch, roundMs, stretches, summaryLevel,
} from './qc.mjs';

const SILENCE_FLOOR_DB = -50;
export const SILENCE_MIN_SECONDS = 3;
export const LOUDNESS_RANGE_LUFS = [-30, -9];
const FULL_SCALE_DB = 0;
const FULL_SCALE_DBTP = 0;
const BUFFER_BYTES = 64 * 1024 * 1024;

const REFERENCE_SILENCE_TOLERANCE_SECONDS = 0.5;

const coveredByReferenceSilence = (stretch, referenceSilences) => referenceSilences.some((own) => own.inicio - REFERENCE_SILENCE_TOLERANCE_SECONDS <= stretch.inicio
  && stretch.fim <= own.fim + REFERENCE_SILENCE_TOLERANCE_SECONDS);

function statisticAfterOverall(log, label) {
  const overall = log.slice(log.search(/\]\s+Overall\s*$/m));
  const found = overall.match(new RegExp(`${label}:\\s+(-?inf|-?[\\d.]+)`));
  if (!found || found[1].endsWith('inf')) return null;
  return Number(found[1]);
}

export function measureAudio(ffmpeg, file, media) {
  if (media.faixasDeAudio === 0) return { semAudio: true };
  const upmix = media.canaisDeAudio === 1 ? 'pan=stereo|c0=c0|c1=c0,' : '';
  const graph = `${upmix}silencedetect=n=${SILENCE_FLOOR_DB}dB:d=${SILENCE_MIN_SECONDS},astats,ebur128=peak=true`;
  const run = spawnSync(ffmpeg, ['-hide_banner', '-nostats', '-i', file, '-map', '0:a:0', '-af', graph, '-f', 'null', '-'],
    { encoding: 'utf8', maxBuffer: BUFFER_BYTES });
  if (run.status !== 0) return null;
  const log = run.stderr;
  const summary = log.slice(log.lastIndexOf('Summary:'));
  return {
    loudnessIntegrado: summaryLevel(summary, 'I'),
    truePeak: summaryLevel(summary, 'Peak'),
    picoDeAmostra: statisticAfterOverall(log, 'Peak level dB'),
    fatorDeAchatamento: statisticAfterOverall(log, 'Flat factor'),
    silencios: stretches(log, 'silence_start', 'silence_end', media.duracao),
  };
}

export function probeAudio(ffprobe, file) {
  const run = spawnSync(ffprobe, ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=channels:format=duration', '-of', 'json', file], { encoding: 'utf8' });
  if (run.status !== 0) return null;
  try {
    const { streams, format } = JSON.parse(run.stdout);
    const duracao = Number(format.duration);
    if (!(duracao > 0) || streams.length === 0) return null;
    return { duracao, faixasDeAudio: 1, canaisDeAudio: streams[0].channels ?? 0 };
  } catch {
    return null;
  }
}

const NO_AUDIO = 'has no audio track';

function loudnessEntry(audio) {
  const { loudnessIntegrado } = audio;
  const [quietest, loudest] = LOUDNESS_RANGE_LUFS;
  if (audio.semAudio) return { check: 'loudness', status: 'failed', message: NO_AUDIO, loudnessIntegrado: null };
  if (loudnessIntegrado === null) return { check: 'loudness', status: 'failed', message: 'is silent: nothing can be heard', loudnessIntegrado };
  if (loudnessIntegrado < quietest || loudnessIntegrado > loudest) {
    return { check: 'loudness', status: 'failed', message: `measures ${loudnessIntegrado} LUFS; a Vídeo plays well between ${quietest} and ${loudest} LUFS`, loudnessIntegrado };
  }
  return { check: 'loudness', status: 'passed', loudnessIntegrado };
}

function clippingEntry(audio) {
  const measures = { picoDeAmostra: audio.picoDeAmostra ?? null, truePeak: audio.truePeak ?? null, fatorDeAchatamento: audio.fatorDeAchatamento ?? null };
  if (audio.semAudio) return { check: 'clipping', status: 'passed', message: 'no audio to clip', ...measures };
  const overFullScale = measures.picoDeAmostra > FULL_SCALE_DB || measures.truePeak > FULL_SCALE_DBTP;
  if (overFullScale || measures.fatorDeAchatamento > 0) {
    return { check: 'clipping', status: 'failed', message: `the sound exceeds full scale (sample peak ${measures.picoDeAmostra} dBFS, true peak ${measures.truePeak} dBTP, flat factor ${measures.fatorDeAchatamento}): it distorts`, ...measures };
  }
  return { check: 'clipping', status: 'passed', ...measures };
}

function silenceEntry(audio, referenceSilences, duration, source) {
  if (audio.semAudio) return { check: 'silence', status: 'failed', message: NO_AUDIO, silencios: [{ inicio: 0, fim: roundMs(duration) }] };
  const silencios = audio.silencios.filter((stretch) => !coveredByReferenceSilence(stretch, referenceSilences));
  if (silencios.length === 0) return { check: 'silence', status: 'passed', silencios: [] };
  return {
    check: 'silence',
    status: 'failed',
    message: `is silent at ${silencios.map(formatStretch).join(', ')} (${SILENCE_MIN_SECONDS} s or more), where ${source} is not`,
    silencios,
  };
}

export function audioEntries(audio, reference, duration, source = 'the Master') {
  return [loudnessEntry(audio), clippingEntry(audio), silenceEntry(audio, reference?.silencios ?? [], duration, source)];
}

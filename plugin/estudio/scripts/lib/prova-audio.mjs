import { SILENCE_MIN_SECONDS, roundMs } from './medidas.mjs';
import { formatStretch } from './qc.mjs';

export const LOUDNESS_RANGE_LUFS = [-30, -9];
const FULL_SCALE_DB = 0;
const FULL_SCALE_DBTP = 0;

const REFERENCE_SILENCE_TOLERANCE_SECONDS = 0.5;

const coveredByReferenceSilence = (stretch, referenceSilences) => referenceSilences.some((own) => own.inicio - REFERENCE_SILENCE_TOLERANCE_SECONDS <= stretch.inicio
  && stretch.fim <= own.fim + REFERENCE_SILENCE_TOLERANCE_SECONDS);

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

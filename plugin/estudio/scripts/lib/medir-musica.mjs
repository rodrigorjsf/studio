// `medir-musica`: what the studio can hear of a finished piece without ears: its length, loudness, peak,
// silences and pulse. It writes them beside the version in `trilha.json`, so what was asked for can be
// held against what came. Whether the theme is the right one is hers to say, by listening.
import path from 'node:path';
import { semRecurso, tem } from './perspectiva.mjs';
import { mediaOf } from './medidas.mjs';
import { runTool } from './programa.mjs';
import { holding, writeRecord } from './registro-compartilhado.mjs';
import { contextOf, fileOf, readRecord } from './registros.mjs';
import { sameTempo } from './registros-de-trilha.mjs';
import { isFile, isLine, nowOf } from './valores.mjs';

const RATE = 11025;
const HOP = 128;
const BPM_MIN = 60;
const BPM_MAX = 200;
const PULSE_MIN = 0.1;
// A held note wavers a little from one moment to the next; only a clear rise is something beginning.
const RISE_MIN = 0.3;
const NEARLY_AS_GOOD = 0.7;
const SILENCE = 'silencedetect=n=-50dB:d=1';
const LENGTH_TOLERANCE_SECONDS = 3;
const BUFFER_BYTES = 128 * 1024 * 1024;
const INSIDE = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[^\\:]+$/;

// How much louder each moment is than the one before it, in the body of the sound and in its edges:
// where notes and drums begin.
function onsetsOf(samples) {
  const frames = Math.floor(samples.length / HOP);
  const onsets = new Float64Array(frames);
  let before = [0, 0];
  let last = 0;
  for (let frame = 0; frame < frames; frame += 1) {
    let body = 0;
    let edge = 0;
    for (let index = frame * HOP; index < (frame + 1) * HOP; index += 1) {
      const sample = samples[index];
      body += sample * sample;
      edge += (sample - last) ** 2;
      last = sample;
    }
    const now = [Math.log1p(1000 * body), Math.log1p(1000 * edge)];
    onsets[frame] = [0, 1].map((band) => now[band] - before[band]).filter((rise) => rise > RISE_MIN).reduce((sum, rise) => sum + rise, 0);
    before = now;
  }
  // Spread over its neighbours, so two beats that fall on different sides of a moment still meet.
  const spread = onsets.map((value, frame) => value / 2 + ((onsets[frame - 1] ?? 0) + (onsets[frame + 1] ?? 0)) / 4);
  const mean = spread.reduce((sum, value) => sum + value, 0) / (frames || 1);
  return spread.map((value) => value - mean);
}

// The pulse as the spacing at which the onsets best repeat, or null when none stands out: a piece with
// no steady beat has no tempo to report. The half and the double of it are the same pulse.
export function tempoOf(samples) {
  const onsets = onsetsOf(samples);
  const perSecond = RATE / HOP;
  const energy = onsets.reduce((sum, value) => sum + value * value, 0);
  if (energy === 0) return null;
  const repeatAt = (lag) => {
    const whole = Math.floor(lag);
    const share = lag - whole;
    let sum = 0;
    for (let index = 0; index + whole + 1 < onsets.length; index += 1) {
      sum += onsets[index] * (onsets[index + whole] * (1 - share) + onsets[index + whole + 1] * share);
    }
    return sum / energy;
  };
  const scores = [];
  for (let bpm = BPM_MIN; bpm <= BPM_MAX; bpm += 0.5) {
    const lag = (60 / bpm) * perSecond;
    // The pulse repeats at one, two and four beats; a beat and a half repeats only at some of them.
    scores.push({ bpm, score: Math.min(repeatAt(lag), repeatAt(2 * lag), repeatAt(4 * lag)) });
  }
  const highest = scores.reduce((most, { score }) => Math.max(most, score), 0);
  if (highest < PULSE_MIN) return null;
  // Where eighth notes are as loud as beats, a slower grouping of them scores as well as the beat: the
  // fastest of the good ones is the beat. From there, the top of that peak.
  const good = scores.findLastIndex(({ score }) => score >= highest * NEARLY_AS_GOOD);
  let top = good;
  while (top > 0 && scores[top - 1].score > scores[top].score) top -= 1;
  return scores[top].bpm;
}

const levelIn = (log, label) => {
  const found = [...log.matchAll(new RegExp(`${label}:\\s+(-?[\\d.]+)`, 'g'))].at(-1);
  return found ? Number(found[1]) : null;
};

function silencesIn(log, end) {
  const starts = [...log.matchAll(/silence_start: (-?[\d.]+)/g)].map(([, at]) => Math.max(0, Number(at)));
  const ends = [...log.matchAll(/silence_end: (-?[\d.]+)/g)].map(([, at]) => Number(at));
  return starts.map((inicio, index) => ({ inicio: Math.round(inicio * 10) / 10, fim: Math.round((ends[index] ?? end) * 10) / 10 }));
}

function measuresOf(file, ffmpeg, ffprobe) {
  const media = mediaOf(ffprobe, file);
  if (!media || media.faixasDeAudio === 0) return null;
  const levels = runTool(ffmpeg, ['-hide_banner', '-nostats', '-i', file, '-vn', '-map', '0:a:0', '-af', `${SILENCE},ebur128=peak=true`, '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: BUFFER_BYTES });
  const sound = runTool(ffmpeg, ['-v', 'error', '-i', file, '-vn', '-map', '0:a:0', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { encoding: 'buffer', maxBuffer: BUFFER_BYTES });
  if (levels.status !== 0 || sound.status !== 0) return null;
  const summary = levels.stderr.slice(levels.stderr.lastIndexOf('Summary:'));
  const { buffer, byteOffset, length } = sound.stdout;
  const samples = new Float32Array(buffer.slice(byteOffset, byteOffset + length - (length % 4)));
  return {
    duracaoSeg: Math.round(media.duracao * 100) / 100,
    loudnessLufs: levelIn(summary, 'I'),
    picoDbtp: levelIn(summary, 'Peak'),
    variacaoLu: levelIn(summary, 'LRA'),
    silencios: silencesIn(levels.stderr, media.duracao),
    bpm: tempoOf(samples),
  };
}

export function medirMusica(folder, projetoNome, item, arquivo, ffmpeg, ffprobe) {
  if (!isLine(arquivo) || !INSIDE.test(arquivo)) return { measured: false, reason: 'invalid-input', message: "the file is named from the Projeto's folder, as trilha/tema.wav" };
  const context = contextOf(folder, projetoNome);
  if (context.refusal) return { measured: false, ...context.refusal };
  const { projeto, tipo, projetoDir } = context;
  if (!tem(tipo, 'trilha-propria')) return { measured: false, reason: semRecurso(tipo, 'trilha-propria'), projeto, tipo };
  const { content, damaged, problems } = readRecord('trilha', context);
  if (damaged) return { measured: false, reason: 'damaged', projeto, errors: problems };
  const [tema, versao] = item.split('/');
  const versionIn = ({ temas }) => temas[tema]?.versoes?.[versao];
  const found = versionIn(content);
  if (!found) return { measured: false, reason: 'unknown-item', projeto, item };
  const source = path.join(projetoDir, ...arquivo.split('/'));
  if (!isFile(source)) return { measured: false, reason: 'no-file', projeto, arquivo };
  const measures = measuresOf(source, ffmpeg, ffprobe);
  if (!measures) return { measured: false, reason: 'unreadable-file', projeto, arquivo };
  const medidas = { ...measures, medidoEm: nowOf().toISOString() };
  // Read again: measuring takes seconds, and another agent may have written the record meanwhile.
  const kept = holding(fileOf('trilha', context), () => {
    const { file, content: now } = readRecord('trilha', context);
    const version = versionIn(now);
    if (!version) return false;
    Object.assign(version, { arquivo, medidas });
    writeRecord(file, now);
    return true;
  });
  if (!kept) return { measured: false, reason: 'unknown-item', projeto, item };
  const notice = (condition, code, extra) => (condition ? [{ code, ...extra }] : []);
  return {
    measured: true,
    projeto,
    item,
    arquivo,
    medidas,
    avisos: [
      ...notice(found.duracaoSeg && Math.abs(measures.duracaoSeg - found.duracaoSeg) > LENGTH_TOLERANCE_SECONDS, 'other-length', { pedido: found.duracaoSeg, medido: measures.duracaoSeg }),
      ...notice(found.bpm && measures.bpm && !sameTempo(measures.bpm, found.bpm), 'other-tempo', { pedido: found.bpm, medido: measures.bpm }),
      ...notice(found.bpm && !measures.bpm, 'no-steady-pulse', { pedido: found.bpm }),
      ...notice(measures.picoDbtp !== null && measures.picoDbtp > 0, 'clipped-peak', { picoDbtp: measures.picoDbtp }),
    ],
  };
}

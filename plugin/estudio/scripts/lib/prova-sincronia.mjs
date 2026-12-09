import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { alignmentOps, tokensOf } from './alinhamento.mjs';
import { NARRADO_FPS, arrivalsOf } from './entradas.mjs';
import { isNumber } from './gatilho.mjs';
import { transcriptProblem } from './ingest.mjs';
import { kitOfVideo } from './kit.mjs';
import {
  ENQUADRAMENTO, PALAVRAS, PLANO, SINCRONIA_DA_PROVA,
} from './layout.mjs';
import { roundMs } from './medidas.mjs';
import { inconclusive } from './pacote.mjs';
import { ONE_FRAME, START_WINDOW_AFTER_WORD } from './plano-narrado.mjs';
import { speechLanguageOf, transcribeIndependently } from './referencia.mjs';
import { readJson } from './valores.mjs';

const INSTRUMENT = 'vosk';
const LANGUAGE = 'pt';
const NEIGHBOUR_SECONDS = 3;
const MIN_WORD_LETTERS = 3;
const CLOCK_TOLERANCE_SECONDS = 0.5;
const CUT_SEARCH_SECONDS = 2;
const CUT_SCORE = 0.1;
const SHOWN_PROBLEMS = 3;
const BUFFER_BYTES = 256 * 1024 * 1024;
const DISSOLVE_SIDE = 32;
const DISSOLVE_SCORE = 0.05;

const median = (values) => {
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

// Each insert carries how its shot arrives (the Kit's transition and the framing file's entrada
// or clima): `quadros`, the frames it takes to come in, and `antes`, the frames before its start in
// which the previous shot already changes (a fade to black, a flash).
function insertsOf(dir) {
  const plano = readJson(path.join(dir, PLANO));
  if (!Array.isArray(plano?.cenas)) return [];
  const arrivals = arrivalsOf(plano.cenas, kitOfVideo(dir), readJson(path.join(dir, ENQUADRAMENTO)));
  return plano.cenas
    .map((cena, index) => ({
      cena: index + 1, inicio: cena?.inicio, indice: cena?.gatilho?.indice, ...arrivals[index],
    }))
    .filter(({ inicio, indice }) => isNumber(inicio) && inicio >= 0 && Number.isInteger(indice));
}

function pictureCuts(ffmpeg, renderFile) {
  const run = spawnSync(ffmpeg, [
    '-hide_banner', '-nostats', '-i', renderFile, '-an', '-vf', `select='gt(scene,${CUT_SCORE})',metadata=print:file=-`, '-f', 'null', '-',
  ], { encoding: 'utf8', maxBuffer: BUFFER_BYTES });
  if (run.status !== 0) return null;
  return [...run.stdout.matchAll(/pts_time:(-?[\d.]+)\s+lavfi\.scene_score=([\d.]+)/g)]
    .map(([, time, score]) => ({ tempo: Number(time), pontuacao: Number(score) }));
}

function grayFrames(ffmpeg, renderFile) {
  const run = spawnSync(ffmpeg, [
    '-v', 'error', '-i', renderFile, '-an', '-vf', `fps=${NARRADO_FPS},scale=${DISSOLVE_SIDE}:${DISSOLVE_SIDE}:flags=area,format=gray`, '-f', 'rawvideo', '-',
  ], { maxBuffer: BUFFER_BYTES });
  return run.status === 0 ? run.stdout : null;
}

const ARRIVAL_SHARE = 0.15;
const GRAIN_FACTOR = 2;

const frameChange = (frames, from, to) => {
  const area = DISSOLVE_SIDE * DISSOLVE_SIDE;
  let total = 0;
  for (let pixel = 0; pixel < area; pixel += 1) total += Math.abs(frames[from * area + pixel] - frames[to * area + pixel]);
  return total / (area * 255);
};

// The frame a gradual arrival found at `peak` starts from. The peak of the change over the
// arrival's whole length is its start when the picture holds still around it; when the next
// shot keeps moving once it has arrived, the peak falls before the start. The start is then the
// last frame before the picture has moved from the peak's own frame by a share of the arrival's
// change, above twice the grain of the frames before the peak. It is never before the peak, so
// grain and drift in the outgoing shot cannot pull it early.
function arrivalStart(frames, peak, pontuacao, span, count) {
  const grain = Array.from({ length: Math.min(span, peak) }, (_, offset) => frameChange(frames, peak - 1 - offset, peak - offset));
  const threshold = Math.max(ARRIVAL_SHARE * pontuacao, GRAIN_FACTOR * (grain.length > 0 ? median(grain) : 0));
  for (let frame = peak + 1; frame <= Math.min(peak + span, count - 1); frame += 1) {
    if (frameChange(frames, peak, frame) > threshold) return frame - 1;
  }
  return peak;
}

// Where a gradual arrival of `span` frames starts: the frames whose picture differs most from the
// one `span` frames later, each moved to the arrival's first changed frame.
export function gradualStarts(frames, span) {
  const count = Math.floor(frames.length / (DISSOLVE_SIDE * DISSOLVE_SIDE));
  const change = Array.from({ length: Math.max(0, count - span) }, (_, frame) => frameChange(frames, frame, frame + span));
  return change
    .map((pontuacao, frame) => ({ frame, pontuacao }))
    .filter(({ pontuacao, frame }) => pontuacao > DISSOLVE_SCORE
      && pontuacao >= (change[frame - 1] ?? 0) && pontuacao > (change[frame + 1] ?? 0))
    .map(({ frame, pontuacao }) => ({ tempo: arrivalStart(frames, frame, pontuacao, span, count) / NARRADO_FPS, pontuacao }));
}

// The changes of picture, measured for each kind of arrival the inserts use: a hard cut by the
// scene score, a gradual arrival by the change over its own length.
function changesBySpan(ffmpeg, renderFile, inserts) {
  const spans = [...new Set(inserts.map(({ quadros }) => quadros))];
  const frames = spans.some((span) => span > 0) ? grayFrames(ffmpeg, renderFile) : null;
  if (spans.some((span) => span > 0) && !frames) return null;
  const changes = new Map();
  for (const span of spans) {
    const found = span > 0 ? gradualStarts(frames, span) : pictureCuts(ffmpeg, renderFile);
    if (!found) return null;
    changes.set(span, found);
  }
  return changes;
}

// Each change goes to the insert whose start is nearest, and counts only when it was measured
// the way that insert arrives; an insert keeps its strongest change.
function cutsAssigned(inserts, changes) {
  const assigned = new Map();
  const starts = inserts.map(({ inicio }) => inicio);
  for (const [span, cuts] of changes) {
    for (const cut of cuts) {
      const distances = starts.map((start) => Math.abs(start - cut.tempo));
      const nearest = distances.indexOf(Math.min(...distances));
      if (distances[nearest] > CUT_SEARCH_SECONDS || inserts[nearest].quadros !== span) continue;
      if (!assigned.has(nearest) || cut.pontuacao > assigned.get(nearest).pontuacao) assigned.set(nearest, cut);
    }
  }
  return new Map([...assigned].map(([index, cut]) => [inserts[index].cena, cut.tempo]));
}

function clockOffsets(palavras, heardWords) {
  const ops = alignmentOps(tokensOf(palavras), tokensOf(heardWords));
  if (!ops) return null;
  const offsets = new Map();
  for (const { op, reference, heard } of ops) {
    const word = palavras[reference?.source];
    if (op === 'match' && reference.token.length >= MIN_WORD_LETTERS && !word.estimada) offsets.set(reference.source, heard.inicio - reference.inicio);
  }
  return offsets;
}

function clockAround(palavras, index, offsets) {
  const near = [...offsets]
    .filter(([other]) => Math.abs(palavras[other].s - palavras[index].s) <= NEIGHBOUR_SECONDS)
    .map(([, offset]) => offset);
  return near.length === 0 ? null : roundMs(median(near));
}

function judgeInsert({ cena, indice, antes = 0 }, { palavras, offsets, appearsAt }) {
  const word = palavras[indice];
  if (!word) return { cena, status: 'sem-medida', message: `scene ${cena}: its gatilho is not a word of the Narração` };
  const name = `scene ${cena} ("${word.w}")`;
  const record = { cena, palavra: word.w, palavraEm: roundMs(word.s), aparece: null, relogio: null };
  const noMeasure = (message) => ({ ...record, status: 'sem-medida', message: `${name}: ${message}` });
  const clock = clockAround(palavras, indice, offsets);
  if (clock === null) return noMeasure(`no word around it was heard by both instruments`);
  const measured = { ...record, relogio: clock };
  if (Math.abs(clock) > CLOCK_TOLERANCE_SECONDS) {
    return {
      ...measured,
      status: 'relogio-desviado',
      message: `${name}: the render's audio says the words around it ${Math.abs(clock)} s ${clock > 0 ? 'later' : 'earlier'} than the Narração's timings (${CLOCK_TOLERANCE_SECONDS} s at most)`,
    };
  }
  if (appearsAt === undefined) return { ...measured, status: 'sem-medida', message: `${name}: no change of picture was found within ${CUT_SEARCH_SECONDS} s of where the Plano starts it` };
  const shown = { ...measured, aparece: roundMs(appearsAt) };
  if (appearsAt > word.e + START_WINDOW_AFTER_WORD + ONE_FRAME) {
    return {
      ...shown,
      status: 'atrasada',
      message: `${name} appears at ${shown.aparece} s, ${roundMs(appearsAt - word.s)} s after the word starts (${shown.palavraEm} s): an insert starts at most ${START_WINDOW_AFTER_WORD} s after its word ends (${roundMs(word.e)} s)`,
    };
  }
  if (appearsAt < word.s - antes / NARRADO_FPS - ONE_FRAME) {
    return {
      ...shown,
      status: 'adiantada',
      message: `${name} appears at ${shown.aparece} s, ${roundMs(word.s - appearsAt)} s before the word is said (${shown.palavraEm} s)`,
    };
  }
  return { ...shown, status: 'no-tempo' };
}

const summary = (messages) => (messages.length > SHOWN_PROBLEMS
  ? `${messages.slice(0, SHOWN_PROBLEMS).join('; ')}; and ${messages.length - SHOWN_PROBLEMS} more`
  : messages.join('; '));

function verdictOf(insercoes) {
  const faults = insercoes.filter(({ status }) => !['no-tempo', 'sem-medida'].includes(status));
  const unmeasured = insercoes.filter(({ status }) => status === 'sem-medida');
  const status = faults.length > 0 ? 'failed' : unmeasured.length > 0 ? 'inconclusive' : 'passed';
  const reported = faults.length > 0 ? faults : unmeasured;
  return {
    check: 'sync',
    status,
    ...(reported.length > 0 ? { message: summary(reported.map(({ message }) => message)) } : {}),
    instrumento: INSTRUMENT,
    toleranciaDoRelogioSeg: CLOCK_TOLERANCE_SECONDS,
    insercoes,
  };
}

// The second instrument (Vosk) listens to the render once per Prova: the sync check reads its
// clock from it, and the speech check asks it about a run of words the speech model did not hear.
// Its words are on the render's clock.
export function secondListener({
  tools, modelos, dir, media, measures, pacoteFolder,
}) {
  let heard;
  const hear = () => {
    if (!tools.python) return { reason: 'needs the computer\'s Python with Vosk, the second instrument, which the computer check did not find' };
    const language = speechLanguageOf(dir);
    if (language !== LANGUAGE) return { reason: `the second instrument has a Portuguese model only, and this Vídeo's language is "${language}"` };
    if (!media || media.faixasDeAudio === 0) return { reason: 'the render has no audio track to hear the words in' };
    if (!measures?.speechCopy) return { reason: 'ffmpeg could not extract the render\'s audio' };
    const listened = transcribeIndependently({
      python: tools.python, video: measures.speechCopy, folder: path.join(dir, ...pacoteFolder.split('/'), SINCRONIA_DA_PROVA), modelos, idioma: LANGUAGE,
    });
    if (listened.reason) return { reason: `the second instrument could not listen to the render (${listened.reason}): ${listened.message}` };
    return { words: listened.words.map((word) => ({ ...word, s: word.s + media.audioStart, e: word.e + media.audioStart })) };
  };
  return () => {
    heard ??= hear();
    return heard;
  };
}

export function syncEntry({
  tools, dir, renderFile, hearSecond,
}) {
  const inserts = insertsOf(dir);
  if (inserts.length === 0) return inconclusive('sync', 'the Plano has no insert on a word of the Narração (a scene with a gatilho) to hold against the render');
  const palavras = readJson(path.join(dir, PALAVRAS));
  if (palavras === undefined || transcriptProblem(palavras)) return inconclusive('sync', `the Narração has no usable word list (${PALAVRAS}) to hold the inserts against`);
  const heard = hearSecond();
  if (heard.reason) return inconclusive('sync', heard.reason);
  const offsets = clockOffsets(palavras, heard.words);
  if (!offsets) return inconclusive('sync', 'the transcripts are too long to compare word by word');
  const insertsAfterStart = inserts.filter(({ inicio }) => inicio > 0);
  const changes = changesBySpan(tools.ffmpeg, renderFile, insertsAfterStart);
  if (!changes) return inconclusive('sync', 'ffmpeg could not look for the changes of picture of the render');
  const appearances = cutsAssigned(insertsAfterStart, changes);
  const insercoes = inserts.map((insert) => judgeInsert(insert, {
    palavras, offsets, appearsAt: insert.inicio === 0 ? 0 : appearances.get(insert.cena),
  }));
  return verdictOf(insercoes);
}

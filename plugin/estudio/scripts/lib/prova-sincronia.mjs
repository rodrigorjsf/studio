import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { alignmentOps, tokensOf } from './alinhamento.mjs';
import { isNumber } from './gatilho.mjs';
import { transcriptProblem } from './ingest.mjs';
import { kitOfVideo } from './kit.mjs';
import { PALAVRAS, PLANO, SINCRONIA_DA_PROVA } from './layout.mjs';
import { inconclusive } from './pacote.mjs';
import { ONE_FRAME, START_WINDOW_AFTER_WORD } from './plano-narrado.mjs';
import { roundMs } from './qc.mjs';
import { speechLanguageOf, transcribeIndependently } from './referencia.mjs';
import { readJson } from './valores.mjs';

const INSTRUMENT = 'vosk';
const LANGUAGE = 'pt';
const NEIGHBOUR_SECONDS = 3;
const MIN_WORD_LETTERS = 3;
const CLOCK_TOLERANCE_SECONDS = 0.5;
const CUT_SEARCH_SECONDS = 2;
const CUT_SCORE = 0.1;
const HEARD_SAMPLE_RATE = 16000;
const SHOWN_PROBLEMS = 3;
const BUFFER_BYTES = 256 * 1024 * 1024;
const DISSOLVE_FPS = 30;
const DISSOLVE_SIDE = 32;
const DISSOLVE_SCORE = 0.05;

const isDissolve = (transicao) => typeof transicao === 'string'
  && transicao.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().startsWith('fus');

function dissolveFramesOf(dir) {
  const movimento = kitOfVideo(dir)?.movimento;
  if (!isDissolve(movimento?.transicao) || !(movimento.entradaMs > 0)) return 0;
  return Math.max(1, Math.round((movimento.entradaMs / 1000) * DISSOLVE_FPS));
}

const median = (values) => {
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

function insertsOf(dir) {
  const plano = readJson(path.join(dir, PLANO));
  if (!Array.isArray(plano?.cenas)) return [];
  return plano.cenas
    .map((cena, index) => ({ cena: index + 1, inicio: cena?.inicio, indice: cena?.gatilho?.indice }))
    .filter(({ inicio, indice }) => isNumber(inicio) && inicio >= 0 && Number.isInteger(indice));
}

function extractAudio(ffmpeg, renderFile, folder) {
  const file = path.join(folder, `${path.basename(renderFile, path.extname(renderFile))}.wav`);
  const run = spawnSync(ffmpeg, [
    '-v', 'error', '-y', '-i', renderFile, '-vn', '-map', '0:a:0', '-ac', '1', '-ar', String(HEARD_SAMPLE_RATE), '-c:a', 'pcm_s16le', file,
  ], { maxBuffer: BUFFER_BYTES });
  return run.status === 0 && fs.existsSync(file) ? file : null;
}

function audioStartOf(ffprobe, renderFile) {
  const run = spawnSync(ffprobe, ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=start_time', '-of', 'csv=p=0', renderFile], { encoding: 'utf8' });
  const start = Number.parseFloat(run.stdout);
  return run.status === 0 && Number.isFinite(start) ? start : 0;
}

function pictureCuts(ffmpeg, renderFile) {
  const run = spawnSync(ffmpeg, [
    '-hide_banner', '-nostats', '-i', renderFile, '-an', '-vf', `select='gt(scene,${CUT_SCORE})',metadata=print:file=-`, '-f', 'null', '-',
  ], { encoding: 'utf8', maxBuffer: BUFFER_BYTES });
  if (run.status !== 0) return null;
  return [...run.stdout.matchAll(/pts_time:(-?[\d.]+)\s+lavfi\.scene_score=([\d.]+)/g)]
    .map(([, time, score]) => ({ tempo: Number(time), pontuacao: Number(score) }));
}

function dissolveStarts(ffmpeg, renderFile, span) {
  const run = spawnSync(ffmpeg, [
    '-v', 'error', '-i', renderFile, '-an', '-vf', `fps=${DISSOLVE_FPS},scale=${DISSOLVE_SIDE}:${DISSOLVE_SIDE}:flags=area,format=gray`, '-f', 'rawvideo', '-',
  ], { maxBuffer: BUFFER_BYTES });
  if (run.status !== 0) return null;
  const area = DISSOLVE_SIDE * DISSOLVE_SIDE;
  const frames = Math.floor(run.stdout.length / area);
  const change = Array.from({ length: Math.max(0, frames - span) }, (_, frame) => {
    let total = 0;
    for (let pixel = 0; pixel < area; pixel += 1) total += Math.abs(run.stdout[frame * area + pixel] - run.stdout[(frame + span) * area + pixel]);
    return total / (area * 255);
  });
  return change
    .map((pontuacao, frame) => ({ tempo: frame / DISSOLVE_FPS, pontuacao }))
    .filter(({ pontuacao }, frame) => pontuacao > DISSOLVE_SCORE
      && pontuacao >= (change[frame - 1] ?? 0) && pontuacao > (change[frame + 1] ?? 0));
}

function cutsAssigned(inserts, cuts) {
  const assigned = new Map();
  const starts = inserts.map(({ inicio }) => inicio);
  for (const cut of cuts) {
    const distances = starts.map((start) => Math.abs(start - cut.tempo));
    const nearest = distances.indexOf(Math.min(...distances));
    if (distances[nearest] > CUT_SEARCH_SECONDS) continue;
    if (!assigned.has(nearest) || cut.pontuacao > assigned.get(nearest).pontuacao) assigned.set(nearest, cut);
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

function judgeInsert({ cena, indice }, { palavras, offsets, appearsAt }) {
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
  if (appearsAt < word.s - ONE_FRAME) {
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

function listen({ ffmpeg, python, modelos, renderFile, folder }) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-sincronia-'));
  try {
    const audio = extractAudio(ffmpeg, renderFile, scratch);
    if (!audio) return { reason: 'ffmpeg could not extract the render\'s audio' };
    const heard = transcribeIndependently({
      python, video: audio, folder, modelos, idioma: LANGUAGE,
    });
    return heard.reason ? { reason: `the second instrument could not listen to the render (${heard.reason}): ${heard.message}` } : { words: heard.words };
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

export function syncEntry({
  tools, modelos, dir, renderFile, media, pacoteFolder,
}) {
  const inserts = insertsOf(dir);
  if (inserts.length === 0) return inconclusive('sync', 'the Plano has no insert on a word of the Narração (a scene with a gatilho) to hold against the render');
  const palavras = readJson(path.join(dir, PALAVRAS));
  if (palavras === undefined || transcriptProblem(palavras)) return inconclusive('sync', `the Narração has no usable word list (${PALAVRAS}) to hold the inserts against`);
  if (!tools.python) return inconclusive('sync', 'needs the computer\'s Python with Vosk, the second instrument, which the computer check did not find');
  const language = speechLanguageOf(dir);
  if (language !== LANGUAGE) return inconclusive('sync', `the second instrument has a Portuguese model only, and this Vídeo's language is "${language}"`);
  if (media.faixasDeAudio === 0) return inconclusive('sync', 'the render has no audio track to hear the words in');
  const heard = listen({
    ffmpeg: tools.ffmpeg, python: tools.python, modelos, renderFile, folder: path.join(dir, ...pacoteFolder.split('/'), SINCRONIA_DA_PROVA),
  });
  if (heard.reason) return inconclusive('sync', heard.reason);
  const audioStart = audioStartOf(tools.ffprobe, renderFile);
  const playedWords = heard.words.map((word) => ({ ...word, s: word.s + audioStart, e: word.e + audioStart }));
  const offsets = clockOffsets(palavras, playedWords);
  if (!offsets) return inconclusive('sync', 'the transcripts are too long to compare word by word');
  const span = dissolveFramesOf(dir);
  const cuts = span > 0 ? dissolveStarts(tools.ffmpeg, renderFile, span) : pictureCuts(tools.ffmpeg, renderFile);
  if (!cuts) return inconclusive('sync', 'ffmpeg could not look for the changes of picture of the render');
  const insertsAfterStart = inserts.filter(({ inicio }) => inicio > 0);
  const appearances = cutsAssigned(insertsAfterStart, cuts);
  const insercoes = inserts.map((insert) => judgeInsert(insert, {
    palavras, offsets, appearsAt: insert.inicio === 0 ? 0 : appearances.get(insert.cena),
  }));
  return verdictOf(insercoes);
}

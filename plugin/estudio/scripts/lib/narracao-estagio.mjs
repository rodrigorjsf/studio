import fs from 'node:fs';
import path from 'node:path';
import { chunkText } from '../../mcp/chunking.mjs';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { nfc } from './estado.mjs';
import {
  NARRACAO, NARRACAO_ALINHAMENTO, NARRACAO_AUDIO, NARRACAO_MAPA, NARRACAO_REABERTURA, NARRACAO_REGISTRO, ROTEIRO,
} from './layout.mjs';
import { cleanedHashOf } from './limpeza-registro.mjs';
import { roundMs } from './medidas.mjs';
import { wordsWithSpokenForms } from './numeros-por-extenso.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import { narratedLines, sentencesOf } from './roteiro.mjs';
import { isObject, readJson } from './valores.mjs';
import { findVideo, readVideoRecord } from './video.mjs';

const TRECHO_CHARACTERS = 700;
const MIN_ID_DIGITS = 3;

export const videoPath = (dir, relative) => path.join(dir, ...relative.split('/'));

const charactersIn = (text) => [...text].length;

const piecesWithinLimit = (sentence) => chunkText(sentence, { unit: 'characters', max: TRECHO_CHARACTERS });

function trechosOfLine(line) {
  const trechos = [];
  for (const piece of sentencesOf(line).flatMap(piecesWithinLimit)) {
    const last = trechos.at(-1);
    const joined = last === undefined ? piece : `${last} ${piece}`;
    if (last !== undefined && charactersIn(joined) <= TRECHO_CHARACTERS) trechos[trechos.length - 1] = joined;
    else trechos.push(piece);
  }
  return trechos;
}

// What ends before a stretch, so the narration pauses there as a reader would: another sentence
// of the same paragraph, a new paragraph, or a new chapter (a heading line, which is not narrated).
function stretchesWithBreaks(roteiroText) {
  const stretches = [];
  let afterHeading = false;
  for (const line of roteiroText.split(/\r?\n/)) {
    if (/^\s*#/.test(line)) afterHeading = true;
    if (narratedLines(line).length === 0) continue;
    trechosOfLine(line.trim()).forEach((texto, index) => {
      let pausaAntes = 'frase';
      if (index === 0) pausaAntes = afterHeading ? 'capitulo' : 'paragrafo';
      stretches.push({ texto, pausaAntes: stretches.length === 0 ? null : pausaAntes });
    });
    afterHeading = false;
  }
  return stretches;
}

export function planOf(roteiroText) {
  const stretches = stretchesWithBreaks(roteiroText);
  const digits = Math.max(MIN_ID_DIGITS, String(stretches.length).length);
  return stretches.map(({ texto, pausaAntes }, index) => ({
    id: index + 1,
    texto,
    pausaAntes,
    arquivo: `${NARRACAO}/trecho-${String(index + 1).padStart(digits, '0')}.wav`,
  }));
}

export const openedOnFirstWord = (words) => words.map((word, index) => (index === 0 ? { ...word, s: 0 } : word));

export const wordsOfStretch = (palavras, { inicio, fim }, start) => palavras.slice(inicio.indice, fim.indice + 1).map((word) => ({
  ...word, s: roundMs(Math.max(0, word.s - start)), e: roundMs(Math.max(0, word.e - start)),
}));

export const scriptWordsOf = (trechos) => trechos.flatMap(({ id, texto }) => wordsWithSpokenForms(texto).map((word) => ({ ...word, trecho: id })));

export const lockOf = (dir) => {
  const record = readJson(videoPath(dir, NARRACAO_REGISTRO));
  return isObject(record) && typeof record.aprovadoEm === 'string' ? record : null;
};

// A locked Narração she reopened for some stretches: only those stretches may be narrated again,
// and only while the lock it reopened is still the lock on record.
export const reopeningOf = (dir) => {
  const record = readJson(videoPath(dir, NARRACAO_REABERTURA));
  const lock = lockOf(dir);
  return isObject(record) && Array.isArray(record.trechos) && lock && record.travaAnterior?.aprovadoEm === lock.aprovadoEm ? record : null;
};

// `evenCleaned` accepts an audio the cleanup deleted after the publication, when it was the locked one:
// enough to know what is said when, never to cut, mix or narrate again.
export function intactLock(dir, { evenCleaned = false } = {}) {
  const lock = lockOf(dir);
  if (!lock) return { reason: 'narracao-not-locked' };
  if (fs.existsSync(videoPath(dir, NARRACAO_AUDIO))) return sha256Of(videoPath(dir, NARRACAO_AUDIO)) === lock.sha256 ? { lock } : { reason: 'narracao-changed' };
  const cleaned = cleanedHashOf(dir, NARRACAO_AUDIO);
  if (cleaned !== lock.sha256) return { reason: 'narracao-changed' };
  return evenCleaned ? { lock } : { reason: 'media-cleaned' };
}

export function narracaoStage(folder, projetoNome, videoNome, { changes = false, assembled = false } = {}) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { refusal: found.refusal };
  const {
    projeto, video, dir, tipo,
  } = found;
  const refuse = (reason, extra = {}) => ({ refusal: { reason, projeto, video, ...extra } });
  if (!tem(tipo, 'narracao')) return refuse(semRecurso(tipo, 'narracao'));
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { refusal };
  const status = typeof record.status === 'string' ? nfc(record.status) : null;
  const locked = lockOf(dir);
  if (!locked && status !== 'Narração') return refuse('not-narracao', { status });
  const roteiro = videoPath(dir, ROTEIRO);
  if (!fs.existsSync(roteiro)) return refuse('no-roteiro');
  const trechos = planOf(fs.readFileSync(roteiro, 'utf8'));
  if (trechos.length === 0) return refuse('empty-roteiro');
  const reaberta = locked ? reopeningOf(dir) : null;
  if (changes && locked && !reaberta) return refuse('narracao-locked', { aprovadoEm: locked.aprovadoEm });
  const assemblyRefusal = assembled ? assemblyProblem(dir, trechos) : null;
  if (assemblyRefusal) return refuse(assemblyRefusal);
  return {
    projeto, video, dir, status, locked, reaberta, trechos,
  };
}

export function assemblyProblem(dir, trechos) {
  const mapa = readJson(videoPath(dir, NARRACAO_MAPA));
  if (!fs.existsSync(videoPath(dir, NARRACAO_AUDIO)) || !Array.isArray(mapa?.trechos)) return 'not-assembled';
  const trechosCurrent = mapa.trechos.length === trechos.length && trechos.every((trecho) => {
    const entry = mapa.trechos.find((candidate) => candidate.id === trecho.id);
    return entry?.texto === trecho.texto && fs.existsSync(videoPath(dir, trecho.arquivo)) && entry.sha256 === sha256Of(videoPath(dir, trecho.arquivo));
  });
  const audioCurrent = mapa.audioSha256 === sha256Of(videoPath(dir, NARRACAO_AUDIO));
  return trechosCurrent && audioCurrent ? null : 'stale-assembly';
}

export function alignmentOf(dir, trechos) {
  const alignment = readJson(videoPath(dir, NARRACAO_ALINHAMENTO));
  if (!isObject(alignment) || !Array.isArray(alignment.palavras)) return { reason: 'not-aligned' };
  const sameAudio = alignment.audioSha256 === sha256Of(videoPath(dir, NARRACAO_AUDIO));
  const sameScript = alignment.palavras.map(({ w }) => w).join(' ') === scriptWordsOf(trechos).map(({ w }) => w).join(' ');
  return sameAudio && sameScript ? { alignment } : { reason: 'stale-alignment' };
}

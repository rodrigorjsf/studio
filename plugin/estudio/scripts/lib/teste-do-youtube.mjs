import fs from 'node:fs';
import { readInput } from './creditos.mjs';
import { LAYOUTS_DE_MINIATURA, kitOfVideo, thumbnailStyleOf } from './kit.mjs';
import { MINIATURAS_POR_VIDEO, TESTE_DO_YOUTUBE } from './layout.mjs';
import { titlesOf } from './miniatura-estilo.mjs';
import { recordedThumbnails, thumbnailFileOf } from './miniaturas-do-video.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import {
  isFile, isIsoDate, isLine, isObject, nowOf, readJson, sameText,
} from './valores.mjs';
import { findVideo, isShort, readVideoRecord } from './video.mjs';

export const TEST_KINDS = ['miniatura', 'titulo'];
export const WINNER = 'vencedor';
export const NO_WINNER = 'sem-vencedor';
export const NO_TEST = 'sem-teste';

const ANSWERS = ['vencedor', 'semVencedor', 'semTeste'];
const REQUEST_FIELDS = ['teste', ...ANSWERS];
const FEWEST_TO_COMPARE = 2;

const isLayoutList = (value) => Array.isArray(value) && new Set(value).size === value.length && value.every((layout) => LAYOUTS_DE_MINIATURA.includes(layout));
const isThumbnailNumber = (value) => Number.isInteger(value) && value > 0;

const RESULT_RULES = {
  miniatura: (result) => result.resultado === NO_TEST
    || (result.resultado === NO_WINNER && isLayoutList(result.layouts))
    || (result.resultado === WINNER && isLayoutList(result.layouts) && isThumbnailNumber(result.vencedor) && (result.layout === null || result.layouts.includes(result.layout))),
  titulo: (result) => result.resultado === NO_TEST || result.resultado === NO_WINNER || (result.resultado === WINNER && isLine(result.vencedor)),
};

const isResult = (kind, value) => isObject(value) && isIsoDate(value.registradoEm) && RESULT_RULES[kind](value);

export function testsOf(dir) {
  const stored = readJson(videoPath(dir, TESTE_DO_YOUTUBE));
  const tests = Object.fromEntries(TEST_KINDS.map((kind) => [kind, isObject(stored) && isResult(kind, stored[kind]) ? stored[kind] : null]));
  return Object.values(tests).every((result) => result === null) ? null : tests;
}

const refuse = (reason, extra = {}) => ({ recorded: false, reason, ...extra });

function requestProblem(input) {
  if (!TEST_KINDS.includes(input.teste)) return `teste must be one of ${TEST_KINDS.join(', ')}`;
  const answers = ANSWERS.filter((answer) => answer in input);
  if (answers.length !== 1) return `give exactly one answer of ${ANSWERS.join(', ')}`;
  const [answer] = answers;
  return answer !== 'vencedor' && input[answer] !== true ? `${answer} must be true` : null;
}

function thumbnailsOf(dir) {
  if (thumbnailStyleOf(kitOfVideo(dir))) return recordedThumbnails(dir).map(({ numero, layout }) => ({ numero, layout })).sort((a, b) => a.numero - b.numero);
  return Array.from({ length: MINIATURAS_POR_VIDEO }, (_, index) => index + 1)
    .filter((numero) => isFile(thumbnailFileOf(dir, numero)))
    .map((numero) => ({ numero, layout: null }));
}

const titlesHeldBy = (found) => titlesOf(found).filter((title, index, titles) => titles.findIndex((other) => sameText(other, title)) === index);

function nothingToCompare(kind, held) {
  return refuse('nothing-to-compare', { teste: kind, message: `a test compares at least ${FEWEST_TO_COMPARE} ${kind === 'miniatura' ? 'thumbnails' : 'titles'} and the Vídeo has ${held}` });
}

function thumbnailResult(input, thumbnails) {
  if (thumbnails.length < FEWEST_TO_COMPARE) return { refusal: nothingToCompare('miniatura', thumbnails.length) };
  const layouts = thumbnails.map(({ layout }) => layout).filter(Boolean);
  if ('semVencedor' in input) return { result: { resultado: NO_WINNER, layouts } };
  const winner = thumbnails.find(({ numero }) => numero === input.vencedor);
  if (!winner) {
    return { refusal: refuse('unknown-thumbnail', { miniaturas: thumbnails.map(({ numero }) => numero), message: 'the winner is one of the Vídeo\'s own thumbnails, by its number' }) };
  }
  return {
    result: {
      resultado: WINNER, vencedor: winner.numero, layout: winner.layout, layouts,
    },
  };
}

function titleResult(input, titles) {
  if (titles.length < FEWEST_TO_COMPARE) return { refusal: nothingToCompare('titulo', titles.length) };
  if ('semVencedor' in input) return { result: { resultado: NO_WINNER } };
  const winner = isLine(input.vencedor) ? titles.find((title) => sameText(title, input.vencedor)) : undefined;
  if (!winner) return { refusal: refuse('unknown-title', { titulos: titles, message: 'the winner is one of the Vídeo\'s own titles' }) };
  return { result: { resultado: WINNER, vencedor: winner } };
}

function resultOf(input, found) {
  if ('semTeste' in input) return { result: { resultado: NO_TEST } };
  return input.teste === 'miniatura' ? thumbnailResult(input, thumbnailsOf(found.dir)) : titleResult(input, titlesHeldBy(found));
}

function keepResult(dir, kind, result) {
  const kept = testsOf(dir) ?? {};
  const tests = Object.fromEntries(TEST_KINDS.map((other) => [other, other === kind ? result : kept[other] ?? null]));
  fs.writeFileSync(videoPath(dir, TESTE_DO_YOUTUBE), `${JSON.stringify(tests, null, 2)}\n`);
  return tests;
}

function videoRefusal(found, record) {
  if (!tem(found.tipo, 'canal')) return refuse(semRecurso(found.tipo, 'canal'));
  if (isShort(record)) return refuse('not-long-video', { videoLongo: record.videoLongo });
  return record.url == null ? refuse('not-published', { message: 'a test is recorded for a Vídeo she already published: record its link first' }) : null;
}

export function registrarTeste(folder, projetoNome, videoNome, inputText) {
  const { input, problem } = readInput(inputText, REQUEST_FIELDS, ['teste']);
  const invalid = problem ?? (input && requestProblem(input));
  if (invalid) return refuse('invalid-input', { message: invalid });
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return refuse(found.refusal.reason, found.refusal);
  const { projeto, video, dir } = found;
  const { record, refusal: unreadable } = readVideoRecord(found);
  if (unreadable) return refuse(unreadable.reason, unreadable);
  const blocked = videoRefusal(found, record);
  if (blocked) return { ...blocked, projeto, video };
  const { result, refusal } = resultOf(input, found);
  if (refusal) return { ...refusal, projeto, video };
  const testes = keepResult(dir, input.teste, { ...result, registradoEm: nowOf().toISOString() });
  return {
    recorded: true, projeto, video, testes,
  };
}

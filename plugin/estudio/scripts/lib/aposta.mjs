import fs from 'node:fs';
import path from 'node:path';
import { PROMESSAS_ANTERIORES } from './layout.mjs';
import {
  APOSTAS_NA_LISTA_MAX, FRASE_MAX_PALAVRAS, FRASE_MIN_PALAVRAS, TITULO_MAX_CARACTERES, TITULOS_POR_APOSTA_MAX, TITULOS_POR_APOSTA_MIN,
} from './limites.mjs';
import {
  characterCount, isIsoDate, isLine, isObject, normalizedLine, parseJson, readJson,
} from './valores.mjs';

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const SHORTLIST_ENTRY_KEYS = ['tema', 'foco', 'aposta', 'motivo'];

const wordsOf = (phrase) => phrase.trim().split(/\s+/).filter((token) => LETTER_OR_DIGIT.test(token));
const sameText = (first, second) => normalizedLine(first) === normalizedLine(second);

const TITLES_RULE = `must be a list of ${TITULOS_POR_APOSTA_MIN} to ${TITULOS_POR_APOSTA_MAX} different titles, each one line of at most ${TITULO_MAX_CARACTERES} characters`;
const PHRASE_RULE = `must be one line of ${FRASE_MIN_PALAVRAS} to ${FRASE_MAX_PALAVRAS} words, the phrase of the thumbnail`;

function titlesProblem(titles) {
  if (!Array.isArray(titles)) return TITLES_RULE;
  if (titles.length < TITULOS_POR_APOSTA_MIN || titles.length > TITULOS_POR_APOSTA_MAX) {
    return `is a list of ${titles.length} and ${TITLES_RULE}`;
  }
  const notLine = titles.findIndex((title) => !isLine(title));
  if (notLine >= 0) return `title ${notLine + 1} must be one line of text`;
  const tooLong = titles.findIndex((title) => characterCount(title.trim()) > TITULO_MAX_CARACTERES);
  if (tooLong >= 0) return `title ${tooLong + 1} has ${characterCount(titles[tooLong].trim())} characters and YouTube takes at most ${TITULO_MAX_CARACTERES}`;
  const repeated = titles.findIndex((title, index) => titles.slice(index + 1).some((other) => sameText(title, other)));
  if (repeated >= 0) return `title ${repeated + 1} is equal to another title: each title must be a different idea`;
  return null;
}

function phraseProblem(phrase) {
  if (!isLine(phrase)) return PHRASE_RULE;
  const count = wordsOf(phrase).length;
  if (count < FRASE_MIN_PALAVRAS || count > FRASE_MAX_PALAVRAS) return `is ${count} ${count === 1 ? 'word' : 'words'} long and ${PHRASE_RULE}`;
  return null;
}

export const APOSTA_RECORD = [
  ['promessa', isLine, 'must be one line of text, the promise of the Vídeo in one sentence'],
  ['titulos', (value) => titlesProblem(value) === null, TITLES_RULE],
  ['frase', (value) => phraseProblem(value) === null, PHRASE_RULE],
  ['cena', isLine, 'must be one line of text, the scene of the thumbnail in words'],
];

export const PROMESSA_RECORD = [
  ['promessaConfirmadaEm', isIsoDate, 'must be a date (ISO)'],
];

const PARTS = APOSTA_RECORD.map(([key]) => key);

const detailOf = {
  titulos: titlesProblem,
  frase: phraseProblem,
};

export function apostaProblem(aposta) {
  if (!isObject(aposta)) return `aposta must be an object with ${PARTS.join(', ')}: the packaging of the topic`;
  const other = Object.keys(aposta).find((key) => !PARTS.includes(key));
  if (other) return `aposta.${other} is not a part of the Aposta (${PARTS.join(', ')})`;
  for (const [key, check, rule] of APOSTA_RECORD) {
    if (!check(aposta[key])) return `aposta.${key} ${detailOf[key]?.(aposta[key]) ?? rule}`;
  }
  if (aposta.titulos.some((title) => sameText(title, aposta.frase))) {
    return 'aposta.frase must not be equal to a title: the phrase and the title work together, and a repeat wastes one of them';
  }
  return null;
}

export const tidyAposta = ({
  promessa, titulos, frase, cena,
}) => ({
  promessa: promessa.trim(), titulos: titulos.map((title) => title.trim()), frase: frase.trim(), cena: cena.trim(),
});

export function apostaOf(record) {
  const aposta = Object.fromEntries(PARTS.map((key) => [key, record[key] ?? null]));
  return apostaProblem(aposta) === null ? tidyAposta(aposta) : null;
}

const isEarlierAposta = (entry) => isObject(entry)
  && apostaProblem(Object.fromEntries(PARTS.map((key) => [key, entry[key]]))) === null
  && isLine(entry.motivo)
  && isIsoDate(entry.trocadaEm);

export function readEarlierApostas(dir) {
  const file = path.join(dir, PROMESSAS_ANTERIORES);
  if (!fs.existsSync(file)) return { anteriores: [] };
  const saved = readJson(file);
  if (isObject(saved) && Array.isArray(saved.promessas) && saved.promessas.every(isEarlierAposta)) return { anteriores: saved.promessas };
  return { problem: `${PROMESSAS_ANTERIORES} must hold the list promessas, each an Aposta with its motivo and trocadaEm` };
}

function entryShapeProblem(entry) {
  if (!isObject(entry)) return 'each Aposta of the list must be an object with tema, aposta and, when known, foco and motivo';
  const other = Object.keys(entry).find((key) => !SHORTLIST_ENTRY_KEYS.includes(key));
  if (other) return `${other} is not a field of an Aposta of the list (${SHORTLIST_ENTRY_KEYS.join(', ')})`;
  if (!isLine(entry.tema)) return 'tema must be one line of text, the topic of the Aposta';
  const notLine = ['foco', 'motivo'].find((key) => key in entry && !isLine(entry[key]));
  return notLine ? `${notLine} must be one line of text` : null;
}

export function conferirApostas(folder, apostasText) {
  const { value: list, problem: notJson } = parseJson(apostasText);
  if (notJson) return { checked: false, reason: 'invalid-input', message: notJson };
  if (!Array.isArray(list) || list.length === 0) {
    return { checked: false, reason: 'invalid-input', message: 'must be a JSON list of at least one Aposta, each an object with tema and aposta' };
  }
  const shapeProblem = list.map(entryShapeProblem).find(Boolean);
  if (shapeProblem) return { checked: false, reason: 'invalid-input', message: shapeProblem };
  if (list.length > APOSTAS_NA_LISTA_MAX) {
    return {
      checked: false, reason: 'too-many-apostas', maximo: APOSTAS_NA_LISTA_MAX, recebidas: list.length,
    };
  }
  const apostas = list.map(({ tema, aposta }) => {
    const problema = apostaProblem(aposta);
    return { tema, valida: problema === null, problema };
  });
  return {
    checked: true, maximo: APOSTAS_NA_LISTA_MAX, apostas, pronto: apostas.every(({ valida }) => valida),
  };
}

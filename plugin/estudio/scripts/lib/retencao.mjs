import {
  RETENCAO_ABERTURA_FRACAO, RETENCAO_ABERTURA_SEGUNDOS, RETENCAO_QUEDA_MINIMA, RETENCAO_QUEDAS_MAX,
} from './limites.mjs';
import { isNumber } from './gatilho.mjs';
import { round } from './plano-narrado.mjs';
import { CURVE_PARTS } from './registro.mjs';
import { clockOf } from './valores.mjs';

const FALL_PLACES = 6;
const REPORTED_PLACES = 3;

const isNullable = (isValid) => (value) => value === null || isValid(value);
const isAudience = (value) => isNumber(value) && value >= 0;
const isRelative = (value) => isNumber(value) && value >= 0 && value <= 1;
const isListOfParts = (isValid) => (list) => Array.isArray(list) && list.length === CURVE_PARTS && list.every(isNullable(isValid));

export const isAudienceList = isListOfParts(isAudience);
export const isRelativeList = isListOfParts(isRelative);

export const missingPartsOf = (audience) => audience.flatMap((value, index) => (value === null ? [index + 1] : []));

export const partSecond = (part, length) => ((part - 1) * length) / CURVE_PARTS;

export const openingWindowOf = (length) => Math.min(RETENCAO_ABERTURA_SEGUNDOS, RETENCAO_ABERTURA_FRACAO * length);

const lastPartOfOpening = (length) => {
  const window = openingWindowOf(length);
  let last = 1;
  while (last < CURVE_PARTS && partSecond(last + 1, length) < window) last += 1;
  return last;
};

const audienceAt = (audience, part) => audience[part - 1];

export function openingOf(audience, length) {
  const lastPart = lastPartOfOpening(length);
  const from = audienceAt(audience, 1);
  const to = audienceAt(audience, lastPart);
  return {
    ateSegundo: round(openingWindowOf(length), 1),
    ateParte: lastPart,
    audienciaNoInicio: from,
    audienciaNoFim: to,
    queda: from === null || to === null ? null : round(from - to, REPORTED_PLACES),
  };
}

function fallAt(audience, part) {
  const before = audienceAt(audience, part - 1);
  const after = audienceAt(audience, part);
  return before === null || after === null ? null : round(before - after, FALL_PLACES);
}

function runsOfFalls(audience, firstPart) {
  const runs = [];
  for (let part = firstPart; part <= CURVE_PARTS; part += 1) {
    const fall = fallAt(audience, part);
    if (fall === null || fall < RETENCAO_QUEDA_MINIMA) continue;
    const last = runs.at(-1);
    if (last && last.lastPart === part - 1) {
      last.lastPart = part;
      last.fall += fall;
    } else {
      runs.push({ firstPart: part, lastPart: part, fall });
    }
  }
  return runs;
}

export function dropsOf(audience, relative, length) {
  const firstPart = lastPartOfOpening(length) + 1;
  return runsOfFalls(audience, firstPart)
    .sort((first, second) => second.fall - first.fall || first.firstPart - second.firstPart)
    .slice(0, RETENCAO_QUEDAS_MAX)
    .map(({ firstPart: part, lastPart, fall }) => {
      const second = Math.round(partSecond(part, length));
      return {
        parte: part,
        segundo: second,
        marca: clockOf(second),
        ateSegundo: Math.round(partSecond(lastPart + 1, length)),
        queda: round(fall, REPORTED_PLACES),
        relativa: relative[part - 1],
      };
    });
}

export function comparisonOf(relative) {
  const present = relative.filter((value) => value !== null);
  if (present.length === 0) return null;
  return { relativaMedia: round(present.reduce((sum, value) => sum + value, 0) / present.length, REPORTED_PLACES), partes: present.length };
}

export const scenesOf = (plano) => (Array.isArray(plano?.cenas) ? plano.cenas : [])
  .map((cena, index) => ({ numero: index + 1, cena }))
  .filter(({ cena }) => isNumber(cena?.inicio) && isNumber(cena?.fim));

const wordsSpokenIn = (palavras, { inicio, fim }) => palavras
  .filter(({ s, e }) => (s + e) / 2 >= inicio && (s + e) / 2 < fim)
  .map(({ w }) => w)
  .join(' ');

// The closing of a long Vídeo is drawn over its last shot, so a second in it is that shot's.
export function sceneAt(scenes, palavras, second) {
  const last = scenes.at(-1);
  const found = scenes.find(({ cena }) => cena.inicio <= second && second < cena.fim) ?? (last && second >= last.cena.fim ? last : null);
  if (!found) return null;
  const { numero, cena } = found;
  return {
    numero,
    tipo: cena.tipo ?? null,
    inicio: cena.inicio,
    fim: cena.fim,
    visual: typeof cena.visual === 'string' ? cena.visual : null,
    texto: typeof cena.texto === 'string' ? cena.texto : null,
    palavras: wordsSpokenIn(palavras, cena),
  };
}

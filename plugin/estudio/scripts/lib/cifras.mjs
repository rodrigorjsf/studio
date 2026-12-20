import { foldedText } from './valores.mjs';

const TIMESTAMP = /(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g;
const DAY = /\d{4}-\d{2}-\d{2}/g;
const MARK = /(?<![\d:.])\d{1,2}:\d{2}(?::\d{2})?(?![\d:])/g;
const FIGURE = /(\d+(?:[.,]\d+)*)(?:\s+(mil|milh[ãa]o|milh[õo]es)(?!\p{L}))?/gu;
const SCENE_MENTION = /\bcenas?\s+((?:\d+(?:\s*(?:,|e|ou)\s*)?)+)/giu;
const SCALES = { mil: 1000, milhao: 1e6, milhão: 1e6, milhoes: 1e6, milhões: 1e6 };
const FRACTION_PLACES = 6;
const NUMBER_WORDS = new Set([
  'dois', 'duas', 'tres', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'catorze', 'quinze',
  'dezesseis', 'dezessete', 'dezoito', 'dezenove', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa',
  'cem', 'duzentos', 'duzentas', 'trezentos', 'trezentas', 'quatrocentos', 'quatrocentas', 'quinhentos', 'quinhentas', 'seiscentos', 'seiscentas',
  'setecentos', 'setecentas', 'oitocentos', 'oitocentas', 'novecentos', 'novecentas', 'mil', 'milhao', 'milhoes', 'bilhao', 'bilhoes',
  'metade', 'dobro', 'triplo', 'quadruplo', 'terco',
]);

function valuesOf(digits, scale) {
  const values = new Set();
  const add = (text) => {
    const value = Number(text);
    if (Number.isFinite(value)) values.add(value * (SCALES[scale] ?? 1));
  };
  add(digits.replace(',', '.'));
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(digits)) add(digits.replaceAll('.', '').replace(',', '.'));
  if (/^\d{1,3}(,\d{3})+$/.test(digits)) add(digits.replaceAll(',', ''));
  return [...values];
}

export function scenesNamedIn(text) {
  return [...text.matchAll(SCENE_MENTION)].flatMap(([, numbers]) => numbers.match(/\d+/g).map(Number));
}

export function numberWordsIn(text) {
  const words = foldedText(text.replace(FIGURE, ' ')).match(/\p{L}+/gu) ?? [];
  return words.filter((word) => NUMBER_WORDS.has(word));
}

export function figuresIn(text) {
  const days = [];
  const marks = [];
  const rest = text
    .replace(TIMESTAMP, '$1')
    .replace(DAY, (day) => { days.push(day); return ' '; })
    .replace(MARK, (mark) => { marks.push(mark); return ' '; });
  const numbers = [...rest.matchAll(FIGURE)].map(([shown, digits, scale]) => ({ shown: shown.trim(), values: valuesOf(digits, scale) }));
  return { days, marks, numbers };
}

export function figuresHeldBy(packet) {
  const held = { values: new Set(), marks: new Set(), days: new Set() };
  const take = (text) => {
    const { days, marks, numbers } = figuresIn(text);
    days.forEach((day) => held.days.add(day));
    marks.forEach((mark) => held.marks.add(mark));
    numbers.flatMap(({ values }) => values).forEach((value) => held.values.add(value));
  };
  const walk = (value) => {
    if (typeof value === 'number') held.values.add(value);
    else if (typeof value === 'string') take(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value !== null && typeof value === 'object') {
      Object.entries(value).forEach(([key, child]) => {
        take(key);
        walk(child);
      });
    }
  };
  walk(packet);
  return held;
}

const asShare = (value) => Number((value / 100).toFixed(FRACTION_PLACES));

export function figuresNotHeld(text, held) {
  const { days, marks, numbers } = figuresIn(text.replace(SCENE_MENTION, ' '));
  return [
    ...days.filter((day) => !held.days.has(day)),
    ...marks.filter((mark) => !held.marks.has(mark)),
    ...numbers.filter(({ values }) => !values.some((value) => held.values.has(value) || held.values.has(asShare(value)))).map(({ shown }) => shown),
  ];
}

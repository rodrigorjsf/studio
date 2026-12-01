import { foldedText } from './valores.mjs';

const UNITS = [
  'zero', 'um', 'dois', 'tres', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove',
  'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove',
];
const TENS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const HUNDREDS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
const LARGEST_SPOKEN = 999_999_999;

const SAME_SPOKEN_WORD = new Map([
  ['catorze', 'quatorze'], ['uma', 'um'], ['duas', 'dois'],
  ...HUNDREDS.slice(2).map((word) => [word.replace(/os$/, 'as'), word]),
]);

const ABBREVIATIONS = new Map([
  ['km', ['quilometros']], ['kg', ['quilos']], ['%', ['por', 'cento']],
]);

function belowThousand(number) {
  if (number === 100) return ['cem'];
  if (number < 20) return [UNITS[number]];
  if (number < 100) return number % 10 ? [TENS[Math.floor(number / 10)], 'e', UNITS[number % 10]] : [TENS[number / 10]];
  const rest = number % 100;
  return rest ? [HUNDREDS[Math.floor(number / 100)], 'e', ...belowThousand(rest)] : [HUNDREDS[number / 100]];
}

const joinedRest = (rest) => (rest < 100 || rest % 100 === 0 ? ['e', ...belowThousand(rest)] : belowThousand(rest));

function spokenNumber(number) {
  if (number < 1000) return belowThousand(number);
  if (number < 1_000_000) {
    const thousands = Math.floor(number / 1000);
    const rest = number % 1000;
    const head = thousands === 1 ? ['mil'] : [...belowThousand(thousands), 'mil'];
    return rest ? [...head, ...joinedRest(rest)] : head;
  }
  const millions = Math.floor(number / 1_000_000);
  const rest = number % 1_000_000;
  const head = millions === 1 ? ['um', 'milhao'] : [...belowThousand(millions), 'milhoes'];
  if (!rest) return head;
  return rest % 1000 === 0 || rest < 1000 ? [...head, 'e', ...spokenNumber(rest)] : [...head, ...spokenNumber(rest)];
}

const withoutThousandsDots = (text) => text.replace(/\b\d{1,3}(?:\.\d{3})+\b/g, (digits) => digits.replaceAll('.', ''));

function spokenToken(token) {
  if (/^\d+$/.test(token) && Number(token) <= LARGEST_SPOKEN && !(token.length > 1 && token.startsWith('0'))) return spokenNumber(Number(token));
  return ABBREVIATIONS.get(token) ?? [SAME_SPOKEN_WORD.get(token) ?? token];
}

export const spokenWords = (text) => (foldedText(withoutThousandsDots(text)).match(/[\p{L}\p{N}]+|%/gu) ?? [])
  .flatMap(spokenToken);

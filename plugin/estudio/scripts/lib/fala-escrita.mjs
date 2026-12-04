import { FEMININE_OF, LARGEST_SPOKEN, cardinalWords } from './numeros-por-extenso.mjs';
import { foldedText } from './valores.mjs';

const SAME_SPOKEN_WORD = new Map([
  ['catorze', 'quatorze'],
  ...[...FEMININE_OF].map(([masculine, feminine]) => [foldedText(feminine), foldedText(masculine)]),
]);

const ABBREVIATIONS = new Map([
  ['km', ['quilometros']], ['kg', ['quilos']], ['%', ['por', 'cento']],
]);

const withoutThousandsDots = (text) => text.replace(/\b\d{1,3}(?:\.\d{3})+\b/g, (digits) => digits.replaceAll('.', ''));

function spokenToken(token) {
  if (/^\d+$/.test(token) && Number(token) <= LARGEST_SPOKEN && !(token.length > 1 && token.startsWith('0'))) return cardinalWords(Number(token)).map(foldedText);
  return ABBREVIATIONS.get(token) ?? [SAME_SPOKEN_WORD.get(token) ?? token];
}

export const spokenWords = (text) => (foldedText(withoutThousandsDots(text)).match(/[\p{L}\p{N}]+|%/gu) ?? [])
  .flatMap(spokenToken);

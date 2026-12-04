import { normalizedWords } from './valores.mjs';

const SENTENCE_BREAK = /(?<=[.!?…]["”»')’]*)\s+/u;

export const narratedLines = (text) => text.split(/\r?\n/)
  .filter((line) => line.trim() !== '' && !/^\s*#/.test(line))
  .map((line) => line.trim());

export const sentencesOf = (line) => line.split(SENTENCE_BREAK)
  .map((sentence) => sentence.trim())
  .filter((sentence) => normalizedWords(sentence).length > 0);

export const scriptSentences = (text) => narratedLines(text).flatMap(sentencesOf);

const HEADING = /^\s*#+\s*(.*?)\s*#*\s*$/;
export const SCRIPT_WORD = /[\p{L}\p{N}]+/gu;

export const scriptWordsIn = (text) => text.normalize('NFC').match(SCRIPT_WORD) ?? [];

export function beatsOf(text) {
  const beats = [];
  let spoken = 0;
  for (const line of text.split(/\r?\n/)) {
    const heading = HEADING.exec(line);
    if (!heading) spoken += scriptWordsIn(line).length;
    else if (heading[1] !== '') beats.push({ titulo: heading[1], indice: spoken });
  }
  return beats;
}

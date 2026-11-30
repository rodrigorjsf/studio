import { normalizedWords } from './valores.mjs';

const SENTENCE_BREAK = /(?<=[.!?…]["”»')’]*)\s+/u;

export const narratedLines = (text) => text.split(/\r?\n/)
  .filter((line) => line.trim() !== '' && !/^\s*#/.test(line))
  .map((line) => line.trim());

export const sentencesOf = (line) => line.split(SENTENCE_BREAK)
  .map((sentence) => sentence.trim())
  .filter((sentence) => normalizedWords(sentence).length > 0);

export const scriptSentences = (text) => narratedLines(text).flatMap(sentencesOf);

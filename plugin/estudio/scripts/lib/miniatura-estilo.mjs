import path from 'node:path';
import { apostaOf, phraseProblem } from './aposta.mjs';
import { kitOfVideo, thumbnailStyleOf, thumbnailStyleProblems } from './kit.mjs';
import { FOLHA_DE_PUBLICACAO_PEDIDO } from './layout.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { isLine, readJson, sameText } from './valores.mjs';
import { readVideoRecord } from './video.mjs';

const STYLED_FIELDS = ['layout', 'frase'];
const LINES = 2;

export const tidyPhrase = (phrase) => phrase.trim().replace(/\s+/g, ' ').normalize('NFC');

export function linesOf(phrase) {
  const words = phrase.split(' ');
  const firstLine = Math.ceil(words.length / LINES);
  return [words.slice(0, firstLine).join(' '), words.slice(firstLine).join(' ')];
}

function titlesOf(found) {
  const { record } = readVideoRecord(found);
  const sheet = readJson(videoPath(found.dir, FOLHA_DE_PUBLICACAO_PEDIDO));
  const titles = [...(apostaOf(record ?? {})?.titulos ?? []), record?.titulo, ...(Array.isArray(sheet?.titulos) ? sheet.titulos : [])];
  return titles.filter(isLine);
}

function phraseRefusal(found, phrase) {
  if (!isLine(phrase)) return { reason: 'invalid-input', message: 'frase must be one line of text' };
  const problem = phraseProblem(phrase);
  if (problem) return { reason: 'invalid-phrase', message: `frase ${problem}` };
  const title = titlesOf(found).find((candidate) => sameText(candidate, phrase));
  if (title) return { reason: 'phrase-equals-title', titulo: title, message: 'frase must not be equal to a title of the Vídeo: the phrase and the title work together, and a repeat wastes one of them' };
  return null;
}

export function styledRequest(found, input) {
  const style = thumbnailStyleOf(kitOfVideo(found.dir));
  const asked = STYLED_FIELDS.filter((field) => field in input);
  if (!style) return asked.length > 0 ? { refusal: { reason: 'no-thumbnail-style', message: 'the Kit this Vídeo follows has no thumbnail style, so the thumbnail takes no layout and no phrase: it is made with no text' } } : {};
  const missing = STYLED_FIELDS.find((field) => !(field in input));
  if (missing) return { refusal: { reason: 'invalid-input', message: `${missing} is missing: the Kit has a thumbnail style, so the thumbnail is drawn with a ${STYLED_FIELDS.join(' and a ')}` } };
  const errors = thumbnailStyleProblems(style, path.resolve(found.dir, '..', '..'));
  if (errors.length > 0) return { refusal: { reason: 'invalid-style', errors } };
  if (!style.layouts.includes(input.layout)) return { refusal: { reason: 'unknown-layout', layout: input.layout, layouts: style.layouts } };
  const refusal = phraseRefusal(found, input.frase);
  if (refusal) return { refusal };
  const phrase = tidyPhrase(input.frase);
  return { style, layout: input.layout, phrase, lines: linesOf(phrase) };
}

import path from 'node:path';
import { apostaOf, phraseProblem } from './aposta.mjs';
import { kitOfVideo, thumbnailStyleOf, thumbnailStyleProblems } from './kit.mjs';
import { FOLHA_DE_PUBLICACAO_PEDIDO } from './layout.mjs';
import { DETAIL_LAYOUTS, DOCUMENT_LAYOUT, detailOf } from './miniatura-layouts.mjs';
import { layoutHeldByAnother } from './miniaturas-do-video.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { isLine, readJson, sameText } from './valores.mjs';
import { readVideoRecord } from './video.mjs';

const REQUIRED_STYLED_FIELDS = ['layout', 'frase'];
const STYLED_FIELDS = [...REQUIRED_STYLED_FIELDS, 'detalhe'];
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

function layoutRefusal(found, { numero, layout }) {
  const holder = layoutHeldByAnother(found.dir, numero, layout);
  if (!holder) return null;
  return {
    reason: 'layout-already-used',
    layout,
    numero: holder.numero,
    message: `thumbnail ${holder.numero} of this Vídeo already uses ${layout}: the three thumbnails use three different layouts, so YouTube's test compares different ideas`,
  };
}

function detailRefusal({ layout, detalhe }) {
  if (!DETAIL_LAYOUTS.includes(layout)) return detalhe === undefined ? null : { reason: 'invalid-input', message: `detalhe is only for the layouts that circle a detail (${DETAIL_LAYOUTS.join(', ')}), and ${layout} circles none` };
  if (detailOf(detalhe)) return null;
  return { reason: 'invalid-input', message: `detalhe is missing or wrong: ${layout} circles a detail, so detalhe must be {x, y}, each a fraction from 0 to 1 of the picture the viewer sees circled` };
}

function documentRefusal({ layout, origem }) {
  if (layout !== DOCUMENT_LAYOUT || origem === 'arquivo') return null;
  return { reason: 'generated-document', message: 'the document of the documento layout is always a real archive item, recorded in the Registro de licenças: a generated image is no document' };
}

export function styledRequest(found, input) {
  const style = thumbnailStyleOf(kitOfVideo(found.dir));
  const asked = STYLED_FIELDS.filter((field) => field in input);
  if (!style) return asked.length > 0 ? { refusal: { reason: 'no-thumbnail-style', message: 'the Kit this Vídeo follows has no thumbnail style, so the thumbnail takes no layout and no phrase: it is made with no text' } } : {};
  const missing = REQUIRED_STYLED_FIELDS.find((field) => !(field in input));
  if (missing) return { refusal: { reason: 'invalid-input', message: `${missing} is missing: the Kit has a thumbnail style, so the thumbnail is drawn with a ${REQUIRED_STYLED_FIELDS.join(' and a ')}` } };
  const errors = thumbnailStyleProblems(style, path.resolve(found.dir, '..', '..'));
  if (errors.length > 0) return { refusal: { reason: 'invalid-style', errors } };
  if (!style.layouts.includes(input.layout)) return { refusal: { reason: 'unknown-layout', layout: input.layout, layouts: style.layouts } };
  const refusal = layoutRefusal(found, input) ?? detailRefusal(input) ?? documentRefusal(input) ?? phraseRefusal(found, input.frase);
  if (refusal) return { refusal };
  const phrase = tidyPhrase(input.frase);
  return {
    style, layout: input.layout, phrase, lines: linesOf(phrase), detail: detailOf(input.detalhe),
  };
}

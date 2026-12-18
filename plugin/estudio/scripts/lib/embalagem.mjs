import fs from 'node:fs';
import { sha256IfPresent } from '../../mcp/file-hash.mjs';
import { apostaOf, phraseProblem } from './aposta.mjs';
import { readInput } from './creditos.mjs';
import { packagingOf, packagingTextOf, tidyPackagingText } from './embalagem-registro.mjs';
import { BUILDING } from './estado.mjs';
import { packagingTextProblem } from './folha-de-publicacao.mjs';
import { LAYOUT_DA_COLAGEM, kitOfVideo, thumbnailStyleOf } from './kit.mjs';
import {
  EMBALAGEM, ENTREGA, MINIATURAS_POR_VIDEO, miniaturaDoEntrega,
} from './layout.mjs';
import { tidyPhrase } from './miniatura-estilo.mjs';
import { recordedThumbnails } from './miniaturas-do-video.mjs';
import { videoPath } from './narracao-estagio.mjs';
import {
  isLine, isObject, sameText,
} from './valores.mjs';
import {
  findVideo, isShort, readVideoRecord, statusOf,
} from './video.mjs';

const REQUEST_FIELDS = ['titulos', 'resumo', 'tags', 'categoria', 'miniaturas'];
const STYLED_ENTRY_FIELDS = ['numero', 'layout', 'frase', 'cena'];
const PLAIN_ENTRY_FIELDS = ['numero', 'cena'];
const PACKAGING_STATUSES = new Set([...BUILDING, 'Revisão', 'Aprovado']);

const fileOf = (dir, numero) => videoPath(dir, `${ENTREGA}/${miniaturaDoEntrega(numero)}`);

const thumbnailCount = (style) => (style ? Math.min(MINIATURAS_POR_VIDEO, style.layouts.length) : MINIATURAS_POR_VIDEO);

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

const refuse = (reason, extra = {}) => ({ registered: false, reason, ...extra });

const invalid = (message) => refuse('invalid-input', { message });

function entryShapeProblem(entry, fields) {
  if (!isObject(entry)) return `each thumbnail must be an object with ${fields.join(', ')}`;
  const other = Object.keys(entry).find((key) => !fields.includes(key));
  if (other) return `${other} is not a field of a thumbnail (${fields.join(', ')})`;
  const missing = fields.find((key) => !(key in entry));
  if (missing) return `a thumbnail has no ${missing}`;
  return isLine(entry.cena) ? null : `thumbnail ${entry.numero}: cena must be one line of text, the scene in words`;
}

function thumbnailsShapeProblem(miniaturas, style) {
  const count = thumbnailCount(style);
  if (!Array.isArray(miniaturas) || miniaturas.length !== count) return `miniaturas must be ${plural(count, 'thumbnail')}, numbers 1 to ${count}`;
  const fields = style ? STYLED_ENTRY_FIELDS : PLAIN_ENTRY_FIELDS;
  const shape = miniaturas.map((entry) => entryShapeProblem(entry, fields)).find(Boolean);
  if (shape) return shape;
  const numbers = miniaturas.map(({ numero }) => numero).sort((a, b) => a - b);
  return numbers.every((numero, index) => numero === index + 1) ? null : `the thumbnails must be numbers 1 to ${count}, each once`;
}

function styledRefusal(miniaturas, style, titles) {
  const unknown = miniaturas.find(({ layout }) => !style.layouts.includes(layout));
  if (unknown) return refuse('unknown-layout', { numero: unknown.numero, layout: unknown.layout, layouts: style.layouts });
  for (const { numero, frase } of miniaturas) {
    const problem = phraseProblem(frase);
    if (problem) return refuse('invalid-phrase', { numero, message: `frase ${problem}` });
    const title = titles.find((candidate) => sameText(candidate, frase));
    if (title) return refuse('phrase-equals-title', { numero, titulo: title, message: 'frase must not be equal to a title of the Vídeo: the phrase and the title work together, and a repeat wastes one of them' });
  }
  const layouts = miniaturas.map(({ layout }) => layout);
  const repeated = miniaturas.find(({ layout }, index) => layouts.indexOf(layout) !== index);
  if (repeated) return refuse('layout-already-used', { numero: repeated.numero, layout: repeated.layout, message: 'the thumbnails use different layouts, so YouTube\'s test compares different ideas' });
  if (style.layouts.includes(LAYOUT_DA_COLAGEM) && !layouts.includes(LAYOUT_DA_COLAGEM)) {
    return refuse('collage-missing', { layouts, message: `the Kit has the collage she approved, and one of the thumbnails must be drawn with it: use the layout ${LAYOUT_DA_COLAGEM}` });
  }
  return null;
}

const tidyEntry = (entry, style) => ({
  numero: entry.numero,
  ...(style && { layout: entry.layout, frase: tidyPhrase(entry.frase) }),
  cena: entry.cena.trim(),
});

const sameEntry = (first, second) => first.layout === second.layout && first.frase === second.frase && first.cena === second.cena;

function refazerMarkers(dir, previous, entries) {
  const markers = {};
  for (const entry of entries) {
    const hash = sha256IfPresent(fileOf(dir, entry.numero));
    const before = previous?.miniaturas.find(({ numero }) => numero === entry.numero);
    const changed = before !== undefined && !sameEntry(before, entry);
    if (hash !== null && (changed || previous?.refazer?.[entry.numero] === hash)) markers[entry.numero] = hash;
  }
  return markers;
}

function situationOf({
  dir, entry, packaging, recorded,
}) {
  const hash = sha256IfPresent(fileOf(dir, entry.numero));
  if (hash === null) return 'a-fazer';
  if (packaging.refazer?.[entry.numero] === hash) return 'refazer';
  if (recorded === null) return 'feita';
  const made = recorded.get(entry.numero);
  return made && made.layout === entry.layout && sameText(made.frase, entry.frase) ? 'feita' : 'refazer';
}

function thumbnailSituations(dir, packaging) {
  const styled = thumbnailStyleOf(kitOfVideo(dir)) !== null;
  const recorded = styled ? new Map(recordedThumbnails(dir).map((entry) => [entry.numero, entry])) : null;
  return packaging.miniaturas.map((entry) => ({ ...entry, situacao: situationOf({ dir, entry, packaging, recorded }) }));
}

function packagingRefusal(found, record) {
  if (found.tipo !== 'narrado') return refuse('not-narrado');
  if (isShort(record)) return refuse('not-long-video', { videoLongo: record.videoLongo });
  const status = statusOf(record);
  if (!PACKAGING_STATUSES.has(status)) return refuse('not-building', { status, message: 'the packaging is made while the edit is built, reviewed and approved, before the Entrega' });
  if (record.nivel === 2 && !record.custoAprovadoEm) return refuse('no-cost-approval', { message: 'the packaging starts after the cost Gate: aprovar-custo has not recorded her yes to the cost yet' });
  return null;
}

export function registrarEmbalagem(folder, projetoNome, videoNome, requestText) {
  const { input, problem } = readInput(requestText, REQUEST_FIELDS, REQUEST_FIELDS);
  const textProblem = problem ?? packagingTextProblem(input);
  if (textProblem) return invalid(textProblem);
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { registered: false, ...found.refusal };
  const { projeto, video, dir } = found;
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { registered: false, ...refusal };
  const context = { projeto, video };
  const blocked = packagingRefusal(found, record);
  if (blocked) return { ...blocked, ...context };
  const style = thumbnailStyleOf(kitOfVideo(dir));
  const shape = thumbnailsShapeProblem(input.miniaturas, style);
  if (shape) return { ...invalid(shape), ...context };
  const miniaturas = input.miniaturas.map((entry) => tidyEntry(entry, style)).sort((a, b) => a.numero - b.numero);
  const text = tidyPackagingText(input);
  const titles = [...text.titulos, ...(apostaOf(record)?.titulos ?? []), record.titulo].filter(isLine);
  const styledProblem = style ? styledRefusal(miniaturas, style, titles) : null;
  if (styledProblem) return { ...styledProblem, ...context };
  const packaging = { ...text, miniaturas, refazer: refazerMarkers(dir, packagingOf(dir), miniaturas) };
  fs.writeFileSync(videoPath(dir, EMBALAGEM), `${JSON.stringify(packaging, null, 2)}\n`);
  return {
    registered: true, ...context, arquivo: EMBALAGEM, miniaturas: thumbnailSituations(dir, packaging),
  };
}

export function embalagem(folder, projetoNome, videoNome) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { found: false, ...found.refusal };
  const { projeto, video, dir } = found;
  const packaging = packagingOf(dir);
  if (!packaging) return { found: false, reason: 'no-embalagem', projeto, video };
  return {
    found: true, projeto, video, embalagem: packagingTextOf(packaging), miniaturas: thumbnailSituations(dir, packaging),
  };
}

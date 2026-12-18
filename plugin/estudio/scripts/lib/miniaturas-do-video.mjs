import fs from 'node:fs';
import path from 'node:path';
import { sha256IfPresent } from '../../mcp/file-hash.mjs';
import {
  LAYOUT_DA_COLAGEM, LAYOUTS_DE_MINIATURA, kitOfVideo, thumbnailStyleOf,
} from './kit.mjs';
import {
  ENTREGA, MINIATURAS_POR_VIDEO, MINIATURAS_REGISTRO, miniaturaDoEntrega,
} from './layout.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { isObject, readJson } from './valores.mjs';

const fileOf = (dir, numero) => videoPath(dir, `${ENTREGA}/${miniaturaDoEntrega(numero)}`);

const isFile = (file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile() === true;

const holdsItsFile = (dir) => ({ numero, layout, hash }) => Number.isInteger(numero) && typeof layout === 'string' && sha256IfPresent(fileOf(dir, numero)) === hash;

export function recordedThumbnails(dir) {
  const record = readJson(videoPath(dir, MINIATURAS_REGISTRO));
  const entries = Array.isArray(record?.miniaturas) ? record.miniaturas.filter(isObject) : [];
  return entries.filter(holdsItsFile(dir));
}

export const layoutHeldByAnother = (dir, numero, layout) => recordedThumbnails(dir).find((entry) => entry.layout === layout && entry.numero !== numero) ?? null;

export function recordThumbnail(dir, { numero, layout, frase }) {
  const others = recordedThumbnails(dir).filter((entry) => entry.numero !== numero);
  const entry = {
    numero, layout, frase, arquivo: `${ENTREGA}/${miniaturaDoEntrega(numero)}`, hash: sha256IfPresent(fileOf(dir, numero)),
  };
  const file = videoPath(dir, MINIATURAS_REGISTRO);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ miniaturas: [...others, entry].sort((a, b) => a.numero - b.numero) }, null, 2)}\n`);
}

function planRefusal(reason, extra) {
  return { refusal: { reason, extra } };
}

export function layoutPlanOf(dir, style) {
  const count = Math.min(MINIATURAS_POR_VIDEO, style.layouts.length);
  const numbers = Array.from({ length: count }, (_, index) => index + 1);
  const recorded = recordedThumbnails(dir).filter(({ numero }) => numbers.includes(numero)).sort((a, b) => a.numero - b.numero);
  const layouts = recorded.map(({ layout }) => layout);
  if (style.layouts.includes(LAYOUT_DA_COLAGEM) && !layouts.includes(LAYOUT_DA_COLAGEM)) {
    return planRefusal('collage-missing', { layouts, message: `the Kit has the collage she approved, and one of the Vídeo's ${count} thumbnails must be drawn with it: make one with the layout ${LAYOUT_DA_COLAGEM}` });
  }
  const unrecorded = numbers.filter((numero) => isFile(fileOf(dir, numero)) && !recorded.some((entry) => entry.numero === numero));
  if (unrecorded.length > 0) {
    return planRefusal('thumbnail-layout-unrecorded', { miniaturas: unrecorded, message: 'the Kit has a thumbnail style, so each thumbnail is made by the miniatura command with a layout, which records it: make these again' });
  }
  const repeated = [...new Set(layouts.filter((layout, index) => layouts.indexOf(layout) !== index))];
  if (repeated.length > 0) return planRefusal('thumbnail-layouts-repeated', { layouts: repeated, message: 'the thumbnails use three different layouts, so YouTube\'s test compares different ideas: make one of the repeated ones again with a layout the others do not use' });
  const missingLayouts = style.layouts.length < MINIATURAS_POR_VIDEO ? LAYOUTS_DE_MINIATURA.filter((layout) => !style.layouts.includes(layout)) : [];
  return { numbers, recorded, missingLayouts };
}

export function thumbnailLayoutProblem(dir) {
  const style = thumbnailStyleOf(kitOfVideo(dir));
  if (!style) return null;
  const { refusal } = layoutPlanOf(dir, style);
  return refusal ? { reason: refusal.reason, ...refusal.extra } : null;
}

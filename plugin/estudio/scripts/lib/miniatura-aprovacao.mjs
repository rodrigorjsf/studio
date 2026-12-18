import fs from 'node:fs';
import path from 'node:path';
import { jsonDigestOf, sha256IfPresent } from '../../mcp/file-hash.mjs';
import { thumbnailStyleOf } from './kit.mjs';
import { EXEMPLOS_DE_MINIATURA, EXEMPLOS_DE_MINIATURA_REGISTRO } from './layout.mjs';
import { isCollage } from './miniatura-layouts.mjs';
import { isObject, readJson } from './valores.mjs';

const sortedKeys = (value) => {
  if (Array.isArray(value)) return value.map(sortedKeys);
  if (!isObject(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortedKeys(value[key])]));
};

export const exampleFileOf = (projetoDir, layout) => path.join(projetoDir, EXEMPLOS_DE_MINIATURA, `${layout}.jpg`);

export function styleDigest(style, projetoDir) {
  const { layouts, ...lookOfTheStyle } = style;
  const fontFile = style.fonte?.arquivo ? sha256IfPresent(path.join(projetoDir, ...style.fonte.arquivo.split('/'))) : null;
  return jsonDigestOf({ estilo: sortedKeys(lookOfTheStyle), fontFile });
}

export function readExamples(projetoDir) {
  const record = readJson(path.join(projetoDir, ...EXEMPLOS_DE_MINIATURA_REGISTRO.split('/')));
  return isObject(record?.exemplos) ? record.exemplos : {};
}

export function writeExamples(projetoDir, exemplos) {
  const file = path.join(projetoDir, ...EXEMPLOS_DE_MINIATURA_REGISTRO.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ exemplos }, null, 2)}\n`);
}

export function exampleProblem(projetoDir, layout, style) {
  const entry = readExamples(projetoDir)[layout];
  if (!isObject(entry) || sha256IfPresent(exampleFileOf(projetoDir, layout)) !== entry.hash) return 'no-example';
  return entry.estilo === styleDigest(style, projetoDir) ? null : 'stale-example';
}

export const isApproved = (projetoDir, layout, style) => {
  const entry = readExamples(projetoDir)[layout];
  return typeof entry?.aprovadoEm === 'string' && exampleProblem(projetoDir, layout, style) === null;
};

export function layoutsWithoutApproval(projetoDir, kitBefore, kitAfter) {
  const style = thumbnailStyleOf(kitAfter);
  if (!style) return [];
  const had = thumbnailStyleOf(kitBefore)?.layouts ?? [];
  return style.layouts.filter((layout) => !isCollage(layout) && !had.includes(layout) && !isApproved(projetoDir, layout, style));
}

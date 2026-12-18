import { EMBALAGEM } from './layout.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { isObject, readJson } from './valores.mjs';

const TEXT_FIELDS = ['titulos', 'resumo', 'tags', 'categoria'];

export function packagingOf(dir) {
  const packaging = readJson(videoPath(dir, EMBALAGEM));
  return isObject(packaging) && Array.isArray(packaging.titulos) && Array.isArray(packaging.miniaturas) ? packaging : null;
}

export const packagingTextOf = (packaging) => Object.fromEntries(TEXT_FIELDS.map((field) => [field, packaging[field]]));

export const tidyPackagingText = ({
  titulos, resumo, tags, categoria,
}) => ({
  titulos: titulos.map((title) => title.trim()), resumo: resumo.trim(), tags: tags.map((tag) => tag.trim()), categoria,
});

export const samePackagingText = (first, second) => TEXT_FIELDS.every((field) => JSON.stringify(first[field]) === JSON.stringify(second[field]));

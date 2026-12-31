import fs from 'node:fs';
import { parseFrontmatter } from './frontmatter.mjs';
import { DEFAULT_TIPO, TIPOS } from './perspectiva.mjs';

export { DEFAULT_TIPO, TIPOS };

export const tipoProblem = (value) => (TIPOS.includes(value) ? null : `must be one of: ${TIPOS.join(', ')}`);

export const declaredTipo = (frontmatter) => frontmatter?.tipo ?? DEFAULT_TIPO;

export function briefingTipo(file) {
  try {
    const value = declaredTipo(parseFrontmatter(fs.readFileSync(file, 'utf8')));
    return tipoProblem(value) ? null : value;
  } catch {
    return null;
  }
}

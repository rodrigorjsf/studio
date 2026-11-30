import fs from 'node:fs';
import { parseFrontmatter } from './frontmatter.mjs';

export const TIPOS = ['gravado', 'narrado'];
export const TIPO_PADRAO = 'gravado';

export const tipoProblem = (value) => (TIPOS.includes(value) ? null : `must be one of: ${TIPOS.join(', ')}`);

export function tipoDoBriefing(file) {
  try {
    const { tipo } = parseFrontmatter(fs.readFileSync(file, 'utf8'));
    const value = tipo ?? TIPO_PADRAO;
    return tipoProblem(value) ? null : value;
  } catch {
    return null;
  }
}

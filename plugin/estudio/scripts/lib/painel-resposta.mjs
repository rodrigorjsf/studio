import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter, replaceFrontmatter } from './frontmatter.mjs';
import { PERFIL } from './layout.mjs';
import { PAINEL_ANSWERS, choiceOf } from './perfil.mjs';

export function registrarPainel(folder, answer) {
  const painel = choiceOf(PAINEL_ANSWERS, answer);
  if (!painel) return { recorded: false, reason: 'invalid-answer', message: `the answer must be one of: ${PAINEL_ANSWERS.join(', ')}` };
  const file = path.join(folder, PERFIL);
  if (!fs.existsSync(file)) return { recorded: false, reason: 'no-perfil' };
  const text = fs.readFileSync(file, 'utf8');
  let data;
  try {
    data = parseFrontmatter(text);
  } catch (error) {
    return { recorded: false, reason: 'invalid-perfil', message: error.message };
  }
  fs.writeFileSync(file, replaceFrontmatter(text, { ...data, painel }));
  return { recorded: true, painel };
}

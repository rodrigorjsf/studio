// The two answers of the Perfil the Diretor records by command, outside the Perfil Grilling: whether
// she wants the Painel, and whether the studio may free the disk by itself after each publication.
import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter, replaceFrontmatter } from './frontmatter.mjs';
import { PERFIL } from './layout.mjs';
import { LIMPEZA_ANSWERS, PAINEL_ANSWERS, choiceOf } from './perfil.mjs';

function recordAnswer(folder, key, options, answer) {
  const chosen = choiceOf(options, answer);
  if (!chosen) return { recorded: false, reason: 'invalid-answer', message: `the answer must be one of: ${options.join(', ')}` };
  const file = path.join(folder, PERFIL);
  if (!fs.existsSync(file)) return { recorded: false, reason: 'no-perfil' };
  const text = fs.readFileSync(file, 'utf8');
  let data;
  try {
    data = parseFrontmatter(text);
  } catch (error) {
    return { recorded: false, reason: 'invalid-perfil', message: error.message };
  }
  fs.writeFileSync(file, replaceFrontmatter(text, { ...data, [key]: chosen }));
  return { recorded: true, [key]: chosen };
}

export const registrarPainel = (folder, answer) => recordAnswer(folder, 'painel', PAINEL_ANSWERS, answer);
export const registrarLimpeza = (folder, answer) => recordAnswer(folder, 'limpeza', LIMPEZA_ANSWERS, answer);

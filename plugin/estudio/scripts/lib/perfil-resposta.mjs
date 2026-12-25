// The two answers of the Perfil the Diretor records by command, outside the Perfil Grilling: whether
// she wants the Painel, and whether the studio may free the disk by itself after each publication.
import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter, replaceFrontmatter } from './frontmatter.mjs';
import { PERFIL } from './layout.mjs';
import {
  LIMPEZA_ANSWERS, LIMPEZA_AUTOMATICA, PAINEL_ANSWERS, choiceOf,
} from './perfil.mjs';
import { isIsoDate, nowOf } from './valores.mjs';

// `answered` turns the Perfil's data into the data with her answer in it.
function recordAnswer(folder, key, options, answer, answered = (data, chosen) => ({ ...data, [key]: chosen })) {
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
  fs.writeFileSync(file, replaceFrontmatter(text, answered(data, chosen)));
  return { recorded: true, [key]: chosen };
}

// Her standing yes covers what she publishes from the day she gave it, so the day is kept with it, and
// saying it again does not move it.
function withCleanupAnswer({ 'limpeza-desde': before, ...data }, chosen) {
  if (chosen !== LIMPEZA_AUTOMATICA) return { ...data, limpeza: chosen };
  const isStanding = choiceOf(LIMPEZA_ANSWERS, data.limpeza) === LIMPEZA_AUTOMATICA && isIsoDate(before);
  return { ...data, limpeza: chosen, 'limpeza-desde': isStanding ? before : nowOf().toISOString() };
}

export const registrarPainel = (folder, answer) => recordAnswer(folder, 'painel', PAINEL_ANSWERS, answer);
export const registrarLimpeza = (folder, answer) => recordAnswer(folder, 'limpeza', LIMPEZA_ANSWERS, answer, withCleanupAnswer);

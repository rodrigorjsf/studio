import fs from 'node:fs';
import { readInput } from './creditos.mjs';
import { MUDANCAS_DE_EMBALAGEM } from './layout.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { isDay, isObject, readJson } from './valores.mjs';
import { findVideo, readVideoRecord } from './video.mjs';

export const CHANGE_KINDS = ['titulo', 'miniatura'];

const SCHEMA_VERSION = 1;
const INPUT_FIELDS = ['mudou', 'em', 'remover'];
const REQUIRED_FIELDS = ['mudou', 'em'];

const refuse = (reason, extra = {}) => ({ recorded: false, reason, ...extra });

const isChange = (entry) => isObject(entry) && CHANGE_KINDS.includes(entry.mudou) && isDay(entry.em);

const byDayThenKind = (a, b) => a.em.localeCompare(b.em) || a.mudou.localeCompare(b.mudou);

const isSame = (a, b) => a.mudou === b.mudou && a.em === b.em;

export function changesOf(dir) {
  const stored = readJson(videoPath(dir, MUDANCAS_DE_EMBALAGEM));
  const held = isObject(stored) && Array.isArray(stored.mudancas) ? stored.mudancas : [];
  return held.filter(isChange).map(({ mudou, em }) => ({ mudou, em })).sort(byDayThenKind);
}

function inputProblem(input) {
  if (!CHANGE_KINDS.includes(input.mudou)) return `mudou must be one of ${CHANGE_KINDS.join(', ')}`;
  if (!isDay(input.em)) return 'em must be a day (YYYY-MM-DD), the day she changed it';
  return 'remover' in input && input.remover !== true ? 'remover must be true' : null;
}

function videoRefusal(found, record) {
  if (found.tipo !== 'narrado') return refuse('not-narrado');
  return record.url == null ? refuse('not-published', { message: 'a title or a thumbnail is changed on a Vídeo she already published: record its link first' }) : null;
}

export function registrarMudanca(folder, projetoNome, videoNome, inputText) {
  const { input, problem } = readInput(inputText, INPUT_FIELDS, REQUIRED_FIELDS);
  const invalid = problem ?? inputProblem(input);
  if (invalid) return refuse('invalid-input', { message: invalid });
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return refuse(found.refusal.reason, found.refusal);
  const { projeto, video, dir } = found;
  const { record, refusal: unreadable } = readVideoRecord(found);
  if (unreadable) return refuse(unreadable.reason, unreadable);
  const blocked = videoRefusal(found, record);
  if (blocked) return { ...blocked, projeto, video };

  const change = { mudou: input.mudou, em: input.em };
  const held = changesOf(dir);
  if (input.remover === true && !held.some((other) => isSame(other, change))) return refuse('unknown-change', { projeto, video, mudancas: held });
  const mudancas = (input.remover === true ? held.filter((other) => !isSame(other, change)) : [...held.filter((other) => !isSame(other, change)), change]).sort(byDayThenKind);
  const file = videoPath(dir, MUDANCAS_DE_EMBALAGEM);
  if (mudancas.length === 0) fs.rmSync(file, { force: true });
  else fs.writeFileSync(file, `${JSON.stringify({ schemaVersion: SCHEMA_VERSION, mudancas }, null, 2)}\n`);
  return {
    recorded: true,
    projeto,
    video,
    mudancas,
    message: 'The date is recorded. Read historico: the days before and after it are shown side by side under alcance.antesEDepois, with no cause claimed. Say the numbers of each side and which days are missing, and never that the change made the difference.',
  };
}

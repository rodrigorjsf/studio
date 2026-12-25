// What `limpar-publicado` wrote in a Vídeo's `limpeza.json`, for the commands that compare a file
// by its bytes: a file deleted after the publication is still known by the hash it had.
import fs from 'node:fs';
import path from 'node:path';
import { sha256IfPresent } from '../../mcp/file-hash.mjs';
import { LIMPEZA } from './layout.mjs';
import { isObject, readJson } from './valores.mjs';

const listOf = (value) => (Array.isArray(value) ? value.filter(isObject) : []);
const fileOf = (dir, relative) => path.join(dir, ...relative.split('/'));

// {limpezas}, or {problem} when the record is there and damaged, so a new entry never erases the old ones.
export function readCleanings(dir) {
  const file = path.join(dir, LIMPEZA);
  if (!fs.existsSync(file)) return { limpezas: [] };
  const saved = readJson(file);
  return Array.isArray(saved?.limpezas) && saved.limpezas.every(isObject)
    ? { limpezas: saved.limpezas }
    : { limpezas: [], problem: `${LIMPEZA} is not a list of cleanups` };
}

const recordedFilesOf = (dir) => readCleanings(dir).limpezas
  .flatMap(({ arquivos }) => listOf(arquivos))
  .filter(({ arquivo }) => typeof arquivo === 'string');

const isGone = (dir) => ({ arquivo }) => !fs.existsSync(fileOf(dir, arquivo));

export const cleanedNamesIn = (dir, folder) => [...new Set(recordedFilesOf(dir)
  .filter(({ arquivo }) => path.posix.dirname(arquivo) === folder)
  .filter(isGone(dir))
  .map(({ arquivo }) => path.posix.basename(arquivo)))];

// Whether a cleanup deleted this file: it was made, and its absence is no damage.
export const wasCleaned = (dir, relative) => recordedFilesOf(dir)
  .some((recorded) => recorded.arquivo === relative.normalize('NFC') && isGone(dir)(recorded));

export const cleanedStagesOf = (dir) => [...new Set(readCleanings(dir).limpezas
  .filter(({ arquivos }) => listOf(arquivos).length > 0)
  .flatMap(({ etapas }) => (Array.isArray(etapas) ? etapas : [])))];

export function cleanedHashOf(dir, relative) {
  const wanted = relative.normalize('NFC');
  const recorded = recordedFilesOf(dir).findLast(({ arquivo, sha256 }) => arquivo === wanted && typeof sha256 === 'string');
  return recorded && isGone(dir)(recorded) ? recorded.sha256 : null;
}

export const hashEvenCleaned = (dir, relative) => sha256IfPresent(fileOf(dir, relative)) ?? cleanedHashOf(dir, relative);

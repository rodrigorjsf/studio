import fs from 'node:fs';
import path from 'node:path';
import { PACOTE, PROVA } from '../scripts/lib/layout.mjs';
import { sha256Of } from './file-hash.mjs';
import { writeAtomically } from './outputs.mjs';

export const SECOND_OPINION = 'second-opinion';

export const isPacote = (record) => Array.isArray(record?.checks) && typeof record.sha256 === 'string';

export function locateRender(dir, renderPath) {
  const file = path.resolve(dir, renderPath);
  const relative = path.relative(dir, file).split(path.sep).join('/');
  if (relative.startsWith('..') || path.isAbsolute(relative)) return { reason: 'render-outside-video', file };
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return { reason: 'no-render', file };
  return { file, relative };
}

export const pacoteFolderOf = (renderRelative) => path.posix.join(path.posix.dirname(renderRelative), PROVA, path.posix.basename(renderRelative)).normalize('NFC');

function readPacoteFile(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}

export function loadCurrentPacote(dir, located) {
  const pacoteRelative = path.posix.join(pacoteFolderOf(located.relative), PACOTE);
  const pacoteFile = path.join(dir, ...pacoteRelative.split('/'));
  if (!fs.existsSync(pacoteFile)) return { reason: 'no-prova', pacoteRelative };
  const pacote = readPacoteFile(pacoteFile);
  if (!isPacote(pacote)) return { reason: 'invalid-pacote', pacoteRelative };
  const sha256 = sha256Of(located.file);
  if (pacote.sha256 !== sha256) return { reason: 'prova-stale', pacoteRelative };
  return {
    pacote, pacoteFile, pacoteRelative, sha256,
  };
}

export const verdictOf = (checks) => {
  if (checks.some((entry) => entry.status === 'failed')) return 'reprovado';
  return checks.some((entry) => entry.status === 'inconclusive') ? 'inconclusivo' : 'aprovado';
};

export function withSecondOpinion(record, entry) {
  const checks = [...(record.checks ?? []).filter((own) => own.check !== SECOND_OPINION), entry];
  return { ...record, checks, veredito: verdictOf(checks) };
}

export function recordSecondOpinion(loaded, entry) {
  const next = withSecondOpinion(loaded.pacote, entry);
  writeAtomically(loaded.pacoteFile, `${JSON.stringify(next, null, 2)}\n`, 'the second opinion');
  return next;
}

export const findingsText = (summary, findings) => [summary, ...findings.map(({ at, message }) => (at ? `${at} ${message}` : message))].join(' ');

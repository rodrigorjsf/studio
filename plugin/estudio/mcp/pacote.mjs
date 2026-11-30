import fs from 'node:fs';
import path from 'node:path';

export const SECOND_OPINION = 'second-opinion';

export const isPacote = (record) => Array.isArray(record?.checks) && typeof record.sha256 === 'string';

export function locateRender(dir, renderPath) {
  const file = path.resolve(dir, renderPath);
  const relative = path.relative(dir, file).split(path.sep).join('/');
  if (relative.startsWith('..') || path.isAbsolute(relative)) return { reason: 'render-outside-video', file };
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return { reason: 'no-render', file };
  return { file, relative };
}

export const verdictOf = (checks) => {
  if (checks.some((entry) => entry.status === 'failed')) return 'reprovado';
  return checks.some((entry) => entry.status === 'inconclusive') ? 'inconclusivo' : 'aprovado';
};

export function withSecondOpinion(record, entry) {
  const checks = [...(record.checks ?? []).filter((own) => own.check !== SECOND_OPINION), entry];
  return { ...record, checks, veredito: verdictOf(checks) };
}

export const findingsText = (summary, findings) => [summary, ...findings.map(({ at, message }) => (at ? `${at} ${message}` : message))].join(' ');

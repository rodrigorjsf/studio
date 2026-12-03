import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { writeAtomically } from '../../mcp/outputs.mjs';
import { nfc } from './estado.mjs';
import { PACOTE, PROVA } from './layout.mjs';
import { nowOf, readJson } from './valores.mjs';

export const SECOND_OPINION = 'second-opinion';

const SCHEMA_VERSION = 1;
const STATUS_FAILED = 'failed';
const PROVA_SEARCH_DEPTH = 2;

const isPacote = (record) => Array.isArray(record?.checks) && typeof record.sha256 === 'string';

const relativeInVideo = (dir, file) => path.relative(dir, file).split(path.sep).join('/');

export const insideVideo = (...parts) => nfc(path.posix.join(...parts));

export const inconclusive = (check, message) => ({ check, status: 'inconclusive', message });

export const checksWithStatus = (checks, status) => (checks ?? [])
  .filter((entry) => entry.status === status)
  .map(({ check, message }) => ({ check, message }));

export function locateRender(dir, renderPath) {
  const file = path.resolve(dir, renderPath);
  const relative = relativeInVideo(dir, file);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return { reason: 'render-outside-video', file };
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return { reason: 'no-render', file };
  return { file, relative };
}

export const pacoteFolderOf = (renderRelative) => nfc(path.posix.join(path.posix.dirname(renderRelative), PROVA, path.posix.basename(renderRelative)));

export const verdictOf = (checks) => {
  if (checks.some((entry) => entry.status === STATUS_FAILED)) return 'reprovado';
  return checks.some((entry) => entry.status === 'inconclusive') ? 'inconclusivo' : 'aprovado';
};

export function rendersIn(dir, folderRelative) {
  return fs.readdirSync(path.join(dir, ...folderRelative.split('/')))
    .filter((name) => path.extname(name).toLowerCase() === '.mp4')
    .map(nfc)
    .sort();
}

function provaFoldersIn(dir) {
  const found = [];
  const visit = (folder, depth) => {
    const own = path.join(folder, PROVA);
    if (fs.statSync(own, { throwIfNoEntry: false })?.isDirectory()) found.push(own);
    if (depth === 0) return;
    fs.readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== PROVA)
      .forEach((entry) => visit(path.join(folder, entry.name), depth - 1));
  };
  visit(dir, PROVA_SEARCH_DEPTH);
  return found;
}

const pacotesOf = (dir) => provaFoldersIn(dir).flatMap((provaFolder) => fs.readdirSync(provaFolder, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => path.join(provaFolder, entry.name, PACOTE))
  .filter((file) => fs.existsSync(file))
  .map((file) => ({ file, record: readJson(file) }))
  .filter(({ record }) => isPacote(record)));

function pacoteCarriedBy(dir, sha256) {
  const [latest] = pacotesOf(dir)
    .filter(({ record }) => record.sha256 === sha256)
    .sort((first, second) => String(second.record.geradoEm).localeCompare(String(first.record.geradoEm)) || first.file.localeCompare(second.file));
  if (!latest) return null;
  return {
    pacote: latest.record,
    pacoteFile: latest.file,
    pacoteRelative: nfc(relativeInVideo(dir, latest.file)),
  };
}

export function loadCurrentPacote(dir, located) {
  const pacoteRelative = path.posix.join(pacoteFolderOf(located.relative), PACOTE);
  const pacoteFile = path.join(dir, ...pacoteRelative.split('/'));
  const exists = fs.existsSync(pacoteFile);
  const own = exists ? readJson(pacoteFile) : undefined;
  if (exists && !isPacote(own)) return { reason: 'invalid-pacote', pacoteRelative };
  const sha256 = sha256Of(located.file);
  if (own?.sha256 === sha256) {
    return {
      pacote: own, pacoteFile, pacoteRelative, sha256,
    };
  }
  const carried = pacoteCarriedBy(dir, sha256);
  if (carried) return { ...carried, sha256, inherited: true };
  return { reason: exists ? 'prova-stale' : 'no-prova', pacoteRelative };
}

const checksOf = (loaded, status) => loaded.flatMap(({ name, pacote }) => checksWithStatus(pacote.checks, status).map((entry) => ({ render: name, ...entry })));

export function provaProblem(dir, folderRelative, renderNames) {
  const loaded = renderNames.map((name) => {
    const relative = insideVideo(folderRelative, name);
    return { name, ...loadCurrentPacote(dir, { file: path.join(dir, ...relative.split('/')), relative }) };
  });
  const invalid = loaded.find(({ reason }) => reason === 'invalid-pacote');
  if (invalid) return { reason: 'invalid-pacote', pacote: invalid.pacoteRelative };
  const withoutPacote = loaded.filter(({ reason }) => reason === 'no-prova').map(({ name }) => name);
  if (loaded.length === 0 || withoutPacote.length > 0) return { reason: 'no-prova', renders: withoutPacote };
  const changed = loaded.filter(({ reason }) => reason === 'prova-stale').map(({ name }) => name);
  if (changed.length > 0) return { reason: 'prova-stale', renders: changed };
  const problemas = checksOf(loaded.filter(({ pacote }) => pacote.veredito === 'reprovado'), STATUS_FAILED);
  if (problemas.length > 0) return { reason: 'prova-failed', problemas };
  return {
    inconclusivos: checksOf(loaded, 'inconclusive'),
    herdados: loaded.filter(({ inherited }) => inherited)
      .map(({ name, pacote, pacoteRelative }) => ({ arquivo: name, de: pacote.render, pacote: pacoteRelative })),
  };
}

function keptSecondOpinion(file, sha256) {
  const earlier = readJson(file);
  return earlier?.sha256 === sha256 ? (earlier.checks ?? []).filter((entry) => entry.check === SECOND_OPINION) : [];
}

export function writePacote({
  dir, tipo, renderFile, renderRelative, media, ran,
}) {
  const file = path.join(dir, ...pacoteFolderOf(renderRelative).split('/'), PACOTE);
  const sha256 = sha256Of(renderFile);
  const checks = [...ran.checks, ...keptSecondOpinion(file, sha256)];
  const pacote = {
    schemaVersion: SCHEMA_VERSION,
    tipo,
    render: nfc(renderRelative),
    sha256,
    geradoEm: nowOf().toISOString(),
    veredito: verdictOf(checks),
    checks,
    medidas: { duracao: media?.duracao ?? null, largura: media?.largura ?? null, altura: media?.altura ?? null, ...(ran.audio ?? {}) },
    folhaDeContato: ran.folhaDeContato,
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(pacote, null, 2)}\n`);
  return pacote;
}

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

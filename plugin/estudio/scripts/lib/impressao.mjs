import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { decisionFile, versions } from './estado.mjs';
import { kitFileOfVideo, kitOfVideo } from './kit.mjs';
import { IMPRESSAO_DA_EDICAO, KIT_ASSETS, REVISAO } from './layout.mjs';
import { findVideo, readVideoRecord } from './video.mjs';
import { isObject, nowOf, readJson } from './valores.mjs';

export const COMPOSITION_ID = /^[\p{L}\p{N}-]+$/u;
export const VERSION_NAME = /^v\d{2,}$/;
export const matches = (pattern, value) => typeof value === 'string' && pattern.test(value);
export const formatName = (formato) => formato.replace(':', 'x');
export const renderFileOf = (folderName, video, formato) => `${folderName}/${video} ${formatName(formato)}.mp4`;

const SCHEMA_VERSION = 1;
const PARTS = ['composicao', 'props', 'kit', 'fontes', 'ativos'];
const ROOT_FILE = 'src/Root.tsx';
const CONFIG_FILES = ['package.json', 'remotion.config.ts'];
const VIDEO_ASSET_FOLDERS = ['prints', 'gerados', 'higgsedit'];
const COMPOSITION_TAG = '<Composition';

const digestOf = (entries) => crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex');
const isFile = (file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile() === true;
const absolute = (root, relative) => path.join(root, ...relative.split('/'));
const staysInside = (relative) => typeof relative === 'string' && relative !== '' && !path.isAbsolute(relative) && !relative.includes('\\') && !relative.split('/').includes('..');

function filesUnder(root, relativeFolder) {
  const folder = absolute(root, relativeFolder);
  if (!fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) return [];
  return fs.readdirSync(folder, { withFileTypes: true })
    .flatMap((entry) => {
      const relative = `${relativeFolder}/${entry.name}`;
      if (entry.isDirectory()) return filesUnder(root, relative);
      return entry.isFile() ? [relative] : [];
    })
    .sort();
}

const hashedFile = (root, relative) => [relative, staysInside(relative) && isFile(absolute(root, relative)) ? sha256Of(absolute(root, relative)) : null];

const belongsToAnotherVideo = (file, composition) => {
  const [, folder, name, ...inside] = file.split('/');
  return folder === 'videos' && inside.length > 0 && name !== composition;
};

function compositionPart(estudio, composition) {
  const sources = filesUnder(estudio, 'src').filter((file) => file !== ROOT_FILE && !belongsToAnotherVideo(file, composition));
  const configs = CONFIG_FILES.filter((file) => isFile(absolute(estudio, file)));
  return digestOf([composition, ...[...sources, ...configs].map((file) => hashedFile(estudio, file))]);
}

function elementAround(text, index) {
  const start = text.lastIndexOf(COMPOSITION_TAG, index);
  if (start === -1) return null;
  let depth = 0;
  let quote = null;
  for (let at = start; at < text.length; at += 1) {
    const char = text[at];
    if (quote) {
      if (char === '\\') at += 1;
      else if (char === quote) quote = null;
    } else if (char === '"' || char === "'" || char === '`') quote = char;
    else if (char === '{') depth += 1;
    else if (char === '}') depth -= 1;
    else if (depth === 0 && char === '/' && text[at + 1] === '>') return text.slice(start, at + 2);
  }
  return null;
}

function propsPart(estudio, composition) {
  const rootFile = absolute(estudio, ROOT_FILE);
  if (!isFile(rootFile)) return null;
  const text = fs.readFileSync(rootFile, 'utf8');
  const anchor = new RegExp(`\\bid=\\{?\\s*["'\`]${composition}["'\`]`).exec(text);
  const registration = anchor ? elementAround(text, anchor.index) : null;
  return registration === null ? null : digestOf([registration]);
}

const fontNamesOf = (kit) => [...new Set([kit.tipografia?.titulo?.arquivo, kit.tipografia?.texto?.arquivo, ...(kit.ativos?.fontes ?? [])]
  .filter((name) => typeof name === 'string'))].sort();

function fingerprintOf({ estudio, dir, composition, record, kit }) {
  const projetoDir = path.join(dir, '..', '..');
  const kitFile = kitFileOfVideo(dir);
  const fonts = fontNamesOf(kit);
  const kitAssets = filesUnder(projetoDir, KIT_ASSETS).filter((file) => !fonts.includes(file));
  const videoAssets = VIDEO_ASSET_FOLDERS.flatMap((folder) => filesUnder(dir, folder));
  const master = typeof record.master === 'string' ? [record.master] : [];
  return {
    composicao: compositionPart(estudio, composition),
    props: propsPart(estudio, composition),
    kit: digestOf([hashedFile(path.dirname(kitFile), path.basename(kitFile))[1]]),
    fontes: digestOf(fonts.map((name) => hashedFile(projetoDir, name))),
    ativos: digestOf([
      ...[...master, ...videoAssets].map((file) => ['video', ...hashedFile(dir, file)]),
      ...kitAssets.map((file) => ['projeto', ...hashedFile(projetoDir, file)]),
    ]),
  };
}

function videoContext(folder, projetoNome, videoNome) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { refusal: found.refusal };
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { refusal };
  const kit = kitOfVideo(found.dir);
  if (!isObject(kit)) return { refusal: { reason: 'no-kit', projeto: found.projeto, video: found.video } };
  return { ...found, record, kit };
}

export function registrarRender(folder, projetoNome, videoNome, versao, composicao) {
  if (!matches(VERSION_NAME, versao)) return { registered: false, reason: 'invalid-request', message: 'versao must be a version name such as v01' };
  if (!matches(COMPOSITION_ID, composicao)) return { registered: false, reason: 'invalid-request', message: 'composicao must be a composition id: letters, digits and dashes' };
  const context = videoContext(folder, projetoNome, videoNome);
  if (context.refusal) return { registered: false, ...context.refusal };
  const { projeto, video, dir, tipo, record, kit } = context;
  const refuse = (reason, extra = {}) => ({ registered: false, reason, projeto, video, versao, ...extra });
  if (tipo === 'narrado') return refuse('narrado-has-no-composition');
  if (!fs.statSync(path.join(dir, REVISAO, versao), { throwIfNoEntry: false })?.isDirectory()) return refuse('no-version');
  const arquivo = renderFileOf(`${REVISAO}/${versao}`, video, kit.formato);
  const render = absolute(dir, arquivo);
  if (!isFile(render)) return refuse('no-render', { arquivo });
  const impressao = fingerprintOf({ estudio: folder, dir, composition: composicao, record, kit });
  if (impressao.props === null) return refuse('composition-not-registered', { composicao });
  const kept = {
    schemaVersion: SCHEMA_VERSION,
    composicao,
    render: { arquivo, sha256: sha256Of(render) },
    partes: impressao,
    registradoEm: nowOf().toISOString(),
  };
  fs.writeFileSync(path.join(dir, REVISAO, versao, IMPRESSAO_DA_EDICAO), `${JSON.stringify(kept, null, 2)}\n`);
  return { registered: true, projeto, video, versao, arquivo, impressao };
}

export function approvalOutcome({ folder, dir, video, record, kit, composition }) {
  const versao = versions(dir).at(-1);
  if (!versao) return null;
  const decisao = readJson(decisionFile(dir, versao))?.decisao;
  if (decisao === 'aprovar-com-ajustes') return { motivo: 'approved-with-adjustments' };
  if (decisao !== 'aprovar') return null;
  const arquivo = renderFileOf(`${REVISAO}/${versao}`, video, kit.formato);
  const render = absolute(dir, arquivo);
  if (!isFile(render)) return { motivo: 'no-version-render' };
  const kept = readJson(path.join(dir, REVISAO, versao, IMPRESSAO_DA_EDICAO));
  const recorded = kept?.schemaVersion === SCHEMA_VERSION && kept.render?.arquivo === arquivo && isObject(kept.partes) ? kept : null;
  if (!recorded) return { motivo: 'no-fingerprint' };
  if (recorded.render.sha256 !== sha256Of(render)) return { motivo: 'render-changed' };
  const current = fingerprintOf({ estudio: folder, dir, composition, record, kit });
  const mudou = PARTS.filter((part) => current[part] !== recorded.partes[part]);
  if (mudou.length > 0) return { motivo: 'edit-changed', mudou };
  return { copia: { de: arquivo, versao } };
}

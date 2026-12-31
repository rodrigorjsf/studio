import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { narradoProjeto } from './canal.mjs';
import { nfc } from './estado.mjs';
import { FOOTAGE_FIELDS, footageShapeProblem, reviewRefusal } from './filmagens.mjs';
import { KIT, REGISTRO_DE_LICENCAS } from './layout.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import {
  isHttpUrl, isLine, isObject, isText, normalizedWords, parseJsonObject, readJson,
} from './valores.mjs';
import { findVideo, readVideoRecord } from './video.mjs';

const CATALOGUE_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fontes-de-midia.json');

export const MEDIA_CATALOGUE = JSON.parse(fs.readFileSync(CATALOGUE_FILE, 'utf8'));
export const MEDIA_KINDS = ['imagem', 'video', 'musica', 'efeito', 'mapa'];
export const MOOD_SEARCH_TERMS = MEDIA_CATALOGUE.musica.humores;
export const AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.opus', '.flac'];

const OTHER_SOURCE = 'outra';
export const MEDIA_SOURCES = [...MEDIA_CATALOGUE.fontes.map((source) => source.id), OTHER_SOURCE];

const isCatalogued = (source) => MEDIA_CATALOGUE.fontes.some(({ id }) => id === source);

export function searchOrder(plannedSource) {
  const catalogue = MEDIA_CATALOGUE.fontes.map((source) => source.id);
  const category = Object.values(MEDIA_CATALOGUE.busca).find((sources) => sources.includes(plannedSource)) ?? [];
  return [...new Set([plannedSource, ...category, ...catalogue])].filter(isCatalogued);
}

// A clip is searched only in the sources that hold footage, the one the Plano names first.
export const footageOrder = (plannedSource) => [...new Set([plannedSource, ...MEDIA_CATALOGUE.busca.filmagem])].filter(isCatalogued);

const REGISTRO_SCHEMA_VERSION = 1;
const ENTRY_FIELDS = [
  'arquivo', 'tipo', 'fonte', 'urls', 'licenca', 'urlDaLicenca', 'textoDaLicenca', 'credito',
  'usoComercial', 'somenteHotlink', 'modificado', 'colocacoes', 'humores', 'filmagem',
];
const NOT_RECORDED_AS_GIVEN = ['somenteHotlink', 'colocacoes'];
const RECORDED_FACTS = ENTRY_FIELDS.filter((field) => !NOT_RECORDED_AS_GIVEN.includes(field));
const NON_COMMERCIAL_LICENCE = /(?<![a-z])nc(?![a-z])|non[\s-]?commercial|n[aã]o[\s-]?comercial/i;

export const moodKey = (text) => normalizedWords(String(text)).join('-');

export const isAudioFile = (file) => AUDIO_EXTENSIONS.includes(path.extname(file).toLowerCase());

function placementProblem(placements) {
  if (!Array.isArray(placements)) return 'colocacoes must be a list of {video, onde}';
  const incomplete = placements.findIndex((place) => !isObject(place) || !isLine(place.video) || !isLine(place.onde));
  return incomplete === -1 ? null : `colocacoes[${incomplete}] must name the Vídeo (video) and, in one line, where the asset appears (onde)`;
}

function moodsProblem(request) {
  if (request.tipo !== 'musica') return 'humores' in request ? 'humores is only for a track of music' : null;
  const moods = request.humores;
  if (!Array.isArray(moods) || moods.length === 0) return `humores must list at least one mood of: ${Object.keys(MOOD_SEARCH_TERMS).join(', ')}`;
  const unknown = moods.find((mood) => !Object.hasOwn(MOOD_SEARCH_TERMS, moodKey(mood)));
  return unknown === undefined ? null : `humores holds "${unknown}", which is not a mood of: ${Object.keys(MOOD_SEARCH_TERMS).join(', ')}`;
}

function filmedProblem({ tipo, filmagem }) {
  if (filmagem === undefined) return null;
  return tipo === 'video' ? footageShapeProblem(filmagem) : 'filmagem is only for a clip (tipo video)';
}

function shapeProblem(request) {
  if (!isLine(request.arquivo)) return 'arquivo must be the path of the file, in one line';
  if (!MEDIA_KINDS.includes(request.tipo)) return `tipo must be one of: ${MEDIA_KINDS.join(', ')}`;
  if (!MEDIA_SOURCES.includes(request.fonte)) return `fonte must be one of: ${MEDIA_SOURCES.join(', ')}`;
  if (!isObject(request.urls) || !isHttpUrl(request.urls.pagina)) return 'urls.pagina must be the web address of the asset page';
  if (request.urls.arquivo != null && !isHttpUrl(request.urls.arquivo)) return 'urls.arquivo must be the web address the file came from, or null';
  if (!isLine(request.licenca)) return 'licenca must be the licence in one line, as "CC-BY-4.0" or "Pexels"';
  if (request.urlDaLicenca != null && !isHttpUrl(request.urlDaLicenca)) return 'urlDaLicenca must be the web address of the licence text, or null';
  if (!isText(request.textoDaLicenca)) return 'textoDaLicenca must be the licence terms as the source gave them';
  if (!isLine(request.credito)) return 'credito must be the credit line to print, in one line';
  for (const key of ['usoComercial', 'somenteHotlink', 'modificado']) {
    if (typeof request[key] !== 'boolean') return `${key} must be true or false`;
  }
  return placementProblem(request.colocacoes ?? []) ?? moodsProblem(request) ?? filmedProblem(request);
}

function licenceRefusal(request) {
  if (!request.usoComercial || NON_COMMERCIAL_LICENCE.test(request.licenca)) {
    return { reason: 'non-commercial-licence', licenca: request.licenca, message: 'a licence that does not allow commercial use cannot be used on a channel that earns money' };
  }
  if (request.somenteHotlink) {
    return { reason: 'hotlink-only-licence', licenca: request.licenca, message: 'a licence that only lets the asset be linked from its source cannot be rendered into a Vídeo' };
  }
  return null;
}

function allowedLicenceRefusal({ licenca }) {
  const permitidas = MEDIA_CATALOGUE.licencasPermitidas;
  if (permitidas.includes(licenca)) return null;
  return {
    reason: 'licence-not-allowed',
    campo: 'licenca',
    licenca,
    permitidas: [...permitidas],
    message: `licenca "${licenca}" is not one of licencasPermitidas of fontes-de-midia.json, so the asset cannot be recorded`,
  };
}

const hostMatches = (host, pattern) => (pattern.startsWith('*.') ? host.endsWith(pattern.slice(1)) : host === pattern);

function sourceUrlRefusal({ fonte, urls, urlDaLicenca }) {
  const hosts = MEDIA_CATALOGUE.fontes.find((source) => source.id === fonte)?.hosts;
  if (!hosts) return null;
  const addresses = [['urls.pagina', urls.pagina], ['urls.arquivo', urls.arquivo], ['urlDaLicenca', urlDaLicenca]];
  for (const [campo, url] of addresses) {
    if (url == null) continue;
    const { hostname } = new URL(url);
    if (hosts.some((pattern) => hostMatches(hostname, pattern.toLowerCase()))) continue;
    return {
      reason: 'url-outside-source',
      campo,
      fonte,
      url,
      hosts,
      message: `${campo} is on ${hostname}, which is not a host of the source ${fonte} (${hosts.join(', ')})`,
    };
  }
  return null;
}

const newEntryRefusal = (request) => (request.tipo === 'musica' ? null : allowedLicenceRefusal(request) ?? sourceUrlRefusal(request));

function entryRefusal(request) {
  const message = shapeProblem(request);
  return message ? { reason: 'invalid-request', message } : reviewRefusal(request.filmagem) ?? licenceRefusal(request);
}

export const recordabilityRefusal = (entry) => entryRefusal(entry) ?? newEntryRefusal(entry);

export function parseEntryRequest(requestText, decidedByCommand = {}) {
  const { value, problem } = parseJsonObject(requestText, ENTRY_FIELDS.join(', '));
  const invalid = (message) => ({ refusal: { reason: 'invalid-request', message } });
  if (problem) return invalid(problem);
  const decided = Object.keys(decidedByCommand).find((key) => key in value);
  if (decided) return invalid(`${decided} is decided by the command and cannot be given`);
  const request = { ...value, ...decidedByCommand };
  const unknown = Object.keys(request).find((key) => !ENTRY_FIELDS.includes(key));
  if (unknown) return invalid(`${unknown} is not a field of an entry (${ENTRY_FIELDS.join(', ')})`);
  const refusal = entryRefusal(request);
  if (refusal) return { refusal };
  return {
    request: {
      ...request,
      urls: { pagina: request.urls.pagina, arquivo: request.urls.arquivo ?? null },
      urlDaLicenca: request.urlDaLicenca ?? null,
      colocacoes: (request.colocacoes ?? []).map(({ video, onde }) => ({ video, onde })),
      ...(request.tipo === 'musica' && { humores: [...new Set(request.humores.map(moodKey))] }),
      ...(request.filmagem && { filmagem: Object.fromEntries(FOOTAGE_FIELDS.map((field) => [field, request.filmagem[field] ?? null])) }),
    },
  };
}

function entryProblem(entry) {
  if (!isObject(entry)) return 'every entry must be an object';
  if (!['id', 'arquivo', 'hash', 'tipo'].every((key) => isText(entry[key]))) return 'every entry needs id, arquivo, hash and tipo';
  if (!Array.isArray(entry.colocacoes)) return `${entry.id}: colocacoes must be a list`;
  if (entry.tipo === 'musica' && !Array.isArray(entry.humores)) return `${entry.id}: humores must be a list`;
  return null;
}

function readRegistro(dir) {
  const file = path.join(dir, REGISTRO_DE_LICENCAS);
  if (!fs.existsSync(file)) return { entradas: [] };
  const { value, problem } = parseJsonObject(fs.readFileSync(file, 'utf8'), 'schemaVersion and entradas');
  if (problem) return { problem };
  if (value.schemaVersion !== REGISTRO_SCHEMA_VERSION) return { problem: `schemaVersion must be ${REGISTRO_SCHEMA_VERSION}` };
  if (!Array.isArray(value.entradas)) return { problem: 'entradas must be a list' };
  const broken = value.entradas.map(entryProblem).find(Boolean);
  return broken ? { problem: broken } : { entradas: value.entradas };
}

const longVideoNameOf = (videosDir, video) => nfc(readVideoRecord({ dir: path.join(videosDir, video) }).record?.videoLongo ?? video);

// The clips the channel already shows, for a search that must not repeat them: the page each came
// from, the Vídeo and where in it. A Short may show again what its long Vídeo shows, so the clips
// of the Vídeo's own family (a long Vídeo and its Shorts) carry `mesmaFamilia`.
// Where a Short shows a file its long Vídeo showed first.
export const REUSED_FROM = 'reaproveitado de';

export function clipsAlreadyShown(videoFolder) {
  const videosDir = path.dirname(videoFolder);
  const family = longVideoNameOf(videosDir, path.basename(videoFolder));
  const { entradas = [] } = readRegistro(path.dirname(videosDir));
  return entradas.filter((entry) => entry.tipo === 'video' && isHttpUrl(entry.urls?.pagina)).flatMap((entry) => entry.colocacoes
    .filter((place) => isLine(place?.video) && !String(place.onde).startsWith(REUSED_FROM))
    .map(({ video, onde }) => ({
      pagina: entry.urls.pagina, video, onde, mesmoVideo: nfc(video) === nfc(path.basename(videoFolder)), mesmaFamilia: longVideoNameOf(videosDir, video) === family,
    })));
}

export function saveRegistro(dir, entradas) {
  const document = { schemaVersion: REGISTRO_SCHEMA_VERSION, entradas };
  fs.writeFileSync(path.join(dir, REGISTRO_DE_LICENCAS), `${JSON.stringify(document, null, 2)}\n`);
}

export function openProjeto(folder, projetoNome) {
  const { projeto, dir, refusal } = narradoProjeto(folder, projetoNome);
  if (refusal) return { refusal };
  const { entradas, problem } = readRegistro(dir);
  if (problem) return { refusal: { reason: 'invalid-registro', projeto: projeto.id, message: problem } };
  return { folder, projetoNome, projeto: projeto.id, dir, entradas, musicFolder: readJson(path.join(dir, KIT))?.canal?.pastaDeMusica };
}

export function isRegularFileInside(dir, relative) {
  const parts = relative.split('/');
  const inside = !path.isAbsolute(relative) && !relative.includes('\\') && !parts.some((part) => ['', '.', '..'].includes(part));
  return inside && fs.lstatSync(path.join(dir, ...parts), { throwIfNoEntry: false })?.isFile() === true;
}

const nextId = (entradas) => `L${String(1 + Math.max(0, ...entradas.map((entry) => Number(entry.id.slice(1)) || 0))).padStart(3, '0')}`;

function placementsOf({ folder, projetoNome, projeto }, placements) {
  const named = [];
  for (const { video, onde } of placements) {
    const found = findVideo(folder, projetoNome, video);
    if (found.refusal) return { refusal: { reason: 'unknown-video', projeto, video } };
    named.push({ video: found.video, onde });
  }
  return { named };
}

export function recordAsset(context, request, hash) {
  const { projeto, entradas, musicFolder } = context;
  if (request.tipo === 'musica') {
    if (path.posix.dirname(request.arquivo) !== musicFolder) return { refusal: { reason: 'music-outside-folder', projeto, arquivo: request.arquivo, pasta: musicFolder } };
    if (!isAudioFile(request.arquivo)) return { refusal: { reason: 'not-audio', projeto, arquivo: request.arquivo } };
  }
  const { named, refusal } = placementsOf(context, request.colocacoes);
  if (refusal) return { refusal };
  const existing = entradas.find((entry) => entry.hash === hash);
  if (!existing) {
    const newRefusal = newEntryRefusal(request);
    if (newRefusal) return { refusal: newRefusal };
    const entry = {
      id: nextId(entradas),
      hash,
      ...Object.fromEntries(RECORDED_FACTS.filter((field) => request[field] !== undefined).map((field) => [field, request[field]])),
      colocacoes: named,
      registradoEm: new Date().toISOString(),
    };
    return { entry, entradas: [...entradas, entry], updated: false };
  }
  const differing = RECORDED_FACTS.find((key) => JSON.stringify(existing[key] ?? null) !== JSON.stringify(request[key] ?? null));
  if (differing) return { refusal: { reason: 'record-differs', projeto, id: existing.id, campo: differing } };
  const added = named.filter((place) => !existing.colocacoes.some((have) => have.video === place.video && have.onde === place.onde));
  if (added.length === 0) return { refusal: { reason: 'already-recorded', projeto, id: existing.id } };
  const entry = { ...existing, colocacoes: [...existing.colocacoes, ...added] };
  return { entry, entradas: entradas.map((have) => (have === existing ? entry : have)), updated: true };
}

export function addPlacement({ dir, entradas }, id, video, onde) {
  const entry = entradas.find((candidate) => candidate.id === id);
  if (entry.colocacoes.some((place) => place.video === video && place.onde === onde)) return;
  entry.colocacoes.push({ video, onde });
  saveRegistro(dir, entradas);
}

export function recordedReport(projeto, { entry, updated }) {
  return {
    projeto, id: entry.id, arquivo: entry.arquivo, hash: entry.hash, tipo: entry.tipo, colocacoes: entry.colocacoes, ...(entry.humores && { humores: entry.humores }), updated,
  };
}

export function recordFile(context, request) {
  if (!isRegularFileInside(context.dir, request.arquivo)) {
    return { refusal: { reason: 'asset-not-found', projeto: context.projeto, arquivo: request.arquivo, message: 'arquivo must be a file inside the Projeto folder, written from it' } };
  }
  return recordAsset(context, request, sha256Of(path.join(context.dir, ...request.arquivo.split('/'))));
}

export function recordShotFile(context, request, videoFolder) {
  const recording = recordFile(context, request);
  const { refusal } = recording;
  if (!refusal) return { ...recording, changed: true };
  const existing = context.entradas.find((entry) => entry.id === refusal.id);
  if (refusal.reason === 'already-recorded') return { entry: existing, entradas: context.entradas, changed: false, updated: false };
  const otherPathOfTheVideo = refusal.reason === 'record-differs' && refusal.campo === 'arquivo' && existing.arquivo.startsWith(`${videoFolder}/`);
  return otherPathOfTheVideo ? recordShotFile(context, { ...request, arquivo: existing.arquivo }, videoFolder) : recording;
}

export function registrarLicenca(folder, projetoNome, requestText) {
  const { request, refusal } = parseEntryRequest(requestText);
  if (refusal) return { recorded: false, ...refusal };
  const context = openProjeto(folder, projetoNome);
  if (context.refusal) return { recorded: false, ...context.refusal };
  const recording = recordFile(context, request);
  if (recording.refusal) return { recorded: false, ...recording.refusal };
  saveRegistro(context.dir, recording.entradas);
  return { recorded: true, ...recordedReport(context.projeto, recording) };
}

const creditLine = ({ credito, urlDaLicenca, modificado }) => [credito, urlDaLicenca, modificado ? '(modificado)' : null].filter(Boolean).join(' ');

const creditsBlock = (lines) => (lines.length === 0 ? null : ['Créditos', ...lines.map((line) => `- ${line}`)].join('\n'));

// The credit lines of the assets a Vídeo uses, music first: every line (`linhas`), and apart the
// music's lines (`musica`) and the others' (`resto`), for a description that keeps the music's
// credit and sends the rest to a pinned comment.
export function creditosDoVideo(folder, projetoNome, videoNome) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { generated: false, ...found.refusal };
  const { projeto, video, tipo, dir } = found;
  if (!tem(tipo, 'acervo')) return { generated: false, reason: semRecurso(tipo, 'acervo'), projeto, video };
  const { entradas, problem } = readRegistro(path.resolve(dir, '..', '..'));
  if (problem) return { generated: false, reason: 'invalid-registro', projeto, video, message: problem };
  const used = entradas.filter((entry) => entry.colocacoes.some((place) => nfc(place.video) === video));
  const ordered = [...used.filter((entry) => entry.tipo === 'musica'), ...used.filter((entry) => entry.tipo !== 'musica')];
  const linhas = [...new Set(ordered.map(creditLine))];
  const musica = [...new Set(used.filter((entry) => entry.tipo === 'musica').map(creditLine))];
  return {
    generated: true, projeto, video, entradas: used.length, linhas, musica, resto: linhas.filter((line) => !musica.includes(line)),
  };
}

export const blocoDosCreditos = creditsBlock;

export function blocoDeCreditos(folder, projetoNome, videoNome) {
  const credits = creditosDoVideo(folder, projetoNome, videoNome);
  if (!credits.generated) return credits;
  const {
    projeto, video, entradas, linhas,
  } = credits;
  return {
    generated: true, projeto, video, entradas, linhas, bloco: creditsBlock(linhas),
  };
}

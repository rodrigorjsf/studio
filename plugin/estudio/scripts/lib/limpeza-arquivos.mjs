// Which files of a published Vídeo take disk space and will not be used again. Only media is ever
// listed: every record, script, credit, prompt and note stays, whatever folder it is in. A folder the
// studio does not know is never listed either; its size is reported and she decides.
import fs from 'node:fs';
import path from 'node:path';
import { nfc, subfolders } from './estado.mjs';
import {
  CONSTRUCAO, ENTREGA, GERADOS, HIGGSEDIT, KIT_ASSETS, MASTER, NARRACAO, ORIGINAL, PREVIA, PRINTS, PROVA, QUADROS, REGISTRO_DE_LICENCAS, REVISAO,
} from './layout.mjs';
import { isObject, readJson } from './valores.mjs';

export const RASCUNHOS = 'rascunhos';
export const MIDIAS = 'midias';
export const FINAL = 'final';
export const ETAPAS = [RASCUNHOS, MIDIAS, FINAL];

export const GRUPOS = {
  versoes: { etapa: RASCUNHOS, descricao: 'versões descartadas e cópias da versão final' },
  trabalho: { etapa: RASCUNHOS, descricao: 'arquivos de trabalho: partes do vídeo, áudio intermediário e prévias' },
  provas: { etapa: RASCUNHOS, descricao: 'imagens de revisão e provas' },
  imagens: { etapa: MIDIAS, descricao: 'imagens e fotos usadas' },
  narracao: { etapa: MIDIAS, descricao: 'áudio da narração' },
  final: { etapa: FINAL, descricao: 'vídeo final publicado' },
};

const KINDS = {
  video: ['.mp4', '.mov', '.m4v', '.mkv', '.webm', '.avi'],
  audio: ['.wav', '.mp3', '.m4a', '.aac', '.flac', '.ogg', '.opus'],
  imagem: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.tif', '.tiff', '.avif'],
};
const NEVER_TOUCHED = new Set([ORIGINAL, MASTER, PRINTS, KIT_ASSETS]);
const WORK_FOLDERS = new Set([CONSTRUCAO, PREVIA, 'frames']);
const IMAGE_FOLDERS = new Set([GERADOS, 'ativos', HIGGSEDIT]);
const MEASURES = 'medidas';
const ASIDE = '-';
const THUMBNAIL_ART = /^miniatura/i;
const IMAGE_SHEET = /^folha-de-imagens(-\d+)?\.jpg$/;
const UNKNOWN = 'desconhecido';

export const kindOf = (relative) => Object.keys(KINDS).find((kind) => KINDS[kind].includes(path.posix.extname(relative).toLowerCase())) ?? null;

const isOrPutAside = (top, folder) => top === folder || top.startsWith(`${folder}${ASIDE}`);

const reviewGroupOf = (kind) => ({ video: 'versoes', audio: 'trabalho', imagem: 'provas' })[kind];

function deliveryGroupOf(kind, [name, ...deeper]) {
  if (deeper.length > 0) return name === MEASURES || name === PROVA ? reviewGroupOf(kind) : null;
  return kind === 'video' ? 'final' : null;
}

// The group a file belongs to, null for a file that stays, UNKNOWN for media nobody recognises.
function groupOf(relative) {
  const kind = kindOf(relative);
  const [top, ...rest] = relative.split('/');
  if (!kind || NEVER_TOUCHED.has(top)) return null;
  if (rest.length === 0) return IMAGE_SHEET.test(top) ? null : UNKNOWN;
  if (top === ENTREGA) return deliveryGroupOf(kind, rest);
  if (isOrPutAside(top, ENTREGA)) return kind === 'imagem' ? null : reviewGroupOf(kind);
  if (isOrPutAside(top, REVISAO)) return reviewGroupOf(kind);
  if (WORK_FOLDERS.has(top)) return 'trabalho';
  if (top === QUADROS) return 'provas';
  if (top === GERADOS && rest.length === 1 && THUMBNAIL_ART.test(rest[0])) return null;
  if (IMAGE_FOLDERS.has(top)) return 'imagens';
  if (isOrPutAside(top, NARRACAO) && kind === 'audio') return 'narracao';
  return UNKNOWN;
}

// Every regular file under the Vídeo's folder, one by one. A link is never followed: what it points
// to is not the Vídeo's.
function* filesUnder(dir, below = []) {
  for (const entry of fs.readdirSync(path.join(dir, ...below), { withFileTypes: true })) {
    const place = [...below, entry.name];
    if (entry.isDirectory()) yield* filesUnder(dir, place);
    else if (entry.isFile()) yield { arquivo: nfc(place.join('/')), caminho: path.join(dir, ...place) };
  }
}

function* mediaOf(dir) {
  for (const file of filesUnder(dir)) {
    const grupo = groupOf(file.arquivo);
    if (grupo) yield { ...file, grupo };
  }
}

const withSize = (file) => {
  const { size, mtimeMs } = fs.lstatSync(file.caminho);
  return { ...file, bytes: size, modificadoEm: Math.trunc(mtimeMs) };
};

const jsonFilesIn = (folder) => (fs.existsSync(folder)
  ? fs.readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith('.json')).map((entry) => path.join(folder, entry.name))
  : []);

const decoded = (text) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

const cut = (text, end) => end.exec(text)[0];

// Every path below `videos/<video>/` a text names, as it is written on disk and as a web address.
function pathsNamedIn(text, video) {
  const written = nfc(text).replaceAll('\\\\', '/');
  return [...new Set([video, encodeURI(video), encodeURIComponent(video)])]
    .flatMap((name) => written.split(`videos/${name}/`).slice(1))
    .flatMap((rest) => [cut(rest, /^[^"\\]*/), nfc(decoded(cut(rest, /^[^"\\?#]*/)))]);
}

// The files of `video` that a Vídeo still in production names, in its own documents or in the
// Registro de licenças: [{caminho, video}]. A named folder holds everything under it.
export function filesUsedByOthers(projetoDir, video, inProduction) {
  const named = inProduction.flatMap((other) => [other.dir, path.join(other.dir, CONSTRUCAO), path.join(other.dir, GERADOS)]
    .flatMap(jsonFilesIn)
    .flatMap((file) => pathsNamedIn(fs.readFileSync(file, 'utf8'), video))
    .map((caminho) => ({ caminho, video: other.video })));
  const entradas = readJson(path.join(projetoDir, REGISTRO_DE_LICENCAS))?.entradas;
  const placed = (Array.isArray(entradas) ? entradas : [])
    .filter((entry) => isObject(entry) && typeof entry.arquivo === 'string' && Array.isArray(entry.colocacoes))
    .flatMap(({ arquivo, colocacoes }) => inProduction
      .filter((other) => colocacoes.some((place) => typeof place?.video === 'string' && nfc(place.video) === other.video))
      .flatMap((other) => pathsNamedIn(arquivo, video).map((caminho) => ({ caminho, video: other.video }))));
  return [...named, ...placed].filter(({ caminho }) => caminho !== '');
}

const userOf = (arquivo, used) => used.find(({ caminho }) => arquivo === caminho || arquivo.startsWith(caminho.endsWith('/') ? caminho : `${caminho}/`))?.video ?? null;

export const hasFinalVideo = (dir) => fs.existsSync(path.join(dir, ENTREGA))
  && fs.readdirSync(path.join(dir, ENTREGA), { withFileTypes: true })
    .some((entry) => entry.isFile() && kindOf(entry.name) === 'video' && fs.statSync(path.join(dir, ENTREGA, entry.name)).size > 0);

// Why a file of a released stage stays all the same, or null: {motivo, ...}.
function holdOf(file, { used, kept, withoutFinal }) {
  if (kept.has(file.arquivo)) return { motivo: 'not-on-the-sheet' };
  if (withoutFinal && file.grupo === 'versoes') return { motivo: 'no-final-video' };
  const usadoPor = userOf(file.arquivo, used);
  return usadoPor ? { motivo: 'used-by-another-video', usadoPor } : null;
}

const holdsOf = ({ dir, used = [], kept = new Set(), finalIsGone = false }) => ({ used, kept, withoutFinal: !finalIsGone && !hasFinalVideo(dir) });

export function hasSomethingToClean({ dir, stages, ...protections }) {
  const holds = holdsOf({ dir, ...protections });
  for (const file of mediaOf(dir)) {
    if (stages.includes(GRUPOS[file.grupo]?.etapa) && !holdOf(file, holds)) return true;
  }
  return false;
}

// The Vídeo's media in four lists: what leaves with these stages, what a hold keeps, what waits for
// a later stage and what the studio does not recognise.
export function mediaToClean({ dir, stages, ...protections }) {
  const holds = holdsOf({ dir, ...protections });
  const lists = {
    sai: [], retidos: [], espera: [], desconhecidos: [],
  };
  for (const file of [...mediaOf(dir)].map(withSize).sort((a, b) => (a.arquivo < b.arquivo ? -1 : 1))) {
    const etapa = GRUPOS[file.grupo]?.etapa;
    if (!etapa) lists.desconhecidos.push(file);
    else if (!stages.includes(etapa)) lists.espera.push({ ...file, etapa });
    else {
      const hold = holdOf(file, holds);
      if (hold) lists.retidos.push({ ...file, etapa, ...hold });
      else lists.sai.push({ ...file, etapa });
    }
  }
  return lists;
}

export const videosOf = (videosDir) => subfolders(videosDir).map((name) => ({ video: nfc(name), dir: path.join(videosDir, name) }));

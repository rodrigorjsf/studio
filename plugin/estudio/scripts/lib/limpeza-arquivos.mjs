// Which files of a published Vídeo take disk space and will not be used again. Only media is ever
// listed: every record, script, credit, prompt and note stays, whatever folder it is in. A folder the
// studio does not know is never listed either; its size is reported and she decides.
import fs from 'node:fs';
import path from 'node:path';
import { nfc, subfolders } from './estado.mjs';
import {
  ANIMACOES, CONSTRUCAO, ENTREGA, GERADOS, HIGGSEDIT, KIT_ASSETS, MASTER, NARRACAO, ORIGINAL, PREVIA, PRINTS, PROVA, QUADROS, REVISAO, renderFileOf,
} from './layout.mjs';
import { FORMATOS, kitOfVideo } from './kit.mjs';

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
  formatos: { etapa: FINAL, descricao: 'outros formatos entregues e sobreposições, que não estão no link publicado' },
};

const KINDS = {
  video: ['.mp4', '.mov', '.m4v', '.mkv', '.webm', '.avi'],
  audio: ['.wav', '.mp3', '.m4a', '.aac', '.flac', '.ogg', '.opus'],
  imagem: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.tif', '.tiff', '.avif'],
};
const NEVER_TOUCHED = new Set([ORIGINAL, MASTER, PRINTS, KIT_ASSETS]);
const WORK_FOLDERS = new Set([CONSTRUCAO, PREVIA, 'frames']);
const IMAGE_FOLDERS = new Set([GERADOS, 'ativos', HIGGSEDIT, ANIMACOES]);
// What an animation went through before its clip: animacoes/<modelo>/provas and animacoes/<modelo>/rascunhos.
const ANIMATION_TRIALS = new Set(['provas', 'rascunhos']);
const MEASURES = 'medidas';
// An Entrega put aside whole when a newer version replaced it: entrega-v03-guardada-2026-12-15.
const ENTREGA_PUT_ASIDE = /^entrega-v\d{2,}-guardada(-\d{4}-\d{2}-\d{2})?$/;
const VERSION_FOLDER = /^v\d{2,}$/;
const THUMBNAIL_ART = /^miniatura/i;
const IMAGE_SHEET = /^folha-de-imagens(-\d+)?\.jpg$/;
const UNKNOWN = 'desconhecido';

export const kindOf = (relative) => Object.keys(KINDS).find((kind) => KINDS[kind].includes(path.posix.extname(relative).toLowerCase())) ?? null;

const reviewGroupOf = (kind) => ({ video: 'versoes', audio: 'trabalho', imagem: 'provas' })[kind];

function deliveryGroupOf(kind, [name, ...deeper]) {
  if (deeper.length > 0 && (name === MEASURES || name === PROVA)) return reviewGroupOf(kind);
  if (kind === 'imagem') return null;
  return kind === 'video' && deeper.length === 0 ? 'formatos' : UNKNOWN;
}

// The group a file belongs to, null for a file that stays, UNKNOWN for media nobody recognises.
function groupOf(relative, versionFolders) {
  const kind = kindOf(relative);
  const [top, ...rest] = relative.split('/');
  if (!kind || NEVER_TOUCHED.has(top)) return null;
  if (rest.length === 0) return IMAGE_SHEET.test(top) ? null : UNKNOWN;
  if (top === ENTREGA) return deliveryGroupOf(kind, rest);
  if (ENTREGA_PUT_ASIDE.test(top)) return kind === 'imagem' ? null : reviewGroupOf(kind);
  if (top === REVISAO) return versionFolders.has(rest[0]) ? reviewGroupOf(kind) : UNKNOWN;
  if (WORK_FOLDERS.has(top)) return 'trabalho';
  if (top === QUADROS) return 'provas';
  if (top === GERADOS && rest.length === 1 && THUMBNAIL_ART.test(rest[0])) return null;
  if (top === ANIMACOES && ANIMATION_TRIALS.has(rest[1])) return reviewGroupOf(kind);
  if (IMAGE_FOLDERS.has(top) && kind !== 'audio') return 'imagens';
  if (top === NARRACAO && kind === 'audio') return 'narracao';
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

// The folders of `revisao/` that hold a version: vNN, or one put aside under another name, which still
// has the render the studio names after the Vídeo. Any other is hers.
function versionFoldersOf(dir) {
  const review = path.join(dir, REVISAO);
  const renders = new Set(FORMATOS.map((formato) => path.posix.basename(renderFileOf(REVISAO, nfc(path.basename(dir)), formato))));
  return new Set(subfolders(review).filter((name) => VERSION_FOLDER.test(name) || fs.readdirSync(path.join(review, name)).some((file) => renders.has(nfc(file)))).map(nfc));
}

function* mediaOf(dir) {
  const published = publishedFileOf(dir);
  const versionFolders = versionFoldersOf(dir);
  for (const file of filesUnder(dir)) {
    const grupo = file.arquivo === published ? 'final' : groupOf(file.arquivo, versionFolders);
    if (grupo) yield { ...file, grupo };
  }
}

const withSize = (file) => {
  const { size, mtimeMs } = fs.lstatSync(file.caminho);
  return { ...file, bytes: size, modificadoEm: Math.trunc(mtimeMs) };
};

export const isMainVideo = (name) => name.toLowerCase().endsWith('.mp4');

// The full Vídeos of the Entrega: an overlay (MOV) is a layer without her voice, never the Vídeo.
function deliveredIn(dir) {
  const folder = path.join(dir, ENTREGA);
  if (!fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) return [];
  return fs.readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && isMainVideo(entry.name) && fs.statSync(path.join(folder, entry.name)).size > 0)
    .map((entry) => nfc(entry.name));
}

export const hasFinalVideo = (dir) => deliveredIn(dir).length > 0;

// The delivered file that went out: the only one, or the one in the Kit's own Formato. With several
// and none of that name nobody can tell, and none is called published.
function publishedFileOf(dir) {
  const names = deliveredIn(dir);
  if (names.length === 1) return `${ENTREGA}/${names[0]}`;
  const formato = kitOfVideo(dir)?.formato;
  const wanted = typeof formato === 'string' ? renderFileOf(ENTREGA, nfc(path.basename(dir)), formato) : null;
  return names.some((name) => `${ENTREGA}/${name}` === wanted) ? wanted : null;
}

// Why a file of a released stage stays all the same, or null: {motivo, ...}.
function holdOf(file, { usedBy, kept, thumbnail, withoutFinal }) {
  if (kept.has(file.arquivo)) return { motivo: 'not-on-the-sheet' };
  if (thumbnail !== null && file.arquivo.toLowerCase() === thumbnail) return { motivo: 'recorded-thumbnail' };
  if (withoutFinal && file.grupo === 'versoes') return { motivo: 'no-final-video' };
  const usadoPor = usedBy(file.arquivo);
  return usadoPor ? { motivo: 'used-by-another-video', usadoPor } : null;
}

const asWritten = (file) => (typeof file === 'string' ? path.posix.normalize(nfc(file.trim()).replaceAll('\\', '/')).toLowerCase() : null);

const holdsOf = ({
  dir, usedBy, kept, miniatura, finalIsGone,
}) => ({
  usedBy, kept, thumbnail: asWritten(miniatura), withoutFinal: !finalIsGone && !hasFinalVideo(dir),
});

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

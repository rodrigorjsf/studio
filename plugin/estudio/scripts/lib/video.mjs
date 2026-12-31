// `novo-video`: takes one recording of the Criadora into a new Vídeo of an approved Projeto.
// The recording is copied, byte for byte, into the Vídeo's `original/` folder (the Original):
// her own file is never moved or changed, and the copy is never touched again. One recording
// is one Vídeo; joining two recordings is never done here.
import fs from 'node:fs';
import path from 'node:path';
import { PLACEHOLDER } from './briefing.mjs';
import { approvedProjeto } from './editar.mjs';
import { COUNTERS, NIVEIS, estado, nfc, subfolders, wholeCount } from './estado.mjs';
import { parseFrontmatter, replaceFrontmatter, writeDocument } from './frontmatter.mjs';
import {
  TIPOS, firstStatus, isFinished, perspectivaDe, semRecurso, statusNames, tem,
} from './perspectiva.mjs';
import { findProjeto, nameProblem } from './projeto.mjs';
import { measureZone } from './ingest.mjs';
import {
  AMOSTRAS_ROSTO, FRAMES_ROSTO, FRAMES_VISAO_GERAL, KIT, MEDICOES_ROSTO, ORIGINAL, PRINTS, PROJETOS, VIDEO_DOC, VIDEOS, ZONA_DO_ROSTO,
} from './layout.mjs';
import { HISTORY_RECORD } from './registro.mjs';
import { recordVersion } from './versao-do-plugin.mjs';
import { isLine, isObject, parseJson } from './valores.mjs';

// The Vídeo briefing asks only what a Kit de marca never answers — these five, every time —
// plus the Kit's own gaps (see kitGaps). Formato, style, captions, music and the rest come
// from the Kit and are not asked again. Each answer but the Nível (a frontmatter field) is a
// pt-BR section of the Vídeo document; the Prints section is filled after the ingest, from
// what she says in the recording.
const QUESTIONS = ['objetivo', 'chamada-para-acao', 'momentos-chave', 'o-que-muda-do-kit', 'nivel'];
const SECTIONS = ['Objetivo', 'Chamada para ação', 'Momentos-chave', 'O que muda do Kit', 'Prints que ajudariam'];

// The Kit's text fields left empty in the Projeto Grilling ("sem preferência" then): the only
// Kit topics the Vídeo briefing may ask again, as `field.path` names.
export function kitGaps(value, where = '') {
  if (value === '') return [where];
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return [];
  return Object.entries(value).flatMap(([key, child]) => kitGaps(child, where ? `${where}.${key}` : key));
}

// The Vídeo document: its frontmatter is the Vídeo's record (Status, Nível, cost and the
// metric counters), its pt-BR body the short briefing she answers.
// `rodada` is the current Rodada and so also counts the Rodadas; null until the first review.
function videoDocument(nome, {
  status, original, sections, videoLongo = null, promise = null,
}, iniciadoEm) {
  const record = {
    status,
    ...(videoLongo === null ? {} : { videoLongo }),
    ...promise,
    nivel: null,
    rodada: null,
    gate: null,
    original,
    master: original,
    creditosEstimados: null,
    creditosGastos: 0,
    custoEstimado: null,
    custoGasto: 0,
    perguntas: 0,
    gates: 0,
    aprovacoesAutomaticas: 0,
    turnosInternos: 0,
    tokensInternos: 0,
    segundosInternos: 0,
    iniciadoEm,
    entregueEm: null,
  };
  const body = sections.map((title) => `## ${title}\n\n${PLACEHOLDER}\n`).join('\n');
  return writeDocument(record, `# ${nome}\n\n${body}`);
}

// A Vídeo with no recording of hers: a Narrado or a Ficção one.
export function createNarradoVideo(projetoDir, video, { status, videoLongo = null, promise = null }) {
  const dir = path.join(projetoDir, VIDEOS, video);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, VIDEO_DOC), videoDocument(video, {
    status, original: null, sections: [], videoLongo, promise,
  }, new Date().toISOString()));
  recordVersion(dir);
  return dir;
}

function novoVideoSemGravacao(projeto, projetoDir, videoNome, recording) {
  const { tipo } = projeto;
  if (recording !== undefined) return { created: false, reason: semRecurso(tipo, 'gravacao'), projeto: projeto.id };
  const video = nfc(videoNome);
  if (projeto.videos.some((v) => v.id === video)) return { created: false, reason: 'already-exists', projeto: projeto.id, video };
  const status = firstStatus(tipo);
  createNarradoVideo(projetoDir, video, { status });
  return { created: true, projeto: projeto.id, video, tipo, status, path: `${PROJETOS}/${projeto.id}/${VIDEOS}/${video}` };
}

export function novoVideo(folder, projetoNome, videoNome, recording) {
  const { projeto, dir: projetoDir, refusal } = approvedProjeto(folder, projetoNome);
  if (refusal) return { created: false, ...refusal };
  const problem = nameProblem(videoNome);
  if (problem) return { created: false, reason: 'invalid-name', message: problem };
  if (!tem(projeto.tipo, 'gravacao')) return novoVideoSemGravacao(projeto, projetoDir, videoNome, recording);
  if (recording === undefined) return { created: false, reason: 'recording-required', projeto: projeto.id };
  const source = path.resolve(recording);
  if (!fs.statSync(source, { throwIfNoEntry: false })?.isFile()) return { created: false, reason: 'recording-not-found', recording: source };

  const video = nfc(videoNome);
  // A Vídeo that exists keeps its one Original: a second recording is a second Vídeo.
  if (projeto.videos.some((v) => v.id === video)) return { created: false, reason: 'already-exists', projeto: projeto.id, video };
  const dir = path.join(projetoDir, VIDEOS, video);
  const original = `${ORIGINAL}/${nfc(path.basename(source))}`;
  fs.mkdirSync(path.join(dir, ORIGINAL), { recursive: true });
  // Created up front, so the ingest can save the sampler's JSON next to its frames.
  for (const sub of [PRINTS, FRAMES_VISAO_GERAL, FRAMES_ROSTO]) fs.mkdirSync(path.join(dir, ...sub.split('/')), { recursive: true });
  fs.copyFileSync(source, path.join(dir, ...original.split('/')), fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(path.join(dir, VIDEO_DOC), videoDocument(video, { status: 'Briefing', original, sections: SECTIONS }, new Date().toISOString()));
  recordVersion(dir);
  const kit = JSON.parse(fs.readFileSync(path.join(projetoDir, KIT), 'utf8'));
  return {
    created: true,
    projeto: projeto.id,
    video,
    original,
    path: `${PROJETOS}/${projeto.id}/${VIDEOS}/${video}`,
    briefing: { perguntas: QUESTIONS, lacunasDoKit: kitGaps(kit) },
  };
}

// What the Diretor records on a Vídeo as it moves: the Nível she chose, a new Status, a Gate
// opened (`"aberto"`: the Vídeo waits for her decision) or closed (`null`), and what to add to
// the metric counters. Anything else in the record is not hers to change here.
const RECORDABLE = ['nivel', 'status', 'gate', 'somar', ...HISTORY_RECORD.map(([key]) => key)];
const GATE_STATES = ['aberto', null];

function recordProblem(record) {
  if (!isObject(record)) return `must be a JSON object with ${RECORDABLE.join(', ')}`;
  const other = Object.keys(record).find((key) => !RECORDABLE.includes(key));
  if (other) return `${other} cannot be recorded here (${RECORDABLE.join(', ')})`;
  if ('nivel' in record && !NIVEIS.has(record.nivel)) return 'nivel must be 1 or 2';
  if ('gate' in record && !GATE_STATES.includes(record.gate)) return 'gate must be "aberto" (waiting for her) or null (closed)';
  for (const [key, check, problem] of HISTORY_RECORD) {
    if (record[key] != null && !check(record[key])) return `${key} ${problem}`;
  }
  if ('somar' in record) {
    if (!isObject(record.somar)) return 'somar must be an object of counters';
    for (const [key, value] of Object.entries(record.somar)) {
      if (!COUNTERS.includes(key)) return `somar.${key} is not a counter (${COUNTERS.join(', ')})`;
      if (!wholeCount(value)) return `somar.${key} must be a whole number, 0 or more`;
    }
  }
  return null;
}

// The Vídeo `videoNome` of the Projeto `projetoNome`, with its folder on disk (a Mac may
// store names decomposed), or the refusal to return.
// Of any kind: only for a caller that works on a Ficção Vídeo too.
export function findVideoOfAnyKind(folder, projetoNome, videoNome) {
  const { projeto, videosDir, refusal } = findProjetoVideos(folder, projetoNome);
  if (refusal) return { refusal };
  const videoFolder = subfolders(videosDir).find((name) => nfc(name) === nfc(videoNome));
  if (!videoFolder || !fs.existsSync(path.join(videosDir, videoFolder, VIDEO_DOC))) {
    return { refusal: { reason: 'unknown-video', projeto: projeto.id } };
  }
  return { projeto: projeto.id, tipo: projeto.tipo, video: nfc(videoFolder), dir: path.join(videosDir, videoFolder) };
}

// The same, for the commands of the `montagem`: a Vídeo of a Perspectiva without that Recurso is refused
// here, in one place, so no command takes it for a Vídeo it can montage.
export function findVideo(folder, projetoNome, videoNome) {
  const found = findVideoOfAnyKind(folder, projetoNome, videoNome);
  if (found.refusal || tem(found.tipo, 'montagem')) return found;
  const perspectiva = perspectivaDe(found.tipo);
  const message = perspectiva
    ? `this stage is not built for a ${perspectiva.nome} Vídeo yet: it goes as far as ${statusNames(found.tipo).findLast((name) => !isFinished(name))}`
    : `the tipo in the projeto.md of ${found.projeto} must be one of: ${TIPOS.join(', ')}`;
  return {
    refusal: {
      reason: semRecurso(found.tipo, 'montagem'), projeto: found.projeto, video: found.video, message,
    },
  };
}

export function findProjetoVideos(folder, projetoNome) {
  const state = estado(folder);
  const projeto = state.isEstudio && state.projetos?.find((p) => p.id === nfc(projetoNome));
  if (!projeto) return { refusal: { reason: 'unknown-projeto' } };
  return { projeto, videosDir: path.join(folder, PROJETOS, findProjeto(folder, projetoNome), VIDEOS) };
}

export const isShort = (record) => isLine(record?.videoLongo);

export const statusOf = (record) => (typeof record.status === 'string' ? nfc(record.status) : null);

export function findRecordedVideo(folder, projetoNome, videoNome) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal || tem(found.tipo, 'gravacao')) return found;
  return { refusal: { reason: semRecurso(found.tipo, 'gravacao'), projeto: found.projeto, video: found.video } };
}

// The Vídeo document of a found Vídeo (findVideo's {dir, projeto, video}): its text and its
// frontmatter record, or the 'invalid-document' refusal to return when it cannot be read.
export function readVideoRecord({ dir, projeto, video }) {
  try {
    const text = fs.readFileSync(path.join(dir, VIDEO_DOC), 'utf8');
    return { text, record: parseFrontmatter(text) };
  } catch (err) {
    return { refusal: { reason: 'invalid-document', projeto, video, message: err.message } };
  }
}

export function findPublishedNarrado(folder, projetoNome, videoNome, notPublishedMessage) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { refusal: found.refusal };
  const { projeto, video } = found;
  const { record, refusal: unreadable } = readVideoRecord(found);
  if (unreadable) return { refusal: unreadable };
  if (!tem(found.tipo, 'canal')) return { refusal: { reason: semRecurso(found.tipo, 'canal'), projeto, video } };
  if (record.url == null) return { refusal: { reason: 'not-published', projeto, video, message: notPublishedMessage } };
  return { found, record };
}

// Reads the Vídeo document's record in `dir`, lets `change` edit it in place and writes it back,
// the pt-BR body kept as is. Returns {data} (the record written) or {message} when the document's
// frontmatter is malformed, in which case nothing is written.
export function updateVideoRecord(dir, change) {
  const doc = path.join(dir, VIDEO_DOC);
  const text = fs.readFileSync(doc, 'utf8');
  let data;
  try {
    data = parseFrontmatter(text);
  } catch (err) {
    return { message: err.message };
  }
  change(data);
  fs.writeFileSync(doc, replaceFrontmatter(text, data));
  return { data };
}

const isFileInside = (dir, relative) => !path.isAbsolute(relative)
  && !relative.split('/').includes('..')
  && fs.statSync(path.join(dir, ...relative.split('/')), { throwIfNoEntry: false })?.isFile() === true;

export function registrarVideo(folder, projetoNome, videoNome, recordText, guardedFields = {}) {
  const { value: record, problem: notJson } = parseJson(recordText);
  if (notJson) return { recorded: false, reason: 'invalid-record', message: notJson };
  const problem = recordProblem(record);
  if (problem) return { recorded: false, reason: 'invalid-record', message: problem };
  const { projeto, tipo, video, dir, refusal } = findVideoOfAnyKind(folder, projetoNome, videoNome);
  if (refusal) return { recorded: false, ...refusal };
  const allowed = statusNames(tipo);
  if ('status' in record && !allowed.includes(record.status)) {
    return { recorded: false, reason: 'invalid-record', message: `status must be one of: ${allowed.join(', ')}` };
  }
  if (record.miniatura != null && !isFileInside(dir, record.miniatura)) {
    return { recorded: false, reason: 'invalid-record', message: 'miniatura must be a file inside the Vídeo folder, as entrega/miniatura-1.jpg' };
  }
  if (record.status === 'Publicado') {
    return { recorded: false, reason: 'invalid-record', message: 'status Publicado is recorded by publicar, with the URL of the published Vídeo' };
  }

  const { data, message } = updateVideoRecord(dir, (current) => {
    if ('nivel' in record) current.nivel = record.nivel;
    if ('status' in record) current.status = record.status;
    if ('gate' in record) current.gate = record.gate;
    for (const [key] of HISTORY_RECORD) if (key in record) current[key] = record[key];
    Object.assign(current, guardedFields);
    for (const [key, value] of Object.entries(record.somar ?? {})) current[key] = (current[key] ?? 0) + value;
  });
  if (!data) return { recorded: false, reason: 'invalid-document', projeto, video, message };
  const counters = Object.fromEntries(COUNTERS.map((key) => [key, data[key] ?? 0]));
  return { recorded: true, projeto, video, status: data.status, nivel: data.nivel, gate: data.gate ?? null, ...counters };
}

// `zona-do-rosto`: joins the Assistente de edição's per-frame face measurements into the
// Vídeo's Zona do rosto (`zona-do-rosto.json`), refusing any that miss part of the clip.
export function zonaDoRosto(folder, projetoNome, videoNome) {
  const { dir, refusal } = findRecordedVideo(folder, projetoNome, videoNome);
  if (refusal) return { measured: false, ...refusal };
  const read = (rel) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(dir, ...rel.split('/')), 'utf8'));
    } catch {
      return undefined;
    }
  };
  const samples = read(AMOSTRAS_ROSTO);
  if (samples === undefined) return { measured: false, reason: 'no-samples' };
  const result = measureZone(samples, read(MEDICOES_ROSTO));
  if (result.measured) fs.writeFileSync(path.join(dir, ZONA_DO_ROSTO), `${JSON.stringify(result, null, 2)}\n`);
  return result;
}

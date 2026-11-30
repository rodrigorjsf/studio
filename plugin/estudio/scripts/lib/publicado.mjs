import fs from 'node:fs';
import path from 'node:path';
import { estado, nfc, subfolders } from './estado.mjs';
import { parseFrontmatter } from './frontmatter.mjs';
import { PROJETOS, VIDEOS, VIDEO_DOC } from './layout.mjs';
import { findProjeto } from './projeto.mjs';
import { PERFORMANCE_RECORD } from './registro.mjs';
import { isHttpUrl, isIsoDate, isObject, parseJson } from './valores.mjs';
import { findVideo, readVideoRecord, updateVideoRecord } from './video.mjs';

const PUBLISHABLE = new Set(['Entregue', 'Publicado', 'Arquivado']);
const PUBLICATION_INPUT = ['url', 'publicadoEm'];

function publicationProblem(input) {
  if (!isObject(input)) return { reason: 'invalid-input', message: 'must be a JSON object with url and, optionally, publicadoEm' };
  const other = Object.keys(input).find((key) => !PUBLICATION_INPUT.includes(key));
  if (other) return { reason: 'invalid-input', message: `${other} cannot be recorded here (${PUBLICATION_INPUT.join(', ')})` };
  if (!isHttpUrl(input.url)) return { reason: 'invalid-url', message: 'url must be the web address of the published Vídeo, such as https://www.youtube.com/watch?v=…' };
  if (input.publicadoEm != null && !isIsoDate(input.publicadoEm)) return { reason: 'invalid-input', message: 'publicadoEm must be a date (ISO), such as 2026-12-01' };
  return null;
}

function statusOf(record) {
  return typeof record.status === 'string' ? nfc(record.status) : null;
}

export function publicar(folder, projetoNome, videoNome, inputText) {
  const { value: input, problem: notJson } = parseJson(inputText);
  if (notJson) return { published: false, reason: 'invalid-input', message: notJson };
  const problem = publicationProblem(input);
  if (problem) return { published: false, ...problem };
  const { projeto, video, dir, refusal } = findVideo(folder, projetoNome, videoNome);
  if (refusal) return { published: false, ...refusal };
  const { record, refusal: unreadable } = readVideoRecord({ dir, projeto, video });
  if (unreadable) return { published: false, ...unreadable };
  const status = statusOf(record);
  if (!PUBLISHABLE.has(status)) return { published: false, reason: 'not-delivered', projeto, video, status };

  const publicadoEm = input.publicadoEm ?? new Date().toISOString();
  const { data, message } = updateVideoRecord(dir, (current) => {
    if (status !== 'Arquivado') {
      current.status = 'Publicado';
      current.gate = null;
    }
    current.url = input.url;
    current.publicadoEm = publicadoEm;
  });
  if (!data) return { published: false, reason: 'invalid-document', projeto, video, message };
  return { published: true, projeto, video, status: data.status, url: data.url, publicadoEm: data.publicadoEm };
}

const performanceOf = (data) => Object.fromEntries(PERFORMANCE_RECORD.map(([key]) => [key, data[key] ?? null]));

function performanceProblem(input) {
  const shape = `a JSON object with at least one of ${PERFORMANCE_RECORD.map(([key]) => key).join(', ')}`;
  if (!isObject(input) || Object.keys(input).length === 0) return `must be ${shape}`;
  for (const [key, value] of Object.entries(input)) {
    const field = PERFORMANCE_RECORD.find(([name]) => name === key);
    if (!field) return `${key} cannot be recorded here; ${shape}`;
    if (value !== null && !field[1](value)) return `${key} ${JSON.stringify(value)} ${field[2]}`;
  }
  return null;
}

export function registrarDesempenho(folder, projetoNome, videoNome, inputText) {
  const { value: input, problem: notJson } = parseJson(inputText);
  if (notJson) return { recorded: false, reason: 'invalid-input', message: notJson };
  const problem = performanceProblem(input);
  if (problem) return { recorded: false, reason: 'invalid-input', message: problem };
  const { projeto, video, dir, refusal } = findVideo(folder, projetoNome, videoNome);
  if (refusal) return { recorded: false, ...refusal };
  const { record, refusal: unreadable } = readVideoRecord({ dir, projeto, video });
  if (unreadable) return { recorded: false, ...unreadable };
  if (record.url == null) return { recorded: false, reason: 'not-published', projeto, video, status: statusOf(record) };

  const { data, message } = updateVideoRecord(dir, (current) => {
    Object.assign(current, input);
  });
  if (!data) return { recorded: false, reason: 'invalid-document', projeto, video, message };
  return { recorded: true, projeto, video, status: data.status, url: data.url, desempenho: performanceOf(data) };
}

const startedAt = (entry) => (Number.isNaN(Date.parse(entry.iniciadoEm)) ? Infinity : Date.parse(entry.iniciadoEm));

export function historico(folder, projetoNome) {
  const state = estado(folder);
  const projeto = state.isEstudio && state.projetos?.find((p) => p.id === nfc(projetoNome));
  if (!projeto) return { read: false, reason: 'unknown-projeto' };
  const videosDir = path.join(folder, PROJETOS, findProjeto(folder, projetoNome), VIDEOS);
  const entries = [];
  for (const name of subfolders(videosDir)) {
    const doc = path.join(videosDir, name, VIDEO_DOC);
    if (!fs.existsSync(doc)) continue;
    let data;
    try {
      data = parseFrontmatter(fs.readFileSync(doc, 'utf8'));
    } catch (err) {
      return { read: false, reason: 'invalid-document', projeto: projeto.id, video: nfc(name), message: err.message };
    }
    entries.push({
      video: nfc(name),
      iniciadoEm: data.iniciadoEm,
      status: typeof data.status === 'string' ? nfc(data.status) : null,
      tema: data.tema ?? null,
      foco: data.foco ?? null,
      fontes: data.fontes ?? [],
      titulo: data.titulo ?? null,
      miniatura: data.miniatura ?? null,
      publicadoEm: data.publicadoEm ?? null,
      url: data.url ?? null,
      desempenho: performanceOf(data),
      path: `${PROJETOS}/${projeto.id}/${VIDEOS}/${nfc(name)}`,
    });
  }
  const videos = entries
    .sort((a, b) => startedAt(a) - startedAt(b) || a.video.localeCompare(b.video, 'pt-BR'))
    .map(({ iniciadoEm, ...entry }) => entry);
  return { read: true, projeto: projeto.id, tipo: projeto.tipo, videos };
}

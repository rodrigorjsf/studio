import fs from 'node:fs';
import path from 'node:path';
import { apostaOf, readEarlierPromises } from './aposta.mjs';
import { comparisonsOf, measurementOf } from './comparacao.mjs';
import { nfc, subfolders } from './estado.mjs';
import { evidenceOf, validationOf } from './evidencia.mjs';
import { hypothesisOf } from './hipotese.mjs';
import { PROJETOS, VIDEOS, VIDEO_DOC } from './layout.mjs';
import {
  dismissedMarksOf, isMarkName, MARK_RULE, marksIn, PERFORMANCE_RECORD,
} from './registro.mjs';
import { layoutResultsOf } from './resultado-dos-layouts.mjs';
import { testsOf } from './teste-do-youtube.mjs';
import { traitsOf, varietyStagesOf } from './variedade-tracos.mjs';
import { isHttpUrl, isIsoDate, isObject, parseJson } from './valores.mjs';
import {
  findProjetoVideos, findVideo, isShort, readVideoRecord, statusOf, updateVideoRecord,
} from './video.mjs';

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

const DISMISSAL_INPUT = 'dispensar';
const dismissalProblem = (value) => (Array.isArray(value) && value.length > 0 && value.every(isMarkName)
  ? null
  : `${DISMISSAL_INPUT} must be a list with at least one mark, each ${MARK_RULE}`);

function performanceProblem(input) {
  const shape = `a JSON object with at least one of ${[...PERFORMANCE_RECORD.map(([key]) => key), DISMISSAL_INPUT].join(', ')}`;
  if (!isObject(input) || Object.keys(input).length === 0) return `must be ${shape}`;
  for (const [key, value] of Object.entries(input)) {
    if (key === DISMISSAL_INPUT) {
      const problem = dismissalProblem(value);
      if (problem) return problem;
      continue;
    }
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

  const { [DISMISSAL_INPUT]: toDismiss = [], ...numbers } = input;
  const { data, message } = updateVideoRecord(dir, (current) => {
    Object.assign(current, numbers);
    if (toDismiss.length > 0) current.lembretesDispensados = marksIn([...dismissedMarksOf(current), ...toDismiss]);
  });
  if (!data) return { recorded: false, reason: 'invalid-document', projeto, video, message };
  return {
    recorded: true, projeto, video, status: data.status, url: data.url, desempenho: performanceOf(data), lembretesDispensados: dismissedMarksOf(data),
  };
}

const varietyOf = (record, dir) => (isShort(record) ? { tracos: null, variedade: null } : { tracos: traitsOf(dir), variedade: varietyStagesOf(dir) });

const startedAt = (entry) => (Number.isNaN(Date.parse(entry.iniciadoEm)) ? Infinity : Date.parse(entry.iniciadoEm));

export function historico(folder, projetoNome) {
  const { projeto, videosDir, refusal } = findProjetoVideos(folder, projetoNome);
  if (refusal) return { read: false, ...refusal };
  const entries = [];
  for (const name of subfolders(videosDir)) {
    if (!fs.existsSync(path.join(videosDir, name, VIDEO_DOC))) continue;
    const video = nfc(name);
    const { record, refusal: unreadable } = readVideoRecord({ dir: path.join(videosDir, name), projeto: projeto.id, video });
    if (unreadable) return { read: false, ...unreadable };
    const evidence = evidenceOf(record);
    entries.push({
      video,
      iniciadoEm: record.iniciadoEm,
      status: statusOf(record),
      videoLongo: isShort(record) ? nfc(record.videoLongo) : null,
      tema: record.tema ?? null,
      foco: record.foco ?? null,
      nicho: record.nicho ?? null,
      nichoMotivo: record.nichoMotivo ?? null,
      aposta: apostaOf(record),
      promessaConfirmadaEm: record.promessaConfirmadaEm ?? null,
      promessasAnteriores: readEarlierPromises(path.join(videosDir, name)).anteriores ?? [],
      ...evidence,
      ...(record.tema == null ? { validacao: null, faltam: [] } : validationOf(evidence)),
      fontes: record.fontes ?? [],
      titulo: record.titulo ?? null,
      miniatura: record.miniatura ?? null,
      publicadoEm: record.publicadoEm ?? null,
      url: record.url ?? null,
      desempenho: performanceOf(record),
      hipotese: hypothesisOf(record),
      testes: testsOf(path.join(videosDir, name)),
      ...(projeto.tipo === 'narrado' && varietyOf(record, path.join(videosDir, name))),
      path: `${PROJETOS}/${projeto.id}/${VIDEOS}/${video}`,
    });
  }
  const ordered = entries.sort((a, b) => startedAt(a) - startedAt(b) || a.video.localeCompare(b.video, 'pt-BR'));
  const comparisons = comparisonsOf(ordered);
  const videos = ordered.map(({ iniciadoEm, ...entry }, index) => ({ ...entry, comparacao: comparisons[index] }));
  return {
    read: true,
    projeto: projeto.id,
    tipo: projeto.tipo,
    videos,
    medicao: measurementOf(ordered),
    ...(projeto.tipo === 'narrado' && { layouts: layoutResultsOf(ordered) }),
  };
}

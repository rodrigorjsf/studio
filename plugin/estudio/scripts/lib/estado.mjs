// `estado`: reads an Estúdio folder, validates every document it knows, and reports each
// Projeto's and Vídeo's Status, what waits for the Criadora, and the next step.
import fs from 'node:fs';
import path from 'node:path';
import { APOSTA_RECORD, PROMESSA_RECORD, readEarlierPromises } from './aposta.mjs';
import { unansweredSections } from './briefing.mjs';
import { APPROVAL_STATES } from './conferencia.mjs';
import { fichasOf } from './ficha.mjs';
import { parseFrontmatter } from './frontmatter.mjs';
import { transcriptProblem, zonaProblem } from './ingest.mjs';
import {
  deliversLongVideo, kitOfVideo, retiredVoiceOf, validateKit,
} from './kit.mjs';
import { browserReach } from './navegador.mjs';
import { readNotion } from './notion.mjs';
import { readPerfil } from './perfil.mjs';
import { declaredTipo, tipoProblem } from './tipo.mjs';
import { platformReferenceState } from './plataforma.mjs';
import { priceTableState } from './precos.mjs';
import { readRascunhos } from './rascunho-issue.mjs';
import {
  APROVACOES_AUTOMATICAS, CADERNO, DECISAO, KIT, MARKER, PALAVRAS, PERFIL, PLANO, PROJETO_DOC, PROJETOS, PROMESSAS_ANTERIORES, REVISAO, SCHEMA_VERSION, VIDEO_DOC, VIDEO_KIT, VIDEOS, ZONA_DO_ROSTO,
} from './layout.mjs';
import {
  DISMISSAL_RECORD, EVIDENCE_ORIGIN_RECORD, HISTORY_RECORD, HYPOTHESIS_RECORD, PERFORMANCE_ORIGIN_RECORD, PERFORMANCE_RECORD, PUBLICATION_RECORD, VIDIQ_QUERIES_RECORD,
} from './registro.mjs';
import { dueMarkOf, remindersOf } from './lembretes.mjs';
import { SHORTS_PER_TOPIC } from './limites.mjs';
import { SCRIPT_INVALID, readScript, scriptState } from './roteiro-de-ficcao.mjs';
import { seriesOf } from './serie.mjs';
import { untoldVersionChanges, videoFolderOf } from './versao-do-plugin.mjs';
import { byName, isIsoDate, isLine, isNonNegativeNumber, nowOf, wholeCount } from './valores.mjs';

// Files an OS or Claude drops into any folder; they do not make a folder "not empty".
const IGNORABLE = new Set(['Thumbs.db', 'desktop.ini']);
const isIgnorable = (name) => name.startsWith('.') || IGNORABLE.has(name);

// The Esteira's Status values, in order: whose turn each one is, and whether the Vídeo is
// finished (delivered or archived). Briefing and Revisão are the Criadora's turn by nature;
// in any other Status a Vídeo waits for her only while its document says `gate: aberto`
// (the Diretor opened a Gate — Plano, Quadros de estilo, credits, Higgsedit — and awaits her decision).
const STATUSES = new Map([
  ['Briefing', { waitsForCriadora: true, finished: false }],
  ['Ideia', { waitsForCriadora: true, finished: false }],
  ['Pesquisa', { waitsForCriadora: false, finished: false }],
  ['Roteiro', { waitsForCriadora: false, finished: false }],
  ['Narração', { waitsForCriadora: false, finished: false }],
  ['Planejamento', { waitsForCriadora: false, finished: false }],
  ['Construção', { waitsForCriadora: false, finished: false }],
  ['QC interno', { waitsForCriadora: false, finished: false }],
  ['Revisão', { waitsForCriadora: true, finished: false }],
  ['Ajustes', { waitsForCriadora: false, finished: false }],
  ['Aprovado', { waitsForCriadora: false, finished: false }],
  ['Entregue', { waitsForCriadora: false, finished: true }],
  ['Publicado', { waitsForCriadora: false, finished: true }],
  ['Arquivado', { waitsForCriadora: false, finished: true }],
]);
export const NIVEIS = new Set([1, 2]);
// Her three decisions on a version of the edit, at the review Gate.
export const DECISIONS = ['aprovar', 'aprovar-com-ajustes', 'pedir-mudancas'];
// The Vídeo document's metric counters: questions asked, Gates opened, Gates Autonomia approved,
// and the internal Crítico loop's turns with what they cost (tokens and seconds of persona runs).
export const COUNTERS = ['perguntas', 'gates', 'aprovacoesAutomaticas', 'turnosInternos', 'tokensInternos', 'segundosInternos'];
export const STATUS_NAMES = [...STATUSES.keys()];
export const BUILDING = new Set(['Construção', 'QC interno', 'Ajustes']);
const NARRADO_ONLY_STATUSES = ['Ideia', 'Pesquisa', 'Roteiro', 'Narração'];
// A Ficção Vídeo stops at its approved script: the stages after it are not built for fiction yet.
const FICCAO_STATUSES = ['Ideia', 'Roteiro', 'Arquivado'];
export const statusNames = (tipo) => STATUS_NAMES.filter((name) => {
  if (tipo === 'ficcao') return FICCAO_STATUSES.includes(name);
  if (tipo === 'narrado') return name !== 'Briefing';
  if (tipo === 'gravado') return !NARRADO_ONLY_STATUSES.includes(name);
  return true;
});
export { wholeCount };
export const DELIVERED_STATUSES = new Set(['Entregue', 'Publicado']);

// The Vídeo document's record fields other than Status, Rodada and Nível, each checked only
// when present and not empty (older Vídeo documents have none of them).
const VIDEO_RECORD = [
  ...COUNTERS.map((key) => [key, wholeCount, 'must be a whole number, 0 or more']),
  ['creditosEstimados', isNonNegativeNumber, 'must be a number of credits, 0 or more'],
  ['creditosGastos', isNonNegativeNumber, 'must be a number of credits, 0 or more'],
  ['creditosAprovadosEm', isIsoDate, 'must be a date (ISO)'],
  ['creditosParadosEm', isIsoDate, 'must be a date (ISO)'],
  ['custoEstimado', isNonNegativeNumber, 'must be an amount in dollars, 0 or more'],
  ['custoGasto', isNonNegativeNumber, 'must be an amount in dollars, 0 or more'],
  ['custoAprovadoEm', isIsoDate, 'must be a date (ISO)'],
  ['custoParadoEm', isIsoDate, 'must be a date (ISO)'],
  ['higgseditCreditosEstimados', isNonNegativeNumber, 'must be a number of credits, 0 or more'],
  ['higgseditCreditosGastos', isNonNegativeNumber, 'must be a number of credits, 0 or more'],
  ['higgseditAprovadoEm', isIsoDate, 'must be a date (ISO)'],
  ['higgseditParadoEm', isIsoDate, 'must be a date (ISO)'],
  ['iniciadoEm', isIsoDate, 'must be a date (ISO)'],
  ['entregueEm', isIsoDate, 'must be a date (ISO)'],
  ['arquivadoEm', isIsoDate, 'must be a date (ISO)'],
  ['videoLongo', isLine, 'must be the name of the long Vídeo, in one line'],
  ...PUBLICATION_RECORD,
  ...PERFORMANCE_RECORD,
  ...PERFORMANCE_ORIGIN_RECORD,
  ...DISMISSAL_RECORD,
  ...HYPOTHESIS_RECORD,
  ...HISTORY_RECORD,
  ...EVIDENCE_ORIGIN_RECORD,
  ...VIDIQ_QUERIES_RECORD,
  ...APOSTA_RECORD,
  ...PROMESSA_RECORD,
];
// The numbers of one delivered Vídeo, for the Projeto's metrics: its counters, its Rodadas and
// the minutes from `novo-video` to the Entrega. Null when it cannot be measured: not delivered
// yet (its numbers are not final), or without valid dates (delivered before the studio kept them).
const round1 = (n) => Math.round(n * 10) / 10;
function measurement(video, data) {
  if (!isFinished(video.status) || !isIsoDate(data.iniciadoEm) || !isIsoDate(data.entregueEm)) return null;
  const minutos = (Date.parse(data.entregueEm) - Date.parse(data.iniciadoEm)) / 60000;
  if (minutos < 0 || COUNTERS.some((key) => data[key] != null && !wholeCount(data[key]))) return null;
  const counters = Object.fromEntries(COUNTERS.map((key) => [key, data[key] ?? 0]));
  return { video: video.id, ...counters, rodadas: video.rodada ?? 0, minutosAteEntrega: round1(minutos), iniciadoEm: data.iniciadoEm };
}

// A Projeto's metrics: how many delivered Vídeos were measured, the average of each number over
// them (null before the first), and each Vídeo's own numbers in the order it was started, so her
// first and second Vídeos can be compared.
function metrics(measured) {
  const porVideo = [...measured]
    .sort((a, b) => Date.parse(a.iniciadoEm) - Date.parse(b.iniciadoEm))
    .map(({ iniciadoEm, ...numbers }) => numbers);
  if (porVideo.length === 0) return { videos: 0, medias: null, porVideo };
  const keys = Object.keys(porVideo[0]).filter((key) => key !== 'video');
  const average = (key) => round1(porVideo.reduce((sum, v) => sum + v[key], 0) / porVideo.length);
  return { videos: porVideo.length, medias: Object.fromEntries(keys.map((key) => [key, average(key)])), porVideo };
}

// The automatic approvals already recorded in the Vídeo folder `dir`: {aprovacoes} (none yet: [])
// or {problem} when the record is damaged, so a new entry never erases the old ones.
export function readAutomaticApprovals(dir) {
  const file = path.join(dir, APROVACOES_AUTOMATICAS);
  if (!fs.existsSync(file)) return { aprovacoes: [] };
  try {
    const { aprovacoes } = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(aprovacoes)) return { aprovacoes };
  } catch {
    // reported below
  }
  return { problem: `${APROVACOES_AUTOMATICAS} is not a list of automatic approvals` };
}

// Delivered or archived: the Vídeo's work is done.
export const isFinished = (status) => STATUSES.get(status)?.finished === true;

// Mac file systems hand back decomposed accents (NFD); report every name composed (NFC)
// so "Lançamento" is the same string on Mac, Windows and Linux.
export const nfc = (name) => name.normalize('NFC');

// A folder's subfolders (Projetos, Vídeos), hidden and system ones left out, in pt-BR order.
export function subfolders(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !isIgnorable(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => byName(nfc(a), nfc(b)));
}

export function filesWithExtension(dir, extensions) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => extensions.has(path.extname(name).toLowerCase()))
    .map(nfc)
    .sort();
}

// The versions of a Vídeo's edit, `revisao/v01`, `revisao/v02`…, oldest first.
const VERSION = /^v(\d{2,})$/;
export function versions(videoDir) {
  return subfolders(path.join(videoDir, REVISAO))
    .filter((name) => VERSION.test(name))
    .sort((a, b) => Number(VERSION.exec(a)[1]) - Number(VERSION.exec(b)[1]));
}
export const versionNumber = (name) => Number(VERSION.exec(name)[1]);
export const versionName = (n) => `v${String(n).padStart(2, '0')}`;
// The file holding her decision on the version `name` (absent while her review is pending).
export const decisionFile = (videoDir, name) => path.join(videoDir, REVISAO, name, DECISAO);

// Where a Caderno lives in `dir` (the Estúdio folder or a Projeto's) and whether it has been
// written yet; the Diretor hands the path to every persona, which reads it when it exists.
const cadernoOf = (dir) => ({ caminho: path.join(dir, CADERNO), existe: fs.existsSync(path.join(dir, CADERNO)) });

export function estado(folder) {
  const isEmpty = fs.readdirSync(folder).filter((name) => !isIgnorable(name)).length === 0;
  const isEstudio = fs.existsSync(path.join(folder, MARKER));
  if (!isEstudio) return { folder, isEstudio, isEmpty, errors: [], nextStep: { action: 'criar-estudio' } };

  const errors = [];
  const now = nowOf();
  const reminders = [];
  const rel = (file) => nfc(path.relative(folder, file).split(path.sep).join('/'));
  const fail = (file, message) => errors.push({ file: rel(file), message });
  // The Página Notion links and the Resumo Notion of a Projeto or Vídeo folder, validated.
  const notion = (dir) => {
    const { problems, state } = readNotion(dir);
    problems.forEach((p) => fail(p.file, p.message));
    return state;
  };

  const readJson = (file) => {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      fail(file, `not valid JSON (${err.message})`);
      return null;
    }
  };
  const readDoc = (file) => {
    try {
      return parseFrontmatter(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      fail(file, err.message);
      return null;
    }
  };

  const markerFile = path.join(folder, MARKER);
  const marker = readJson(markerFile);
  if (marker && marker.schemaVersion !== SCHEMA_VERSION) {
    fail(markerFile, `schemaVersion ${JSON.stringify(marker.schemaVersion)} is not supported (expected ${SCHEMA_VERSION})`);
  }

  const perfilFile = path.join(folder, PERFIL);
  let perfil = { present: fs.existsSync(perfilFile) };
  const perfilData = perfil.present ? readDoc(perfilFile) : null;
  if (perfilData) {
    const { messages, fields } = readPerfil(perfilData);
    messages.forEach((message) => fail(perfilFile, message));
    perfil = { ...perfil, ...fields };
  }

  const projetos = subfolders(path.join(folder, PROJETOS)).map((name) => {
    const dir = path.join(folder, PROJETOS, name);
    const briefing = path.join(dir, PROJETO_DOC);
    // `incompleto` while a section still waits for her answer: the Grilling was interrupted.
    let briefingState = 'incompleto';
    let tipo = null;
    if (fs.existsSync(briefing)) {
      const briefingData = readDoc(briefing);
      if (briefingData) {
        const declared = declaredTipo(briefingData);
        if (tipoProblem(declared)) fail(briefing, `tipo ${JSON.stringify(declared)} ${tipoProblem(declared)}`);
        else tipo = declared;
        if (unansweredSections(fs.readFileSync(briefing, 'utf8')) === 0) briefingState = 'completo';
      }
    } else fail(briefing, 'missing: every Projeto needs its briefing document');

    // The Kit's state: `pendente` (no kit.json yet), `invalido`, `aguardando-aprovacao`
    // (valid, its approval Gate still open) or `ok` (approved: the Projeto is usable).
    const kitFile = path.join(dir, KIT);
    let kit = 'pendente';
    let vozAposentada = null;
    if (fs.existsSync(kitFile)) {
      const data = readJson(kitFile);
      vozAposentada = retiredVoiceOf(data);
      const problems = data === null ? null : validateKit(data, dir, tipo);
      problems?.forEach((message) => fail(kitFile, message));
      if (problems === null || problems.length > 0) kit = 'invalido';
      else kit = data.aprovadoEm ? 'ok' : 'aguardando-aprovacao';
    }

    const measured = [];
    const dueMarks = [];
    const longVideos = new Set();
    const videos = subfolders(path.join(dir, VIDEOS)).map((videoName) => {
      const doc = path.join(dir, VIDEOS, videoName, VIDEO_DOC);
      const video = {
        id: nfc(videoName), status: null, videoLongo: null, rodada: null, nivel: null, briefing: 'completo',
        ingest: { transcricao: false, zonaDoRosto: false }, plano: 'ausente', quadros: 'ausentes', versao: null,
        aprovacoesAutomaticas: [], notion: notion(path.join(dir, VIDEOS, videoName)), waitingForCriadora: false,
      };
      // The ingest, as far as it went: a Vídeo interrupted midway resumes from what is missing.
      const videoFile = (rel) => path.join(dir, VIDEOS, videoName, ...rel.split('/'));
      const ingested = (rel, problemOf) => {
        const data = fs.existsSync(videoFile(rel)) ? readJson(videoFile(rel)) : null;
        const problem = data === null ? 'absent' : problemOf(data);
        if (problem && problem !== 'absent') fail(videoFile(rel), problem);
        return !problem;
      };
      video.ingest.transcricao = ingested(PALAVRAS, transcriptProblem);
      video.ingest.zonaDoRosto = ingested(ZONA_DO_ROSTO, zonaProblem);
      // The Plano and its Quadros de estilo: `rascunho` until `aprovar-plano` stamps them.
      // Whether they break a rule is `plano`'s to check, against the transcript and the face.
      const planoFile = videoFile(PLANO);
      const planoData = fs.existsSync(planoFile) ? readJson(planoFile) : null;
      if (planoData !== null && (typeof planoData !== 'object' || Array.isArray(planoData))) fail(planoFile, 'must be a JSON object');
      else if (planoData !== null) {
        video.plano = planoData.aprovadoEm ? 'aprovado' : 'rascunho';
        if (planoData.quadrosAprovadosEm) video.quadros = 'aprovados';
        else if (Array.isArray(planoData.quadros) && planoData.quadros.length > 0) video.quadros = 'rascunho';
      }
      // The latest version of the edit and her decision on it (null while her review is pending).
      const latest = versions(path.join(dir, VIDEOS, videoName)).at(-1);
      if (latest) {
        const file = decisionFile(path.join(dir, VIDEOS, videoName), latest);
        const decided = fs.existsSync(file) ? readJson(file) : null;
        if (decided !== null && !DECISIONS.includes(decided?.decisao)) fail(file, `decisao must be one of: ${DECISIONS.join(', ')}`);
        video.versao = { nome: latest, decisao: DECISIONS.includes(decided?.decisao) ? decided.decisao : null };
      }
      // The Gates the Diretor approved on her behalf (`aprovar-automatico`), so he can always tell her.
      const automatic = readAutomaticApprovals(path.join(dir, VIDEOS, videoName));
      if (automatic.problem) fail(videoFile(APROVACOES_AUTOMATICAS), automatic.problem);
      else video.aprovacoesAutomaticas = automatic.aprovacoes;
      const earlierPromises = readEarlierPromises(path.join(dir, VIDEOS, videoName));
      if (earlierPromises.problem) fail(videoFile(PROMESSAS_ANTERIORES), earlierPromises.problem);
      // The Vídeo's own Kit (its Kit snapshot), when it has one, is held to the same schema.
      const ownKit = path.join(dir, VIDEOS, videoName, VIDEO_KIT);
      const ownKitData = fs.existsSync(ownKit) ? readJson(ownKit) : null;
      if (ownKitData !== null) validateKit(ownKitData, dir, tipo).forEach((message) => fail(ownKit, message));
      if (tipo === 'ficcao') {
        const read = readScript(path.join(dir, VIDEOS, videoName));
        read.problems?.forEach((message) => fail(read.file, message));
        video.roteiro = scriptState(read);
      }
      if (!fs.existsSync(doc)) {
        fail(doc, 'missing: every Vídeo needs its document');
        return video;
      }
      const data = readDoc(doc);
      if (!data) return video;
      // `incompleto` while a section of the Vídeo's short briefing still waits for her answer.
      if (unansweredSections(fs.readFileSync(doc, 'utf8')) > 0) video.briefing = 'incompleto';
      const status = typeof data.status === 'string' ? nfc(data.status) : data.status;
      if (!statusNames(tipo).includes(status)) {
        fail(doc, `status ${JSON.stringify(data.status ?? null)} is not one of: ${statusNames(tipo).join(', ')}`);
      } else {
        video.status = status;
        const { waitsForCriadora, finished } = STATUSES.get(status);
        video.waitingForCriadora = waitsForCriadora || (!finished && data.gate === 'aberto');
      }
      if (data.rodada != null && !(Number.isInteger(data.rodada) && data.rodada >= 0)) {
        fail(doc, `rodada ${JSON.stringify(data.rodada)} must be a whole number`);
      } else video.rodada = data.rodada ?? null;
      if (data.nivel != null && !NIVEIS.has(data.nivel)) {
        fail(doc, `nivel ${JSON.stringify(data.nivel)} must be 1 or 2`);
      } else video.nivel = data.nivel ?? null;
      for (const [key, check, problem] of VIDEO_RECORD) {
        if (data[key] != null && !check(data[key])) fail(doc, `${key} ${JSON.stringify(data[key])} ${problem}`);
      }
      if (video.status === 'Publicado' && (data.url == null || data.publicadoEm == null)) {
        fail(doc, 'a Publicado Vídeo needs its url and publicadoEm');
      }
      if (isLine(data.videoLongo)) video.videoLongo = nfc(data.videoLongo);
      else if (tipo === 'narrado' && deliversLongVideo(kitOfVideo(path.join(dir, VIDEOS, videoName)))) longVideos.add(video);
      const numbers = measurement(video, data);
      if (numbers) measured.push(numbers);
      const marco = tipo === 'narrado' ? dueMarkOf(video.status, data, now) : null;
      if (marco) dueMarks.push({ video: video.id, videoLongo: video.videoLongo, marco });
      return video;
    });
    if (tipo === 'narrado') addShortsStillToMake(videos, longVideos);
    reminders.push(...remindersOf(nfc(name), dueMarks));
    return {
      id: nfc(name), tipo, briefing: briefingState, kit, ...(vozAposentada ? { vozAposentada } : {}), caderno: cadernoOf(dir), notion: notion(dir), videos, metricas: metrics(measured), ...(tipo === 'ficcao' && castOf(dir, fail)),
    };
  });

  const waiting = projetos.flatMap((projeto) => projeto.videos
    .filter((video) => video.waitingForCriadora)
    .map((video) => ({ projeto: projeto.id, video: video.id, status: video.status })));

  // Delivered Vídeos whose Kit learnings she has not answered yet (`arquivar` archives them).
  const aprendizadosPendentes = projetos.flatMap((projeto) => projeto.videos
    .filter((video) => DELIVERED_STATUSES.has(video.status))
    .map((video) => ({ projeto: projeto.id, video: video.id })));

  // The Rascunhos de issue with no decision yet: the close of a Vídeo offers them to her (never a Gate Autonomia approves).
  const drafts = readRascunhos(folder);
  drafts.problems.forEach((p) => fail(p.file, p.message));
  const rascunhosPendentes = drafts.rascunhos
    .filter((d) => d.decisao === null)
    .map(({ id, tipo, titulo, arquivo }) => ({ id, tipo, titulo, arquivo }));

  return {
    folder, isEstudio, isEmpty, errors, perfil, painel: browserReach(), caderno: cadernoOf(folder), projetos, waiting, aprendizadosPendentes, rascunhosPendentes, lembretesDeNumeros: reminders,
    // The bundled platform reference of the Texto do post: `desatualizada` once its newest `sourced:` date is over 6 months old.
    referenciaDePlataforma: platformReferenceState(),
    tabelaDePrecos: priceTableState(),
    nextStep: nextStep({ errors, perfil, projetos, waiting }),
  };
}

// The series and the characters of a Ficção Projeto, with how far each sheet is.
const castOf = (dir, fail) => {
  const series = seriesOf(dir);
  const names = series.map(({ nome }) => nome);
  const fichas = fichasOf(dir, names);
  [...series, ...fichas].forEach(({ file, problems }) => problems.forEach((message) => fail(file, message)));
  return {
    series: names,
    personagens: fichas.map(({ nome, situacao, abertos }) => ({ nome, situacao: situacao ?? SCRIPT_INVALID, abertos: abertos?.length ?? null })),
  };
};

function addShortsStillToMake(videos, longVideos) {
  videos
    .filter((video) => longVideos.has(video) && BUILDING.has(video.status))
    .forEach((video) => {
      const shorts = videos.filter((other) => other.videoLongo === video.id && other.status !== 'Arquivado');
      video.curtosFaltando = Math.max(0, SHORTS_PER_TOPIC - shorts.length);
    });
}

// The published Vídeos whose files a stage of the cleanup already lets go: a notice, like the others.
// Loaded only here, because the cleanup reads what this module exports.
async function releasedCleanups(folder, projetos) {
  const { releasedCleanupsOf } = await import('./limpeza.mjs');
  const { usesIn } = await import('./limpeza-usos.mjs');
  const now = nowOf();
  const usersOf = usesIn(folder, now);
  return subfolders(path.join(folder, PROJETOS)).flatMap((name) => {
    const { id, tipo } = projetos.find((projeto) => projeto.id === nfc(name));
    return releasedCleanupsOf(folder, { projeto: id, dir: path.join(folder, PROJETOS, name), tipo }, now, usersOf).map((cleanup) => ({ projeto: id, ...cleanup }));
  });
}

// The `estado` subcommand: the state, plus each change of the plugin's version on a Vídeo in
// progress, reported once (versao-do-plugin.mjs). The Diretor tells her in one line and goes on:
// a notice is never an error, a Gate or a Vídeo waiting for her, so it changes no next step.
// Kept apart from estado(), which the other commands call to find a Projeto or a Vídeo and
// which must not mark a change as told.
export async function estadoDaSessao(folder) {
  const state = estado(folder);
  if (!state.isEstudio) return state;
  const avisosDeVersao = state.projetos.flatMap((projeto) => projeto.videos
    .filter((video) => video.status && !isFinished(video.status))
    .flatMap((video) => {
      const dir = videoFolderOf(folder, projeto.id, video.id);
      return dir ? untoldVersionChanges(dir).map((mudanca) => ({ projeto: projeto.id, video: video.id, ...mudanca })) : [];
    }));
  const { cleanedStagesOf } = await import('./limpeza-etapas.mjs');
  // `limpo`, only on a Vídeo whose files a cleanup deleted: the stages that left the disk.
  const projetos = state.projetos.map((projeto) => ({
    ...projeto,
    videos: projeto.videos.map((video) => {
      const dir = videoFolderOf(folder, projeto.id, video.id);
      const limpo = dir ? cleanedStagesOf(dir) : [];
      return limpo.length > 0 ? { ...video, limpo } : video;
    }),
  }));
  return { ...state, projetos, avisosDeVersao, limpezasLiberadas: await releasedCleanups(folder, projetos) };
}

// One next step, in the order the Esteira needs them: a broken document first, then the
// Perfil, a first Projeto, an unfinished Grilling (briefing or Kit), a Kit awaiting her approval, a Vídeo waiting for her, a Vídeo in progress,
// and finally a new Vídeo.
function nextStep({ errors, perfil, projetos, waiting }) {
  if (errors.length > 0) return { action: 'corrigir-erros' };
  if (!perfil.present) return { action: 'perfil' };
  if (projetos.length === 0) return { action: 'novo-projeto' };
  const unfinished = projetos.find((projeto) => projeto.kit === 'pendente' || projeto.briefing === 'incompleto');
  if (unfinished) return { action: 'concluir-projeto', projeto: unfinished.id };
  const unapproved = projetos.find((projeto) => projeto.kit === 'aguardando-aprovacao');
  if (unapproved) return { action: 'aprovar-kit', projeto: unapproved.id };
  if (waiting.length > 0) return { action: 'continuar-video', ...waiting[0] };
  for (const projeto of projetos) {
    const video = projeto.videos.find((v) => v.status && !STATUSES.get(v.status).finished && v.roteiro !== APPROVAL_STATES.current);
    if (video) return { action: 'continuar-video', projeto: projeto.id, video: video.id, status: video.status };
  }
  return { action: 'novo-video' };
}

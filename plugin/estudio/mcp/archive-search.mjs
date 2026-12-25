import crypto from 'node:crypto';
import fs from 'node:fs';
import { FOOTAGE_RECORDS } from '../scripts/lib/filmagens.mjs';
import {
  MEDIA_CATALOGUE, MEDIA_SOURCES, clipsAlreadyShown, footageOrder, searchOrder,
} from '../scripts/lib/licencas.mjs';
import { LISTA_STATUSES, SHOT_MEDIA, isLista } from '../scripts/lib/lista.mjs';
import { isHttpUrl, isObject, isText } from '../scripts/lib/valores.mjs';
import {
  AGY_LABEL, FILES_AND_WEB, INPUTS_FILE, agyCost, agyReadiness, prepareWorkFolder, promptWithInputs, refusedToolsNote, runAgyTask,
} from './antigravity.mjs';
import { refuseInput, requireVideoFolder } from './outputs.mjs';
import { Refusal } from './refusal.mjs';

export const SEARCH_FAILURES = ['failed', 'unreadable'];
const ATTEMPT_RESULTS = ['sem-resultado', 'bloqueada', 'licenca-inadequada'];

const PERSONA_FILE = new URL('../agents/pesquisador-de-arquivo.md', import.meta.url);
export const LISTA_FILE = 'lista.json';
export const WORK_FOLDER_PREFIX = 'estudio-arquivo-';
const SHOT_TEXT_FIELDS = ['palavraGatilho', 'narracao', 'busca'];

const text = { type: 'string' };
const optionalText = { type: ['string', 'null'] };
const flag = { type: 'boolean' };

const LISTA_ENTRY_SCHEMA = {
  type: 'object',
  properties: {
    cena: { type: 'integer' },
    status: { type: 'string', enum: LISTA_STATUSES },
    tipo: { type: 'string', enum: SHOT_MEDIA },
    arquivo: text,
    fonte: text,
    urls: {
      type: 'object',
      properties: { pagina: text, arquivo: optionalText },
      required: ['pagina'],
    },
    autor: text,
    licenca: text,
    urlDaLicenca: optionalText,
    textoDaLicenca: text,
    credito: text,
    usoComercial: flag,
    somenteHotlink: flag,
    modificado: flag,
    filmagem: {
      type: 'object',
      properties: {
        registro: { type: 'string', enum: FOOTAGE_RECORDS },
        gravadoEm: optionalText,
        filmadoPor: text,
        cessao: optionalText,
        comprova: optionalText,
        revisaoPendente: flag,
      },
      required: ['registro', 'filmadoPor', 'revisaoPendente'],
    },
    porQueServe: text,
    busca: text,
    motivo: text,
    tentativas: {
      type: 'array',
      items: {
        type: 'object',
        properties: { midia: { type: 'string', enum: SHOT_MEDIA }, fonte: text, resultado: { type: 'string', enum: ATTEMPT_RESULTS } },
        required: ['fonte', 'resultado'],
      },
    },
  },
  required: ['cena', 'status'],
};

const LISTA_SCHEMA = {
  type: 'object',
  properties: { lista: { type: 'array', items: LISTA_ENTRY_SCHEMA } },
  required: ['lista'],
};

const UNKNOWN_RUN = 'The server holds no run with that id: runs live in its memory only, so a restart of the session loses them and the range must be relaunched with start_archive_search.';

export function requireRunId(runId, name = 'runId') {
  if (!isText(runId)) throw refuseInput(`${name} must be the run id that start_archive_search answered.`);
}

const runs = new Map();
const sessionEnd = new AbortController();

export const stopArchiveSearches = () => sessionEnd.abort();

export const findRun = (runId) => runs.get(runId);

export const runIdInFolder = (realFolder) => [...runs].find(([, run]) => run.realFolder === realFolder)?.[0];

export const forgetRun = (runId) => runs.delete(runId);

export function rememberRefusal(runId, problemas) {
  const run = runs.get(runId);
  runs.set(runId, { ...run, correcao: { lista: run.lista, problemas } });
}

export const isSceneRange = (range) => isObject(range) && Number.isInteger(range.from) && Number.isInteger(range.to) && range.from >= 1 && range.from <= range.to;

function shotProblem(shot, range, answered) {
  if (!isObject(shot)) return 'is not an object';
  if (!Number.isInteger(shot.cena) || shot.cena < range.from || shot.cena > range.to) return `needs a cena inside the range ${range.from} to ${range.to}`;
  if (answered.has(shot.cena)) return `repeats cena ${shot.cena}, which another shot already answers`;
  if (!Number.isFinite(shot.inicio) || !Number.isFinite(shot.fim) || shot.inicio < 0 || shot.inicio >= shot.fim) return 'needs inicio and fim in seconds, inicio before fim';
  const missing = SHOT_TEXT_FIELDS.find((field) => !isText(shot[field]));
  if (missing) return `needs ${missing}, in text`;
  if (!MEDIA_SOURCES.includes(shot.fonte)) return `needs a fonte, one of: ${MEDIA_SOURCES.join(', ')}`;
  if (!SHOT_MEDIA.includes(shot.midia)) return `needs midia, one of: ${SHOT_MEDIA.join(', ')}`;
  if (shot.visual !== undefined && !isText(shot.visual)) return 'has a visual that is not text';
  if (shot.midia !== 'video') return null;
  if (!FOOTAGE_RECORDS.includes(shot.registro)) return `needs registro, since its midia is video, one of: ${FOOTAGE_RECORDS.join(', ')}`;
  return shot.pagina === undefined || isHttpUrl(shot.pagina) ? null : 'has a pagina that is not a web address';
}

const searchesOf = (shot) => (shot.midia === 'video'
  ? {
    registro: shot.registro, ...(shot.pagina && { pagina: shot.pagina }), ordem: footageOrder(shot.fonte), ordemDaFotografia: searchOrder(shot.fonte),
  }
  : { ordem: searchOrder(shot.fonte) });

const shotOf = (shot) => ({
  cena: shot.cena,
  inicio: shot.inicio,
  fim: shot.fim,
  palavraGatilho: shot.palavraGatilho,
  narracao: shot.narracao,
  ...(shot.visual && { visual: shot.visual }),
  fonte: shot.fonte,
  busca: shot.busca,
  midia: shot.midia,
  ...searchesOf(shot),
});

// The pages a shot of the range may not answer. A shot searched again may cut its own clip longer.
function pagesAlreadyShown(folder, shots) {
  const asked = new Set(shots.map(({ cena }) => `cena ${cena}`));
  const taken = clipsAlreadyShown(folder).filter((clip) => (clip.mesmoVideo ? !asked.has(clip.onde) : !clip.mesmaFamilia));
  return [...new Set(taken.map(({ pagina }) => pagina))];
}

function inputsOf(args) {
  const {
    folder, range, shots, kit, dossie,
  } = args;
  requireVideoFolder(folder);
  if (!isSceneRange(range)) {
    throw refuseInput('The range must be the first and last scene numbers of the run, as {from, to}, with from at least 1 and at most to.');
  }
  if (!Array.isArray(shots) || shots.length === 0) throw refuseInput('shots must list one entry for every arquivo shot the run answers.');
  const answered = new Set();
  shots.forEach((shot, index) => {
    const problem = shotProblem(shot, range, answered);
    if (problem) throw refuseInput(`Shot ${index + 1} of shots ${problem}.`);
    answered.add(shot.cena);
  });
  if (!isText(kit)) throw refuseInput('kit must be the Kit\'s visual rules, in text.');
  if (!isText(dossie)) throw refuseInput('dossie must be the Dossiê de fontes of the Vídeo, in text.');
  return {
    range: { from: range.from, to: range.to },
    shots: shots.map(shotOf),
    kit,
    dossie,
    clipesUsados: pagesAlreadyShown(folder, shots),
    catalogo: {
      fontes: MEDIA_CATALOGUE.fontes,
      busca: MEDIA_CATALOGUE.busca,
      licencasPermitidas: MEDIA_CATALOGUE.licencasPermitidas,
    },
  };
}

function settled(outcome) {
  if (outcome.output === undefined) return { state: 'failed', reason: outcome.reason, message: outcome.message };
  if (!isLista(outcome.output)) {
    return {
      state: 'failed',
      reason: 'unreadable',
      message: `${AGY_LABEL} answered without a Lista de arquivo the studio can read${refusedToolsNote(outcome.deniedTools)}.`,
    };
  }
  return { state: 'finished', lista: outcome.output.lista };
}

function launch(runId, { correcao, ...task }) {
  const where = { folder: task.folder, realFolder: fs.realpathSync(task.folder), startedAt: Date.now() };
  runs.set(runId, { state: 'running', ...where });
  runAgyTask({
    ...task, schema: LISTA_SCHEMA, tools: FILES_AND_WEB, signal: sessionEnd.signal,
  })
    .then(settled)
    .catch(() => ({ state: 'failed', reason: 'failed', message: `${AGY_LABEL} could not be run.` }))
    .then((end) => runs.set(runId, { ...end, ...where, ...(end.state === 'failed' ? { correcao } : {}) }));
}

const tellHer = (agyReady) => `Start the other ranges you run together, ${agyReady ? 'leave a wait running in the background' : 'spawn the Pesquisador de arquivo in the background (run_in_background true) on each work folder'}, and end your turn at once with mensagemParaEla, as its whole text: the shots and the runs added up over the ranges you started together, with the instrument and what it spends. Only the text that ends your turn surely reaches her; what you write between tool calls, or in the prompt of an agent, may not. You are called back when the ${agyReady ? 'wait' : 'agent'} ends.`;

const AGY_SEARCHES = 'no Antigravity, com a sua conta de lá: não gasta dólares nem a sua janela de uso do Claude.';
const CLAUDE_SEARCHES = 'no próprio Claude, porque o Antigravity não pôde fazer esta busca: não gasta dólares, mas gasta a sua janela de uso do Claude.';

const announcement = ({ shots }, agyReady) => ({
  nextStep: tellHer(agyReady),
  mensagemParaEla: `Comecei a procurar as imagens de arquivo de ${shots.length} cena${shots.length === 1 ? '' : 's'}, em 1 busca. Quem procura é o Pesquisador de arquivo, ${agyReady ? AGY_SEARCHES : CLAUDE_SEARCHES}`,
});

const skippedAgy = (failure) => ({
  ready: false, reason: 'agy-failed', message: `${AGY_LABEL} could not finish the search of this range (${failure}), so it was not asked again.`,
});

function refusedRun(runId) {
  const run = runs.get(runId);
  if (!run) throw new Refusal('unknown-run', UNKNOWN_RUN);
  if (!run.correcao) throw refuseInput('refusedRunId must be the id of a run that conclude_archive_search refused with lista-refused, or of a run that was correcting one and failed.');
  return run;
}

export async function startArchiveSearch(args, environment) {
  const { afterAgyFailed, refusedRunId } = args;
  const asked = inputsOf(args);
  if (afterAgyFailed !== undefined && !SEARCH_FAILURES.includes(afterAgyFailed)) throw refuseInput(`afterAgyFailed must be the reason of a failed poll: ${SEARCH_FAILURES.join(', ')}.`);
  if (refusedRunId !== undefined) requireRunId(refusedRunId, 'refusedRunId');
  const agy = afterAgyFailed ? skippedAgy(afterAgyFailed) : await agyReadiness(environment);
  const refused = refusedRunId === undefined ? undefined : refusedRun(refusedRunId);
  const inputs = refused ? { ...asked, correcao: refused.correcao } : asked;
  const prompt = promptWithInputs(PERSONA_FILE, inputs);
  const folder = prepareWorkFolder(inputs, { prefix: WORK_FOLDER_PREFIX, keptFolder: refused?.folder });
  if (refused) forgetRun(refusedRunId);
  const summary = {
    ok: true, ...announcement(inputs, agy.ready), range: inputs.range, shotCount: inputs.shots.length,
  };
  if (!agy.ready) return { ...summary, instrumento: 'claude', folder, reason: agy.reason, message: agy.message };
  const runId = crypto.randomUUID();
  launch(runId, {
    binary: agy.binary, prompt, folder, environment, correcao: inputs.correcao,
  });
  return {
    ...summary, instrumento: 'agy', runId, cost: agyCost(),
  };
}

function filesFoundIn(folder) {
  try {
    return fs.readdirSync(folder).filter((name) => ![INPUTS_FILE, LISTA_FILE].includes(name)).length;
  } catch {
    return 0;
  }
}

export function pollArchiveSearch(args) {
  const { runId } = args;
  requireRunId(runId);
  const run = runs.get(runId);
  if (!run) return { ok: true, status: 'unknown-run', message: UNKNOWN_RUN };
  if (run.state === 'finished') return { ok: true, status: 'finished', lista: run.lista };
  if (run.state === 'failed') return { ok: true, status: 'failed', reason: run.reason, message: run.message };
  return {
    ok: true, status: 'running', elapsedSeconds: Math.round((Date.now() - run.startedAt) / 1000), filesInWorkFolder: filesFoundIn(run.folder),
  };
}

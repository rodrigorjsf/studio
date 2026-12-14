import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { documentBody } from '../scripts/lib/frontmatter.mjs';
import { MEDIA_CATALOGUE, MEDIA_SOURCES } from '../scripts/lib/licencas.mjs';
import { LISTA_STATUSES, SHOT_MEDIA, isLista } from '../scripts/lib/lista.mjs';
import { isObject, isText } from '../scripts/lib/valores.mjs';
import {
  FILES_AND_WEB, agyCost, agyReadiness, refusedToolsNote, runAgyTask,
} from './antigravity.mjs';
import { refuseInput, requireVideoFolder } from './outputs.mjs';
import { isWindows } from './programs.mjs';
import { Refusal } from './refusal.mjs';

const ATTEMPT_RESULTS = ['sem-resultado', 'bloqueada', 'licenca-inadequada'];

const PERSONA_FILE = new URL('../agents/pesquisador-de-arquivo.md', import.meta.url);
export const INPUTS_FILE = 'inputs.json';
export const LISTA_FILE = 'lista.json';
export const WORK_FOLDER_PREFIX = 'estudio-arquivo-';
const INPUTS_HEADING = '## This run\'s inputs';
const INPUTS_IN_FILE = 'They are too long for this prompt: read the file `inputs.json` in your work folder.';
const SHOT_TEXT_FIELDS = ['palavraGatilho', 'narracao', 'busca'];
const MAX_PROMPT_BYTES = { windows: 28000, other: 120000 };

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
    porQueServe: text,
    busca: text,
    motivo: text,
    tentativas: {
      type: 'array',
      items: {
        type: 'object',
        properties: { fonte: text, resultado: { type: 'string', enum: ATTEMPT_RESULTS } },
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

const runs = new Map();
const sessionEnd = new AbortController();

export const stopArchiveSearches = () => sessionEnd.abort();

export const findRun = (runId) => runs.get(runId);

export const runIdInFolder = (realFolder) => [...runs].find(([, run]) => run.realFolder === realFolder)?.[0];

export const forgetRun = (runId) => runs.delete(runId);

function shotProblem(shot, range, answered) {
  if (!isObject(shot)) return 'is not an object';
  if (!Number.isInteger(shot.cena) || shot.cena < range.from || shot.cena > range.to) return `needs a cena inside the range ${range.from} to ${range.to}`;
  if (answered.has(shot.cena)) return `repeats cena ${shot.cena}, which another shot already answers`;
  if (!Number.isFinite(shot.inicio) || !Number.isFinite(shot.fim) || shot.inicio < 0 || shot.inicio >= shot.fim) return 'needs inicio and fim in seconds, inicio before fim';
  const missing = SHOT_TEXT_FIELDS.find((field) => !isText(shot[field]));
  if (missing) return `needs ${missing}, in text`;
  if (!MEDIA_SOURCES.includes(shot.fonte)) return `needs a fonte, one of: ${MEDIA_SOURCES.join(', ')}`;
  if (!SHOT_MEDIA.includes(shot.midia)) return `needs midia, one of: ${SHOT_MEDIA.join(', ')}`;
  return null;
}

const shotOf = (shot) => ({
  cena: shot.cena,
  inicio: shot.inicio,
  fim: shot.fim,
  palavraGatilho: shot.palavraGatilho,
  narracao: shot.narracao,
  fonte: shot.fonte,
  busca: shot.busca,
  midia: shot.midia,
});

function inputsOf(args) {
  const {
    folder, range, shots, kit, dossie,
  } = args;
  requireVideoFolder(folder);
  if (!isObject(range) || !Number.isInteger(range.from) || !Number.isInteger(range.to) || range.from < 1 || range.from > range.to) {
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
    catalogo: {
      fontes: MEDIA_CATALOGUE.fontes,
      busca: MEDIA_CATALOGUE.busca,
      licencasPermitidas: MEDIA_CATALOGUE.licencasPermitidas,
    },
  };
}

const inputsText = (inputs) => JSON.stringify(inputs, null, 2);

function promptOf(inputs) {
  const rules = documentBody(fs.readFileSync(PERSONA_FILE, 'utf8')).trim();
  const inline = `${rules}\n\n${INPUTS_HEADING}\n\n${inputsText(inputs)}\n`;
  const limit = isWindows() ? MAX_PROMPT_BYTES.windows : MAX_PROMPT_BYTES.other;
  return Buffer.byteLength(inline) <= limit ? inline : `${rules}\n\n${INPUTS_HEADING}\n\n${INPUTS_IN_FILE}\n`;
}

function createWorkFolder(inputs) {
  try {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), WORK_FOLDER_PREFIX));
    fs.writeFileSync(path.join(folder, INPUTS_FILE), inputsText(inputs));
    return folder;
  } catch {
    throw new Refusal('unwritable', 'The studio could not create the work folder of the search in the temporary folder. Check that it is writable and has room.');
  }
}

function settled(outcome) {
  if (outcome.output === undefined) return { state: 'failed', reason: outcome.reason, message: outcome.message };
  if (!isLista(outcome.output)) {
    return {
      state: 'failed',
      reason: 'unreadable',
      message: `The Antigravity CLI (agy) answered without a Lista de arquivo the studio can read${refusedToolsNote(outcome.deniedTools)}.`,
    };
  }
  return { state: 'finished', lista: outcome.output.lista };
}

function launch(runId, task) {
  const where = { folder: task.folder, realFolder: fs.realpathSync(task.folder) };
  runs.set(runId, { state: 'running', ...where });
  runAgyTask({
    ...task, schema: LISTA_SCHEMA, tools: FILES_AND_WEB, signal: sessionEnd.signal,
  })
    .then((outcome) => runs.set(runId, { ...settled(outcome), ...where }))
    .catch(() => runs.set(runId, {
      state: 'failed', reason: 'failed', message: 'The Antigravity CLI (agy) could not be run.', ...where,
    }));
}

const tellHer = ({ range, shots }, who) => `Before you poll, spawn the Pesquisador de arquivo or do anything else, tell her, adding up the ranges you started together: how many shots are being searched and in how many runs (this run: ${shots.length} shot${shots.length === 1 ? '' : 's'} of scenes ${range.from} to ${range.to}), and that ${who}.`;
const AGY_SEARCHES = 'the Antigravity CLI (agy) searches them on her Antigravity plan, not on her Claude usage window';
const CLAUDE_SEARCHES = 'Claude searches them, because the Antigravity CLI (agy) cannot, and this spends her Claude usage window';

export async function startArchiveSearch(args, environment) {
  const inputs = inputsOf(args);
  const agy = await agyReadiness(environment);
  const summary = { ok: true, range: inputs.range, shotCount: inputs.shots.length };
  if (!agy.ready) return { ...summary, instrumento: 'claude', folder: createWorkFolder(inputs), reason: agy.reason, message: agy.message, tellHer: tellHer(inputs, CLAUDE_SEARCHES) };
  const runId = crypto.randomUUID();
  launch(runId, {
    binary: agy.binary, prompt: promptOf(inputs), folder: createWorkFolder(inputs), environment,
  });
  return {
    ...summary, instrumento: 'agy', runId, cost: agyCost(), tellHer: tellHer(inputs, AGY_SEARCHES),
  };
}

const UNKNOWN_RUN = 'The server holds no run with that id: runs live in its memory only, so a restart of the session loses them and the range must be relaunched with start_archive_search.';

export function pollArchiveSearch(args) {
  const { runId } = args;
  if (!isText(runId)) throw refuseInput('runId must be the run id that start_archive_search answered.');
  const run = runs.get(runId);
  if (!run) return { ok: true, status: 'unknown-run', message: UNKNOWN_RUN };
  if (run.state === 'finished') return { ok: true, status: 'finished', lista: run.lista };
  if (run.state === 'failed') return { ok: true, status: 'failed', reason: run.reason, message: run.message };
  return { ok: true, status: 'running' };
}

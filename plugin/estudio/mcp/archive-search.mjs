import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { documentBody } from '../scripts/lib/frontmatter.mjs';
import { MEDIA_CATALOGUE } from '../scripts/lib/licencas.mjs';
import {
  FILES_AND_WEB, agyCost, agyReadiness, refusedToolsNote, runAgyTask,
} from './antigravity.mjs';
import { refuseInput, requireVideoFolder } from './outputs.mjs';
import { isWindows } from './programs.mjs';
import { Refusal } from './refusal.mjs';

export const SHOT_MEDIA = ['imagem', 'video'];
const ENTRY_STATUSES = ['encontrado', 'nenhum'];
const ATTEMPT_RESULTS = ['sem-resultado', 'bloqueada', 'licenca-inadequada'];
export const SHOT_SOURCES = [...MEDIA_CATALOGUE.fontes.map((source) => source.id), 'outra'];

const PERSONA_FILE = new URL('../agents/pesquisador-de-arquivo.md', import.meta.url);
const INPUTS_FILE = 'inputs.json';
const WORK_FOLDER_PREFIX = 'estudio-arquivo-';
const INPUTS_HEADING = '## This run\'s inputs';
const SHOT_TEXT_FIELDS = ['palavraGatilho', 'narracao', 'busca'];
const MAX_PROMPT_BYTES = { windows: 28000, other: 120000 };

const text = { type: 'string' };
const optionalText = { type: ['string', 'null'] };
const flag = { type: 'boolean' };

const LISTA_ENTRY_SCHEMA = {
  type: 'object',
  properties: {
    cena: { type: 'integer' },
    status: { type: 'string', enum: ENTRY_STATUSES },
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

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

function shotProblem(shot, range, answered) {
  if (!isObject(shot)) return 'is not an object';
  if (!Number.isInteger(shot.cena) || shot.cena < range.from || shot.cena > range.to) return `needs a cena inside the range ${range.from} to ${range.to}`;
  if (answered.has(shot.cena)) return `repeats cena ${shot.cena}, which another shot already answers`;
  if (!Number.isFinite(shot.inicio) || !Number.isFinite(shot.fim) || shot.inicio < 0 || shot.inicio >= shot.fim) return 'needs inicio and fim in seconds, inicio before fim';
  const missing = SHOT_TEXT_FIELDS.find((field) => !isText(shot[field]));
  if (missing) return `needs ${missing}, in text`;
  if (!SHOT_SOURCES.includes(shot.fonte)) return `needs a fonte, one of: ${SHOT_SOURCES.join(', ')}`;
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

const promptOf = (inputs) => `${documentBody(fs.readFileSync(PERSONA_FILE, 'utf8')).trim()}\n\n${INPUTS_HEADING}\n\n${inputsText(inputs)}\n`;

function requirePromptThatFits(prompt) {
  const size = Buffer.byteLength(prompt);
  const limit = isWindows() ? MAX_PROMPT_BYTES.windows : MAX_PROMPT_BYTES.other;
  if (size > limit) {
    throw refuseInput(`The rules of the Pesquisador de arquivo and the inputs of this range make a prompt of ${size} bytes, more than the ${limit} bytes the command line of agy takes on this computer. Start a smaller range.`);
  }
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

const isLista = (output) => Array.isArray(output.lista)
  && output.lista.every((entry) => isObject(entry) && Number.isInteger(entry.cena) && ENTRY_STATUSES.includes(entry.status));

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
  runs.set(runId, { state: 'running' });
  runAgyTask({
    ...task, schema: LISTA_SCHEMA, tools: FILES_AND_WEB, signal: sessionEnd.signal,
  })
    .then((outcome) => runs.set(runId, settled(outcome)))
    .catch(() => runs.set(runId, { state: 'failed', reason: 'failed', message: 'The Antigravity CLI (agy) could not be run.' }));
}

export async function startArchiveSearch(args, environment) {
  const inputs = inputsOf(args);
  const agy = await agyReadiness(environment);
  const summary = { ok: true, range: inputs.range, shots: inputs.shots.length };
  if (!agy.ready) return { ...summary, instrumento: 'claude', folder: createWorkFolder(inputs), reason: agy.reason, message: agy.message };
  const prompt = promptOf(inputs);
  requirePromptThatFits(prompt);
  const runId = crypto.randomUUID();
  launch(runId, {
    binary: agy.binary, prompt, folder: createWorkFolder(inputs), environment,
  });
  return {
    ...summary, instrumento: 'agy', runId, cost: agyCost(),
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

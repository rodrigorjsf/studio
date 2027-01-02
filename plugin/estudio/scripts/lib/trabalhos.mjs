// A Trabalho is a long render that goes on when the session that started it ends. `iniciar-trabalho`
// starts it in a process of its own and answers at once; its keeper (../trabalho.mjs) writes what the
// command prints to files and marks the end; `trabalhos` says how each one stands, so a render that
// stopped is read as stopped by whoever looks next, never as still running; `parar-trabalho` stops one.
//
//   <estudio>/.trabalhos/<id>/trabalho.json  what it is, its process and, once over, its `fim`
//                             saida.txt      what the command answers (JSON lines, or one JSON)
//                             erros.txt      everything else it prints
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { comandosDeRender, driverArgumentsOf } from './render-comandos.mjs';
import {
  isRunning, jobsFolder, recordFile, recordsOf, standingOf, writeRecord,
} from './trabalhos-registro.mjs';
import { isObject, parseJson, parseJsonObject, readJson } from './valores.mjs';

const OUTPUT = 'saida.txt';
const ERRORS = 'erros.txt';
const KEEPER = fileURLToPath(new URL('../trabalho.mjs', import.meta.url));
const CLI = fileURLToPath(new URL('../estudio.mjs', import.meta.url));
const KEPT_JOBS = 20;
const TAIL_CHARACTERS = 2000;
// Under the ten minutes a foreground command may take in the harness.
const MAX_WAIT_SECONDS = 570;
const POLL_MS = 500;
const START_TIMEOUT_MS = 10_000;
const START_POLL_MS = 50;
const KINDS = ['render', 'animar'];

const tailOf = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().slice(-TAIL_CHARACTERS) : '');

// How a finished command ended: by its exit code, and by its own answer, since a refusal exits with 0.
function endOf(folder, code, signal) {
  const answer = parseJson(fs.readFileSync(path.join(folder, OUTPUT), 'utf8')).value;
  const refused = isObject(answer) && typeof answer.reason === 'string';
  return { estado: code === 0 && !refused ? 'terminou' : 'falhou', codigo: code, ...(signal && { sinal: signal }), em: new Date().toISOString() };
}

export async function keepJob(folder) {
  const record = { ...readJson(recordFile(folder)), processo: process.pid };
  writeRecord(folder, record);
  const output = fs.openSync(path.join(folder, OUTPUT), 'w');
  const errors = fs.openSync(path.join(folder, ERRORS), 'w');
  const command = spawn(process.execPath, record.argumentos, { cwd: record.estudio, stdio: ['ignore', output, errors], windowsHide: true });
  const { code, signal } = await new Promise((resolve) => {
    command.on('error', (error) => { fs.writeSync(errors, `${error.message}\n`); resolve({ code: null, signal: null }); });
    command.on('close', (exitCode, exitSignal) => resolve({ code: exitCode, signal: exitSignal }));
  });
  writeRecord(folder, { ...record, fim: endOf(folder, code, signal) });
}

const withOutput = (job) => ({ ...standingOf(job), saida: tailOf(path.join(job.folder, OUTPUT)), erros: tailOf(path.join(job.folder, ERRORS)) });

function dropOldJobs(estudio) {
  recordsOf(estudio).filter(({ record }) => !isRunning(record)).slice(KEPT_JOBS).forEach(({ folder }) => fs.rmSync(folder, { recursive: true, force: true }));
}

function newFolder(estudio, tipo) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  fs.mkdirSync(jobsFolder(estudio), { recursive: true });
  for (let n = 1; ; n += 1) {
    const id = `${stamp}-${tipo}${n > 1 ? `-${n}` : ''}`;
    try {
      fs.mkdirSync(path.join(jobsFolder(estudio), id));
      return { id, folder: path.join(jobsFolder(estudio), id) };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
}

const WANTED = 'tipo ("render" or "animar"), projeto, video and pedido (what comandos-de-render or animar takes); animar also takes ffmpeg and ffprobe';

function requestOf(text) {
  const { value, problem } = parseJsonObject(text, WANTED);
  if (problem) return { problem };
  const texts = ['projeto', 'video', ...(value.tipo === 'animar' ? ['ffmpeg', 'ffprobe'] : [])];
  const complete = KINDS.includes(value.tipo) && texts.every((key) => typeof value[key] === 'string') && isObject(value.pedido);
  return complete ? value : { problem: `must hold ${WANTED}` };
}

function commandOf(estudio, {
  tipo, projeto, video, pedido, ffmpeg, ffprobe,
}) {
  if (tipo === 'animar') return { argumentos: [CLI, 'animar', estudio, projeto, video, ffmpeg, ffprobe, JSON.stringify(pedido)] };
  const answer = comandosDeRender(estudio, projeto, video, JSON.stringify(pedido));
  return answer.answered ? { argumentos: driverArgumentsOf(answer), arquivos: answer.arquivos } : { refusal: answer };
}

// The keeper signs the record with its process: until it does, nothing started.
async function signed(folder) {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (readJson(recordFile(folder))?.processo) return true;
    await wait(START_POLL_MS);
  }
  return false;
}

export async function iniciarTrabalho(folder, requestText) {
  const { problem, ...request } = requestOf(requestText);
  if (problem) return { started: false, reason: 'invalid-request', message: problem };
  const running = recordsOf(folder).find(({ record }) => isRunning(record));
  if (running) return { started: false, reason: 'render-running', trabalho: standingOf(running) };
  const { argumentos, arquivos, refusal } = commandOf(folder, request);
  if (refusal) return { started: false, ...refusal };
  const { tipo, projeto, video, pedido } = request;
  const last = recordsOf(folder).find(({ record }) => record.tipo === tipo && record.fim?.estado === 'terminou');
  const job = newFolder(folder, tipo);
  writeRecord(job.folder, {
    estudio: folder, tipo, projeto, video, pedido, argumentos, iniciadoEm: new Date().toISOString(),
  });
  const keeper = spawn(process.execPath, [KEEPER, job.folder], {
    cwd: folder, detached: true, stdio: 'ignore', windowsHide: true,
  });
  keeper.unref();
  if (!(await signed(job.folder))) return { started: false, reason: 'did-not-start', pasta: job.folder };
  dropOldJobs(folder);
  return {
    started: true, id: job.id, tipo, projeto, video, ...(arquivos && { arquivos }), pasta: job.folder, minutosDoUltimo: last ? standingOf(last).minutos : null,
  };
}

export async function trabalhos(folder, requestText = '{}') {
  const { value, problem } = parseJsonObject(requestText, 'id (one Trabalho) and esperarSegundos (how long to wait for it to end)');
  if (problem) return { answered: false, reason: 'invalid-request', message: problem };
  const { id, esperarSegundos = 0 } = value;
  if (id === undefined) return { answered: true, trabalhos: recordsOf(folder).map(standingOf) };
  const find = () => recordsOf(folder).find((job) => job.id === id);
  if (!find()) return { answered: false, reason: 'unknown-job', id };
  const deadline = Date.now() + Math.min(Number(esperarSegundos) || 0, MAX_WAIT_SECONDS) * 1000;
  while (isRunning(find().record) && Date.now() < deadline) await wait(POLL_MS);
  return { answered: true, ...withOutput(find()) };
}

export function pararTrabalho(folder, id) {
  const job = recordsOf(folder).find((one) => one.id === id);
  if (!job) return { stopped: false, reason: 'unknown-job', id };
  if (!isRunning(job.record)) return { stopped: false, reason: 'not-running', ...standingOf(job) };
  // The keeper leads its own group, so the command and the browser it opened end with it.
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(job.record.processo), '/T', '/F'], { windowsHide: true });
  else process.kill(-job.record.processo, 'SIGKILL');
  writeRecord(job.folder, { ...job.record, fim: { estado: 'cancelado', em: new Date().toISOString() } });
  return { stopped: true, ...standingOf({ ...job, record: readJson(recordFile(job.folder)) }) };
}

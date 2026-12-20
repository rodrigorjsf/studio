import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EXIT_CANNOT_LISTEN, EXIT_CANNOT_WRITE, OPEN_FILE, REASONS_FILE, SESSIONS_FOLDER, noteReason, painelFolderOf, recordProblem,
} from '../scripts/lib/painel-registro.mjs';
import { estado } from '../scripts/lib/estado.mjs';
import { isQuiet, pageContact } from '../scripts/lib/painel-encerramento.mjs';
import { stateOf } from '../scripts/lib/painel-estado.mjs';
import { nowOf } from '../scripts/lib/valores.mjs';

const [, , root, dataDir] = process.argv;
const LOOPBACK = '127.0.0.1';
const POLL_MS = 400;
const KEEP_ALIVE_MS = 15000;
const WAITING_CACHE_MS = 1500;
const pageFolder = path.join(path.dirname(fileURLToPath(import.meta.url)), 'pagina');

const PAGE_FILES = {
  '': ['index.html', 'text/html; charset=utf-8'],
  'painel.js': ['painel.js', 'text/javascript; charset=utf-8'],
  'painel.css': ['painel.css', 'text/css; charset=utf-8'],
};

const SECURITY_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

const folder = painelFolderOf(dataDir, root);
const sessionsFolder = path.join(folder, SESSIONS_FOLDER);
const openFile = path.join(folder, OPEN_FILE);
const token = crypto.randomBytes(24).toString('base64url');
const records = [];
const readers = new Map();
const watchers = new Set();
const startedAt = nowOf().getTime();
const page = pageContact(() => nowOf().getTime());
let lastPushed = '';
let waitingRead = { at: 0, videos: [] };
let lastState = stateOf([], 0);
let stateFailing = false;

const noteFromServer = (reason, details = {}) => noteReason(folder, { from: 'server', reason, ...details }, nowOf().getTime());

function newReader() {
  return {
    offset: 0, tail: Buffer.alloc(0), lastT: 0, startedCalls: new Set(), answeredCalls: new Set(), agents: new Set(),
  };
}

function trackArrival(reader, record) {
  const late = record.t < reader.lastT
    || (record.type === 'tool-end' && Boolean(record.call) && !reader.startedCalls.has(record.call))
    || (record.type === 'persona-start' && reader.agents.has(record.agent))
    || (record.type === 'launch' && Boolean(record.call) && reader.answeredCalls.has(record.call));
  reader.lastT = Math.max(reader.lastT, record.t);
  if (record.type === 'tool-start' && record.call) reader.startedCalls.add(record.call);
  if (record.type === 'launched' && record.call) reader.answeredCalls.add(record.call);
  if (record.agent) reader.agents.add(record.agent);
  return late;
}

function takeLine(reader, line) {
  let record = null;
  try {
    record = JSON.parse(line);
  } catch {
    record = null;
  }
  const problem = recordProblem(record);
  if (problem) {
    noteFromServer(problem, problem === 'damaged-line' ? {} : { type: record.type, session: record.session });
    return;
  }
  if (trackArrival(reader, record)) noteFromServer('out-of-order', { type: record.type, session: record.session });
  records.push(record);
}

function readNewLines(name) {
  const file = path.join(sessionsFolder, name);
  const reader = readers.get(name) ?? newReader();
  readers.set(name, reader);
  let size;
  try {
    size = fs.statSync(file).size;
  } catch {
    return;
  }
  if (size < reader.offset) Object.assign(reader, newReader());
  if (size === reader.offset) return;
  const added = Buffer.alloc(size - reader.offset);
  const descriptor = fs.openSync(file, 'r');
  try {
    fs.readSync(descriptor, added, 0, added.length, reader.offset);
  } finally {
    fs.closeSync(descriptor);
  }
  reader.offset = size;
  const pending = Buffer.concat([reader.tail, added]);
  const end = pending.lastIndexOf(0x0a);
  reader.tail = pending.subarray(end + 1);
  for (const line of pending.subarray(0, end + 1).toString('utf8').split('\n')) {
    if (line !== '') takeLine(reader, line);
  }
}

function refresh() {
  let names = [];
  try {
    names = fs.readdirSync(sessionsFolder).filter((name) => name.endsWith('.jsonl'));
  } catch {
    return;
  }
  for (const name of names) {
    try {
      readNewLines(name);
    } catch {
      noteFromServer('unreadable-log');
    }
  }
}

function waitingVideos() {
  const at = Date.now();
  if (at - waitingRead.at < WAITING_CACHE_MS) return waitingRead.videos;
  let videos = [];
  try {
    videos = estado(root).waiting ?? [];
  } catch {
    videos = waitingRead.videos;
  }
  waitingRead = { at, videos };
  return videos;
}

const currentState = () => {
  refresh();
  try {
    lastState = stateOf(records, nowOf().getTime(), waitingVideos());
    stateFailing = false;
  } catch {
    if (!stateFailing) noteFromServer('state-failed');
    stateFailing = true;
  }
  return lastState;
};

const changeKeyOf = (state) => JSON.stringify({ ...state, now: 0 });

function pushChanges() {
  const state = currentState();
  const key = changeKeyOf(state);
  if (key === lastPushed) return;
  lastPushed = key;
  for (const response of watchers) response.write(`event: estado\ndata: ${JSON.stringify(state)}\n\n`);
}

function sameToken(candidate) {
  const given = Buffer.from(candidate ?? '');
  const expected = Buffer.from(token);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

function refuse(response, status) {
  response.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
  response.end('Acesso negado.\n');
}

function answerWith(response, status, headers, body) {
  response.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  response.end(body);
}

function watch(request, response) {
  response.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive' });
  const state = currentState();
  lastPushed = changeKeyOf(state);
  response.write(`event: estado\ndata: ${JSON.stringify(state)}\n\n`);
  watchers.add(response);
  page.opened();
  request.on('close', () => {
    watchers.delete(response);
    page.closed();
  });
}

function handle(request, response, address) {
  const allowedHosts = [`${LOOPBACK}:${address.port}`, `localhost:${address.port}`];
  if (!allowedHosts.includes(request.headers.host ?? '')) return refuse(response, 403);
  if (request.headers.origin !== undefined && !allowedHosts.map((host) => `http://${host}`).includes(request.headers.origin)) return refuse(response, 403);
  if (request.method !== 'GET') return refuse(response, 405);
  const [, given, ...route] = new URL(request.url, `http://${LOOPBACK}`).pathname.split('/');
  if (!sameToken(given)) return refuse(response, 403);
  page.asked();
  const target = route.join('/');
  if (target === 'estado') return answerWith(response, 200, { 'Content-Type': 'application/json; charset=utf-8' }, JSON.stringify(currentState()));
  if (target === 'fluxo') return watch(request, response);
  if (route.length === 0) return answerWith(response, 302, { Location: `/${token}/` }, '');
  if (Object.hasOwn(PAGE_FILES, target)) {
    const [file, type] = PAGE_FILES[target];
    return answerWith(response, 200, { 'Content-Type': type }, fs.readFileSync(path.join(pageFolder, file)));
  }
  return answerWith(response, 404, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Não encontrado.\n');
}

const server = http.createServer((request, response) => {
  try {
    handle(request, response, server.address());
  } catch {
    if (!response.headersSent) response.writeHead(500, SECURITY_HEADERS);
    response.end();
  }
});

function stopWhenQuiet() {
  refresh();
  if (isQuiet(records, { now: nowOf().getTime(), startedAt, ...page.moment() })) close();
}

function close() {
  clearInterval(poll);
  clearInterval(quietWatch);
  clearInterval(keepAlive);
  fs.rmSync(openFile, { force: true });
  fs.rmSync(path.join(folder, REASONS_FILE), { force: true });
  fs.rmSync(sessionsFolder, { recursive: true, force: true });
  for (const response of watchers) response.end();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}

const poll = setInterval(pushChanges, POLL_MS);
const quietWatch = setInterval(stopWhenQuiet, POLL_MS);
const keepAlive = setInterval(() => watchers.forEach((response) => response.write(': ainda aqui\n\n')), KEEP_ALIVE_MS);
process.on('SIGTERM', close);
process.on('SIGINT', close);

const failToListen = () => process.exit(EXIT_CANNOT_LISTEN);
server.once('error', failToListen);
server.listen(0, LOOPBACK, () => {
  server.off('error', failToListen);
  try {
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(openFile, `${JSON.stringify({ pid: process.pid, port: server.address().port, token, since: Date.now(), estudio: root })}\n`, { mode: 0o600 });
  } catch {
    process.exit(EXIT_CANNOT_WRITE);
  }
});

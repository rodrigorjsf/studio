import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OPEN_FILE, SESSIONS_FOLDER, painelFolderOf } from '../scripts/lib/painel-registro.mjs';
import { stateOf } from '../scripts/lib/painel-estado.mjs';

const [, , root, dataDir] = process.argv;
const LOOPBACK = '127.0.0.1';
const POLL_MS = 400;
const KEEP_ALIVE_MS = 15000;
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
let lastPushed = '';

function readNewLines(name) {
  const file = path.join(sessionsFolder, name);
  const reader = readers.get(name) ?? { offset: 0, tail: Buffer.alloc(0) };
  readers.set(name, reader);
  let size;
  try {
    size = fs.statSync(file).size;
  } catch {
    return;
  }
  if (size < reader.offset) Object.assign(reader, { offset: 0, tail: Buffer.alloc(0) });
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
    try {
      const record = JSON.parse(line);
      if (record !== null && typeof record === 'object' && typeof record.type === 'string') records.push(record);
    } catch {
      continue;
    }
  }
}

function refresh() {
  let names = [];
  try {
    names = fs.readdirSync(sessionsFolder).filter((name) => name.endsWith('.jsonl'));
  } catch {
    return;
  }
  names.forEach(readNewLines);
}

const currentState = () => {
  refresh();
  return stateOf(records, Date.now());
};

const withoutClock = (state) => JSON.stringify({ ...state, now: 0 });

function pushChanges() {
  const state = currentState();
  const key = withoutClock(state);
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
  lastPushed = withoutClock(state);
  response.write(`event: estado\ndata: ${JSON.stringify(state)}\n\n`);
  watchers.add(response);
  request.on('close', () => watchers.delete(response));
}

function handle(request, response, address) {
  const allowedHosts = [`${LOOPBACK}:${address.port}`, `localhost:${address.port}`];
  if (!allowedHosts.includes(request.headers.host ?? '')) return refuse(response, 403);
  if (request.headers.origin !== undefined && !allowedHosts.map((host) => `http://${host}`).includes(request.headers.origin)) return refuse(response, 403);
  if (request.method !== 'GET') return refuse(response, 405);
  const [, given, ...route] = new URL(request.url, `http://${LOOPBACK}`).pathname.split('/');
  if (!sameToken(given)) return refuse(response, 403);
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

function close() {
  clearInterval(poll);
  clearInterval(keepAlive);
  fs.rmSync(openFile, { force: true });
  fs.rmSync(sessionsFolder, { recursive: true, force: true });
  for (const response of watchers) response.end();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}

const poll = setInterval(pushChanges, POLL_MS);
const keepAlive = setInterval(() => watchers.forEach((response) => response.write(': ainda aqui\n\n')), KEEP_ALIVE_MS);
process.on('SIGTERM', close);
process.on('SIGINT', close);

server.listen(0, LOOPBACK, () => {
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(openFile, `${JSON.stringify({ pid: process.pid, port: server.address().port, token, since: Date.now(), estudio: root })}\n`, { mode: 0o600 });
});

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const POLL_MS = Number(process.env.VERIFY_ESTUDIO_STREAM_POLL_MS ?? 1000);

const [evidence, inbox, firstTurn, ...rest] = process.argv.slice(2);
const command = rest.slice(rest.indexOf('--') + 1);
const turnsFolder = path.join(evidence, 'turns');

const now = () => new Date().toISOString();
const padded = (number) => String(number).padStart(2, '0');
const turnsLog = (line) => fs.appendFileSync(path.join(evidence, 'turns.log'), `${line}\n`);
const shellWord = (word) => (/^[\w./:=@-]+$/.test(word) ? word : JSON.stringify(word));

const claude = spawn(command[0], command.slice(1), { stdio: ['pipe', 'pipe', 'inherit'] });

let turnNumber = Number(firstTurn) - 1;
let current = null;
let ready = true;
let closing = false;
let preface = '';

function send(text) {
  turnNumber += 1;
  const name = padded(turnNumber);
  fs.writeFileSync(path.join(turnsFolder, `${name}.prompt`), `${text}\n`);
  fs.writeFileSync(path.join(turnsFolder, `${name}.cmd`), `${command.map(shellWord).join(' ')}\n`);
  fs.writeFileSync(path.join(turnsFolder, `${name}.jsonl`), preface);
  preface = '';
  turnsLog(`turn ${name}: ${now()} started`);
  current = { name, results: 0 };
  ready = false;
  claude.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } })}\n`);
}

function receive(line) {
  if (!current) {
    preface += `${line}\n`;
    return;
  }
  fs.appendFileSync(path.join(turnsFolder, `${current.name}.jsonl`), `${line}\n`);
  let event;
  try { event = JSON.parse(line); } catch { return; }
  if (event.type !== 'result') return;
  current.results += 1;
  fs.writeFileSync(path.join(turnsFolder, `${current.name}.json`), `${JSON.stringify(event)}\n`);
  turnsLog(`turn ${current.name}: ${now()} exit 0`);
  turnsLog(`turn ${current.name}: result events ${current.results}`);
  ready = true;
}

let buffer = '';
claude.stdout.on('data', (chunk) => {
  buffer += chunk;
  let end;
  while ((end = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, end);
    buffer = buffer.slice(end + 1);
    if (line.trim()) receive(line);
  }
});

claude.on('exit', (code, signal) => {
  if (current && current.results === 0) turnsLog(`turn ${current.name}: ${now()} exit ${code ?? signal}`);
  process.exit(code ?? 1);
});

const poll = setInterval(() => {
  if (!ready || closing) return;
  const next = fs.readdirSync(inbox).filter((name) => name.endsWith('.txt')).sort()[0];
  if (!next) return;
  const file = path.join(inbox, next);
  const text = fs.readFileSync(file, 'utf8').replace(/\n$/, '');
  fs.renameSync(file, `${file}.sent`);
  if (next.startsWith('END')) {
    closing = true;
    clearInterval(poll);
    claude.stdin.end();
    return;
  }
  send(text);
}, POLL_MS);

#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WORK_FOLDER = 'Meu Estúdio';
const LINUX_HOME = '/home/criadora';
const WINDOWS_HOME = 'C:\\Users\\Criadora';

const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/g;
const TOOL_USE = /\btoolu_[0-9A-Za-z]+\b/g;
const AGENT = /\ba[0-9a-f]{16}\b/g;

const PRIVATE_MARKS = [
  /\/home\/(?!criadora\b)[^/\s"']+/g,
  /[A-Za-z]:\\+Users\\+(?!Criadora\b)[^\\\s"']+/g,
  /sk-ant-[\w-]*/g,
  /\beyJ[\w-]{20,}/g,
  /[\w.+-]+@[\w-]+\.[\w.-]+/g,
  /OAUTH/g,
];

const slugOf = (folder) => folder.replace(/[^A-Za-z0-9]/g, '-');

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const windowsFormOf = (posixPath) => {
  const mounted = /^\/mnt\/([a-z])\/(.*)$/.exec(posixPath);
  return mounted ? `${mounted[1].toUpperCase()}:\\${mounted[2].replaceAll('/', '\\')}` : null;
};

function pathRewrites(sandbox) {
  const linux = [
    [`${sandbox}/config`, `${LINUX_HOME}/.claude`],
    [slugOf(`${sandbox}/${WORK_FOLDER}`), slugOf(`${LINUX_HOME}/${WORK_FOLDER}`)],
    [sandbox, LINUX_HOME],
  ];
  const windowsSandbox = windowsFormOf(sandbox);
  if (!windowsSandbox) return linux;
  const profile = windowsSandbox.split('\\AppData')[0];
  return [
    [`${windowsSandbox}\\config`, `${WINDOWS_HOME}\\.claude`],
    [slugOf(`${windowsSandbox}\\${WORK_FOLDER}`), slugOf(`${WINDOWS_HOME}\\${WORK_FOLDER}`)],
    [windowsSandbox, WINDOWS_HOME],
    [profile, WINDOWS_HOME],
  ];
}

function standIns() {
  const maps = new Map();
  const standInFor = (kind, original, format) => {
    const known = maps.get(kind) ?? new Map();
    maps.set(kind, known);
    if (!known.has(original)) known.set(original, format(known.size + 1));
    return known.get(original);
  };
  return (text) => text
    .replace(UUID, (id) => standInFor('uuid', id, (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`))
    .replace(TOOL_USE, (id) => standInFor('toolu', id, (n) => `toolu_${String(n).padStart(24, '0')}`))
    .replace(AGENT, (id) => standInFor('agent', id, (n) => `a${String(n).padStart(16, '0')}`));
}

const mapStrings = (value, change) => {
  if (typeof value === 'string') return change(value);
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, change));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapStrings(item, change)]));
  }
  return value;
};

function privateMarksIn(text, users) {
  const names = users.map((user) => new RegExp(escaped(user), 'gi'));
  return [...PRIVATE_MARKS, ...names].flatMap((mark) => text.match(mark) ?? []);
}

export function anonymize(events, { sandbox, users = [] }) {
  const rewrites = pathRewrites(sandbox);
  const replaceIds = standIns();
  const anonymous = events.map((event) => mapStrings(event, (text) => {
    const moved = rewrites.reduce((current, [from, to]) => current.replaceAll(from, to), text);
    return replaceIds(moved);
  }));
  const marks = privateMarksIn(JSON.stringify(anonymous), users);
  if (marks.length > 0) throw new Error(`private content left in the events: ${[...new Set(marks)].join(', ')}`);
  return anonymous;
}

function main([runFolder, fixture]) {
  if (!runFolder || !fixture) {
    console.error('usage: node scripts/painel-sonda/anonimizar.mjs <run folder> <fixture file>');
    return 2;
  }
  const { sandbox } = JSON.parse(fs.readFileSync(path.join(runFolder, 'resumo.json'), 'utf8'));
  const events = fs.readFileSync(path.join(runFolder, 'eventos.jsonl'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line).evento);
  const windowsUser = /^\/mnt\/[a-z]\/Users\/([^/]+)\//.exec(sandbox)?.[1];
  const users = [os.userInfo().username, windowsUser].filter(Boolean);
  const anonymous = anonymize(events, { sandbox, users });
  fs.mkdirSync(path.dirname(fixture), { recursive: true });
  fs.writeFileSync(fixture, `${anonymous.map((event) => JSON.stringify(event)).join('\n')}\n`);
  console.log(`${fixture}: ${anonymous.length} events`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}

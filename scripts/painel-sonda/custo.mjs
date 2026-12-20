#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RECORDER_SOURCE, hookCommand } from './plugin.mjs';

const USAGE = [
  'usage: node scripts/painel-sonda/custo.mjs micro --node <portable node folder> [--runs 30]',
  '       node scripts/painel-sonda/custo.mjs sessao <depuracao.log>...',
].join('\n');

const TICKS_PER_SECOND = 100;
const KILOBYTE = 1024;

const payloadOf = (bytes) => JSON.stringify({
  session_id: 'x',
  hook_event_name: 'PostToolUse',
  tool_name: 'Read',
  tool_response: { content: 'a'.repeat(Math.max(0, bytes - 120)) },
});

const childTicks = () => {
  const fields = fs.readFileSync('/proc/self/stat', 'utf8').replace(/^.*\) /, '').split(' ');
  return Number(fields[13]) + Number(fields[14]);
};

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const round = (value) => Math.round(value * 10) / 10;

function measure(label, command, input, env, runs) {
  const walls = [];
  const before = childTicks();
  for (let i = 0; i < runs; i += 1) {
    const started = process.hrtime.bigint();
    spawnSync('sh', ['-c', command], { input, env, stdio: ['pipe', 'ignore', 'ignore'] });
    walls.push(Number(process.hrtime.bigint() - started) / 1e6);
  }
  const cpuMs = ((childTicks() - before) * 1000) / TICKS_PER_SECOND / runs;
  return {
    variante: label, wallMedianaMs: round(median(walls)), wallMinMs: round(Math.min(...walls)), wallMaxMs: round(Math.max(...walls)), cpuPorChamadaMs: round(cpuMs),
  };
}

function micro(options) {
  const runs = Number(options.runs ?? 30);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sonda-custo-'));
  const withNode = path.join(root, 'com-node');
  const withoutNode = path.join(root, 'sem-node');
  const plugin = path.join(root, 'plugin');
  fs.mkdirSync(path.join(withNode, 'runtime'), { recursive: true });
  fs.symlinkSync(options.node, path.join(withNode, 'runtime', 'node'), 'dir');
  fs.mkdirSync(withoutNode, { recursive: true });
  fs.mkdirSync(path.join(plugin, 'hooks'), { recursive: true });
  fs.writeFileSync(path.join(plugin, 'hooks', 'gravar.mjs'), RECORDER_SOURCE);
  const log = path.join(root, 'eventos.jsonl');
  const env = (data) => ({
    ...process.env, CLAUDE_PLUGIN_ROOT: plugin, CLAUDE_PLUGIN_DATA: data, SONDA_LOG: log,
  });
  const command = hookCommand('gravar.mjs');
  const nodeBin = path.join(withNode, 'runtime', 'node', 'bin', 'node');
  const rows = [
    measure('shell sozinho (exit 0)', 'exit 0', '', env(withoutNode), runs),
    measure('o comando do hook, sem o Node do Estúdio', command, payloadOf(KILOBYTE), env(withoutNode), runs),
    measure('Node do Estúdio, script vazio', `"${nodeBin}" -e ""`, '', env(withNode), runs),
    ...[KILOBYTE, 100 * KILOBYTE, 2048 * KILOBYTE].map((bytes) => measure(
      `o comando do hook, com o Node, evento de ${bytes / KILOBYTE} KB`,
      command,
      payloadOf(bytes),
      env(withNode),
      runs,
    )),
  ];
  console.log(JSON.stringify({
    maquina: {
      cpu: os.cpus()[0].model, logicos: os.cpus().length, ramGb: Math.round(os.totalmem() / 2 ** 30 * 10) / 10, so: `${os.type()} ${os.release()}`, node: spawnSync(nodeBin, ['--version'], { encoding: 'utf8' }).stdout.trim(),
    },
    chamadas: runs,
    linhasGravadas: fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).length,
    linhas: rows,
  }, null, 2));
  fs.rmSync(root, { recursive: true, force: true });
}

const BLOCKING = /moved to the background \((\d+)ms\)/;
const REGISTERED = /^(\S+) \[DEBUG\] Hooks: Registering async hook (async_hook_\d+) /;
const FINISHED = /^(\S+) \[DEBUG\] Hooks: (async_hook_\d+) \(.*\) produced no response payload/;

function lifetimesOf(lines) {
  const registered = new Map();
  const lifetimes = [];
  for (const line of lines) {
    const start = REGISTERED.exec(line);
    if (start) registered.set(start[2], Date.parse(start[1]));
    const end = FINISHED.exec(line);
    if (end && registered.has(end[2])) lifetimes.push(Date.parse(end[1]) - registered.get(end[2]));
  }
  return lifetimes;
}

function session(files) {
  for (const file of files) {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    const blocking = lines.flatMap((line) => {
      const found = BLOCKING.exec(line);
      return found ? [Number(found[1])] : [];
    });
    const lifetimes = lifetimesOf(lines);
    console.log(JSON.stringify({
      arquivo: path.basename(path.dirname(file)),
      hooks: blocking.length,
      bloqueioMedianoMs: median(blocking),
      bloqueioMaximoMs: Math.max(...blocking),
      bloqueioTotalMs: blocking.reduce((sum, ms) => sum + ms, 0),
      vidaMedianaMs: median(lifetimes),
      vidaMaximaMs: Math.max(...lifetimes),
    }));
  }
}

const [mode, ...rest] = process.argv.slice(2);
if (mode === 'micro') {
  const options = {};
  for (let i = 0; i < rest.length; i += 2) options[rest[i].replace(/^--/, '')] = rest[i + 1];
  micro(options);
} else if (mode === 'sessao' && rest.length > 0) {
  session(rest);
} else {
  console.error(USAGE);
  process.exitCode = 2;
}

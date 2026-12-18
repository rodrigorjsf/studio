#!/usr/bin/env node
// Reads a verify-estudio evidence folder so a verifier does not hand-roll jq over turn streams:
//   evidence.mjs runs <runs folder> [<how many>]
//   evidence.mjs calls <evidence folder> [--turn <N>] [--subagents] [--grep <regex>]
// Self-contained (no import from the repo's scripts/): the helper's tests copy bin/ alone.
import fs from 'node:fs';
import path from 'node:path';

const WIDTH = 200;
const oneLine = (text) => String(text).replace(/\s+/g, ' ').trim();
const cut = (text) => (text.length > WIDTH ? `${text.slice(0, WIDTH - 1)}…` : text);

function summaryOf(name, input = {}) {
  if (name === 'Bash') return oneLine(input.command ?? '');
  if (name === 'Agent' || name === 'Task') return oneLine(`${input.subagent_type ?? '?'}: ${input.description ?? ''}`);
  if (name === 'Skill') return oneLine(`${input.skill ?? '?'}${input.args ? ` ${input.args}` : ''}`);
  if (input.file_path) return input.file_path;
  if (input.pattern) return oneLine(`${input.pattern}${input.path ? ` in ${input.path}` : ''}`);
  if (input.url) return input.url;
  if (input.query) return oneLine(input.query);
  return JSON.stringify(input);
}

const readJsonl = (file) => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((line) => {
  try { return [JSON.parse(line)]; } catch { return []; }
});

function callsOf(entries) {
  const failed = new Set();
  const calls = [];
  const seen = new Set();
  for (const entry of entries) {
    const blocks = Array.isArray(entry.message?.content) ? entry.message.content : [];
    for (const block of blocks) {
      if (block.type === 'tool_result' && block.is_error) failed.add(block.tool_use_id);
      if (block.type === 'tool_use' && !seen.has(block.id)) {
        seen.add(block.id);
        calls.push(block);
      }
    }
  }
  return calls.map((call) => ({ name: call.name, summary: summaryOf(call.name, call.input), failed: failed.has(call.id) }));
}

const lineOf = (label, call) => `${label}  ${call.name}  ${cut(call.summary)}${call.failed ? '  -> error' : ''}`;

function walk(folder) {
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

function calls(evidence, args) {
  const turnAt = args.indexOf('--turn');
  const turn = turnAt >= 0 ? String(Number(args[turnAt + 1])).padStart(2, '0') : null;
  const grepAt = args.indexOf('--grep');
  const pattern = grepAt >= 0 ? new RegExp(args[grepAt + 1]) : null;
  const lines = [];
  if (args.includes('--subagents')) {
    for (const file of walk(path.join(evidence, 'transcripts')).filter((name) => name.split(path.sep).includes('subagents') && name.endsWith('.jsonl')).sort()) {
      const metaFile = file.replace(/\.jsonl$/, '.meta.json');
      const persona = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')).agentType ?? 'unknown' : 'unknown';
      const label = `${persona} (${path.basename(file, '.jsonl')})`;
      for (const call of callsOf(readJsonl(file))) lines.push(lineOf(label, call));
    }
  } else {
    const turns = path.join(evidence, 'turns');
    const files = fs.existsSync(turns) ? fs.readdirSync(turns).filter((name) => /^\d+\.jsonl$/.test(name)).sort() : [];
    for (const name of files) {
      const label = name.replace(/\.jsonl$/, '');
      if (turn && label !== turn) continue;
      for (const call of callsOf(readJsonl(path.join(turns, name)))) lines.push(lineOf(label, call));
    }
  }
  for (const line of lines) if (!pattern || pattern.test(line)) console.log(line);
}

const unquote = (value) => value.replace(/^'(.*)'$/, '$1').replace(/^"(.*)"$/, '$1').replace(/\\(.)/g, '$1');

function runs(folder, howMany = '10') {
  if (!fs.existsSync(folder)) return;
  const entries = fs.readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory())
    .map((entry) => ({ name: entry.name, full: path.join(folder, entry.name), mtime: fs.statSync(path.join(folder, entry.name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, Number(howMany));
  for (const { name, full, mtime } of entries) {
    const text = (file) => (fs.existsSync(path.join(full, file)) ? fs.readFileSync(path.join(full, file), 'utf8') : '');
    const head = text('repo-head.txt').split('\n')[0].slice(0, 7) || '?';
    const exits = [...text('turns.log').matchAll(/^turn \d+: \S+ exit (\d+)$/gm)].map(([, code]) => code);
    const turnsPart = exits.length ? `${exits.length} turns, last exit ${exits.at(-1)}` : '0 turns';
    const pluginData = text('plugin-data.txt').split(':')[0].trim() || '?';
    const sandboxLine = text('run.env').split('\n').find((line) => line.startsWith('SANDBOX='));
    const sandbox = sandboxLine && fs.existsSync(unquote(sandboxLine.slice('SANDBOX='.length))) ? 'present' : 'gone';
    console.log(`${name}  ${new Date(mtime).toISOString().slice(0, 16)}  head ${head}  ${turnsPart}  ${pluginData}  sandbox ${sandbox}`);
  }
}

const [command, folder, ...rest] = process.argv.slice(2);
if (command === 'calls' && folder) calls(folder, rest);
else if (command === 'runs' && folder) runs(folder, rest[0]);
else {
  process.stderr.write('usage: evidence.mjs runs <runs folder> [<how many>] | calls <evidence folder> [--turn <N>] [--subagents] [--grep <regex>]\n');
  process.exit(2);
}

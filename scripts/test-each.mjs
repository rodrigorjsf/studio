#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const testEnv = path.join(root, 'scripts', 'test-env.mjs');
const COUNTS = ['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo'];
const SHOWN = ['tests', 'pass', 'fail', 'skipped'];
const SKIPPED_TEST = /^[ \t]*ok \d+ - .*? # SKIP(?: (.*))?$/gm;
const NO_REASON = 'no reason given';
const { NODE_TEST_CONTEXT, ...ownEnv } = process.env;

const testFilesOf = (args) => (args.length > 0 ? args : fs.globSync('tests/**/*.test.mjs', { cwd: root }).sort());

function summaryOf(tap) {
  const summary = {};
  for (const [, name, value] of tap.matchAll(/^# (\w+) (\d+)$/gm)) {
    if (COUNTS.includes(name)) summary[name] = Number(value);
  }
  return COUNTS.every((name) => name in summary) ? summary : null;
}

function skipReasonsOf(tap) {
  const skippedPerReason = new Map();
  for (const [, reason = NO_REASON] of tap.matchAll(SKIPPED_TEST)) {
    skippedPerReason.set(reason, (skippedPerReason.get(reason) ?? 0) + 1);
  }
  return skippedPerReason;
}

const countsLine = (counts) => SHOWN.map((name) => `${name} ${counts[name]}`).join(' ')
  + (counts.cancelled ? ` cancelled ${counts.cancelled}` : '') + (counts.todo ? ` todo ${counts.todo}` : '');

const seconds = (started) => `${((Date.now() - started) / 1000).toFixed(1)} s`;

function runFile(file) {
  const started = Date.now();
  const r = spawnSync(process.execPath, [testEnv, 'run', '--', process.execPath, '--test', '--test-reporter=tap', file], {
    cwd: root, env: ownEnv, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
  });
  const exit = r.status ?? r.signal ?? 'unknown';
  const summary = summaryOf(r.stdout ?? '');
  const ok = r.status === 0 && summary !== null && summary.fail === 0 && summary.cancelled === 0;
  if (!ok) process.stdout.write(`\n--- ${file} ---\n${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? `${r.error}\n` : ''}\n`);
  const detail = summary ? countsLine(summary) : `no test summary (exit ${exit})`;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${file}  ${detail}  (${seconds(started)})`);
  for (const [reason, skipped] of skipReasonsOf(r.stdout ?? '')) console.log(`     skipped ${skipped}: ${reason}`);
  return { file, ok, summary };
}

const started = Date.now();
const results = testFilesOf(process.argv.slice(2)).map(runFile);
const total = Object.fromEntries(COUNTS.map((name) => [name, results.reduce((sum, { summary }) => sum + (summary?.[name] ?? 0), 0)]));
const failed = results.filter(({ ok }) => !ok);
console.log(`total: ${results.length} files, ${countsLine(total)}  (${seconds(started)})`);
for (const { file } of failed) console.log(`failed: ${file}`);
process.exit(failed.length > 0 ? 1 : 0);

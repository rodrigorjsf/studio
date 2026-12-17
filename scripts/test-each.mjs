#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { declaredResourceClasses } from './check-test-classes.mjs';
import { testFilesIn } from './lib/test-files.mjs';
import { budgetOf, longestFirst, runScheduled } from './lib/test-schedule.mjs';
import { readTimings, writeTimings } from './lib/test-timings.mjs';
import { testEnvironment } from './test-env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = 'usage: node scripts/test-each.mjs [--serial] [test files...]';
const SERIAL = '--serial';
const COUNTS = ['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo'];
const SHOWN = ['tests', 'pass', 'fail', 'skipped'];
const SKIPPED_TEST = /^[ \t]*ok \d+ - .*? # SKIP(?: (.*))?$/gm;
const NO_REASON = 'no reason given';
const STOP_SIGNALS = ['SIGINT', 'SIGTERM'];
const { NODE_TEST_CONTEXT, ...ownEnv } = process.env;
const timingsFile = process.env.ESTUDIO_TEST_TIMINGS ?? path.join(root, 'tmp', 'test-each-timings.json');
const runningChildren = new Set();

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

const secondsSince = (started) => (Date.now() - started) / 1000;

function keyOf(file) {
  const absolute = path.resolve(root, file);
  const relative = path.relative(root, absolute);
  return relative.startsWith('..') || path.isAbsolute(relative) ? absolute : relative.split(path.sep).join('/');
}

function classesOf(file) {
  try {
    return declaredResourceClasses(fs.readFileSync(path.resolve(root, file), 'utf8'));
  } catch {
    return [];
  }
}

function judge({ file, started, status, signal, stdout, stderr, spawnError }) {
  const summary = summaryOf(stdout);
  const ok = status === 0 && summary !== null && summary.fail === 0 && summary.cancelled === 0;
  const detail = summary ? countsLine(summary) : `no test summary (exit ${status ?? signal ?? 'unknown'})`;
  const seconds = secondsSince(started);
  const failureOutput = ok ? '' : `\n--- ${file} ---\n${stdout}${stderr}${spawnError ? `${spawnError}\n` : ''}\n`;
  const skipLines = [...skipReasonsOf(stdout)].map(([reason, skipped]) => `     skipped ${skipped}: ${reason}\n`).join('');
  const text = `${failureOutput}${ok ? 'ok  ' : 'FAIL'} ${file}  ${detail}  (${seconds.toFixed(1)} s)\n${skipLines}`;
  return { file, ok, summary, seconds, text };
}

function runFile(file, environment) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, ['--test-reporter=tap', file], { cwd: root, env: environment, stdio: ['ignore', 'pipe', 'pipe'] });
    runningChildren.add(child);
    let stdout = '';
    let stderr = '';
    let spawnError = null;
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.setEncoding('utf8').on('data', (chunk) => {
      stderr += chunk;
    });
    child.once('error', (error) => {
      spawnError = error;
    });
    child.once('close', (status, signal) => {
      runningChildren.delete(child);
      resolve(judge({ file, started, status, signal, stdout, stderr, spawnError }));
    });
  });
}

function parseArguments(args) {
  const options = args.filter((arg) => arg.startsWith('--'));
  if (options.some((option) => option !== SERIAL)) return null;
  return { serial: options.length > 0, files: args.filter((arg) => !arg.startsWith('--')) };
}

async function main(args) {
  const parsed = parseArguments(args);
  if (parsed === null) {
    console.error(USAGE);
    return 2;
  }
  const files = parsed.files.length > 0 ? parsed.files : testFilesIn(root);
  const environment = testEnvironment(root, ownEnv);
  const timings = readTimings(timingsFile);
  const jobs = longestFirst(files.map((file) => ({ file, classes: classesOf(file), seconds: timings[keyOf(file)] ?? null })));
  const results = [];
  const started = Date.now();

  await runScheduled(jobs, {
    ...budgetOf(process.env),
    maxRunning: parsed.serial ? 1 : Number.POSITIVE_INFINITY,
    run: async ({ file }) => {
      const result = await runFile(file, environment);
      results.push(result);
      process.stdout.write(result.text);
      if (result.ok) {
        timings[keyOf(file)] = result.seconds;
        writeTimings(timingsFile, timings);
      }
    },
  });

  const total = Object.fromEntries(COUNTS.map((name) => [name, results.reduce((sum, { summary }) => sum + (summary?.[name] ?? 0), 0)]));
  const failed = results.filter(({ ok }) => !ok);
  console.log(`total: ${results.length} files, ${countsLine(total)}  (${secondsSince(started).toFixed(1)} s)`);
  for (const { file } of failed) console.log(`failed: ${file}`);
  return failed.length > 0 ? 1 : 0;
}

process.on('exit', () => runningChildren.forEach((child) => child.kill()));
for (const signal of STOP_SIGNALS) process.once(signal, () => process.exit(128 + os.constants.signals[signal]));
process.exitCode = await main(process.argv.slice(2));

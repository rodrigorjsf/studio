#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareRuns, formatComparison, readRun } from './bench/compare.mjs';
import { recordGate } from './bench/gate.mjs';
import { stopEverythingMeasured } from './bench/measure.mjs';
import { runBenchmark } from './bench/run.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = [
  'usage: node scripts/bench.mjs run [--out <file>] [--only <step,step>] [--cpu-only] [--repeat <n>] [--speech voice|tone] [--master-seconds <n>] [--narrado-seconds <n>] [--node <path>] [--timeout-seconds <n>] [--wait-quiet-seconds <n>] [--keep]',
  '       node scripts/bench.mjs compare <first.json> <second.json> [--force] [--json]',
  '       node scripts/bench.mjs gate [--out <file>] [--from <test-each output>] [<test file>...]',
].join('\n');
const DEFAULT_MASTER_SECONDS = 60;
const DEFAULT_NARRADO_SECONDS = 20;
const DEFAULT_TIMEOUT_SECONDS = 30 * 60;
const INTERRUPTED_EXIT_CODE = 130;

function usageError(message) {
  process.stderr.write(`bench: ${message}\n${USAGE}\n`);
  process.exit(2);
}

function flagReader(args) {
  let position = 0;
  return {
    hasMore: () => position < args.length,
    next: () => args[position++],
    valueOf(flag) {
      if (position >= args.length) usageError(`${flag} takes a value`);
      return args[position++];
    },
  };
}

function wholeNumber(flag, value) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) usageError(`${flag} takes a whole number of at least 1`);
  return number;
}

function runOptions(args) {
  const options = {
    repoRoot, only: null, cpuOnly: false, repeat: 1, speech: 'voice', masterSeconds: DEFAULT_MASTER_SECONDS, narradoSeconds: DEFAULT_NARRADO_SECONDS, node: process.execPath, keep: false, timeoutSeconds: DEFAULT_TIMEOUT_SECONDS, waitQuietSeconds: 0, out: 'bench.json',
  };
  const reader = flagReader(args);
  while (reader.hasMore()) {
    const flag = reader.next();
    if (flag === '--out') options.out = reader.valueOf(flag);
    else if (flag === '--only') options.only = reader.valueOf(flag).split(',').filter(Boolean);
    else if (flag === '--cpu-only') options.cpuOnly = true;
    else if (flag === '--keep') options.keep = true;
    else if (flag === '--repeat') options.repeat = wholeNumber(flag, reader.valueOf(flag));
    else if (flag === '--master-seconds') options.masterSeconds = wholeNumber(flag, reader.valueOf(flag));
    else if (flag === '--narrado-seconds') options.narradoSeconds = wholeNumber(flag, reader.valueOf(flag));
    else if (flag === '--timeout-seconds') options.timeoutSeconds = wholeNumber(flag, reader.valueOf(flag));
    else if (flag === '--wait-quiet-seconds') options.waitQuietSeconds = wholeNumber(flag, reader.valueOf(flag));
    else if (flag === '--node') options.node = path.resolve(reader.valueOf(flag));
    else if (flag === '--speech') {
      options.speech = reader.valueOf(flag);
      if (!['voice', 'tone'].includes(options.speech)) usageError('--speech is voice or tone');
    } else usageError(`unknown option ${flag}`);
  }
  return options;
}

async function run(args) {
  const { out, ...options } = runOptions(args);
  const result = await runBenchmark(options, (line) => process.stderr.write(`${line}\n`));
  fs.writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`);
  const count = (status) => result.steps.filter((step) => step.status === status).length;
  process.stdout.write(`bench: wrote ${path.resolve(out)} (${count('measured')} measured, ${count('skipped')} skipped, ${count('failed')} failed)\n`);
  return count('failed') > 0 ? 1 : 0;
}

function compare(args) {
  const files = args.filter((arg) => !arg.startsWith('--'));
  if (files.length !== 2) usageError('compare takes two benchmark files');
  const comparison = compareRuns(readRun(files[0]), readRun(files[1]), { force: args.includes('--force') });
  process.stdout.write(args.includes('--json') ? `${JSON.stringify(comparison, null, 2)}\n` : formatComparison(comparison));
  return comparison.comparable ? 0 : 2;
}

async function gate(args) {
  let out = 'gate-baseline.json';
  let from = null;
  const files = [];
  const reader = flagReader(args);
  while (reader.hasMore()) {
    const argument = reader.next();
    if (argument === '--out') out = reader.valueOf(argument);
    else if (argument === '--from') from = reader.valueOf(argument);
    else if (argument.startsWith('--')) usageError(`unknown option ${argument}`);
    else files.push(argument);
  }
  const { result, exitCode } = await recordGate({ repoRoot, files, from }, (line) => process.stderr.write(`${line}\n`));
  fs.writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`);
  process.stdout.write(`bench: wrote ${path.resolve(out)} (${result.files.length} files, ${result.total.seconds} s, ${result.green ? 'green' : 'not green'})\n`);
  return exitCode;
}

async function main([command, ...args]) {
  if (process.platform === 'win32') usageError('the benchmark measures process trees with ps and times, so it runs on Linux and macOS (inside WSL on Windows)');
  if (command === 'run') return run(args);
  if (command === 'compare') return compare(args);
  if (command === 'gate') return gate(args);
  return usageError(`unknown command ${command ?? ''}`.trim());
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await stopEverythingMeasured();
    process.exit(INTERRUPTED_EXIT_CODE);
  });
}

try {
  process.exit(await main(process.argv.slice(2)));
} catch (error) {
  process.stderr.write(`bench: ${error.message}\n`);
  process.exit(2);
}

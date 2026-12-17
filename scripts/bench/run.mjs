import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Fixtures, cacheFolderOf } from './fixtures.mjs';
import { commitOf, machineProfile } from './machine.mjs';
import {
  MEASURES, measureCommand, nvidiaBusyShare, nvidiaUsedMib,
} from './measure.mjs';
import { busyShare, waitForQuiet } from './quiet.mjs';
import { STEPS, STEP_IDS } from './steps.mjs';
import { discoverTools, unmetRequirement } from './tools.mjs';

export const SCHEMA_VERSION = 1;

const REASON_CHARS = 500;
const HIDDEN_CARD = '-1';
const BUSY_SAMPLE_MS = 1000;
const BUSY_PAUSE_MS = 2000;
const QUIET_BELOW = 0.1;
const MS_PER_SECOND = 1000;

export const MEASUREMENT_METHODS = {
  wallMs: 'monotonic clock from the start of the step to the exit of its last process',
  cpuMs: 'user plus system time of every process the step started and waited for, read from the shell builtin times',
  peakRamMb: 'highest sum of the resident set sizes of the step\'s process tree, sampled every 150 ms',
  peakVramMb: 'highest NVIDIA memory.used above its value before the step, sampled every 400 ms; null without a card or on a CPU-only run',
};

const median = (values) => {
  const sorted = values.filter((value) => value !== null).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
};

const spreadOf = (values) => {
  const middle = median(values);
  return middle ? Math.round(((Math.max(...values) - Math.min(...values)) / middle) * 1000) / 1000 : 0;
};

function dataFolderOf(repoRoot, environment) {
  if (environment.ESTUDIO_DADOS) return path.resolve(environment.ESTUDIO_DADOS);
  const shared = spawnSync(process.execPath, [path.join(repoRoot, 'scripts', 'test-env.mjs'), 'folder'], { encoding: 'utf8' });
  return shared.status === 0 ? shared.stdout.trim() : '';
}

const lastLines = (text) => text.trim().split('\n').slice(-3).join(' | ').slice(0, REASON_CHARS);

async function measureStep(step, ctx, repeats) {
  const runs = [];
  let detail = {};
  let iterations = 1;
  let busyBefore = 0;
  for (let attempt = 0; attempt < repeats; attempt += 1) {
    const state = await step.prepare?.(ctx);
    const spec = await step.command(ctx, state);
    const machine = await waitForQuiet({
      probe: async () => Math.max(await busyShare(BUSY_SAMPLE_MS), ctx.measuresCard ? (await nvidiaBusyShare()) ?? 0 : 0), maxBusy: QUIET_BELOW, timeoutMs: ctx.waitQuietMs, pauseMs: BUSY_PAUSE_MS,
    });
    busyBefore = Math.max(busyBefore, machine.busy);
    const run = await measureCommand({
      argv: spec.argv,
      cwd: spec.cwd,
      env: { ...ctx.environment, ...spec.env },
      iterations: spec.iterations ?? 1,
      gpuProbe: ctx.measuresCard ? nvidiaUsedMib : null,
      timeoutMs: ctx.timeoutMs,
    });
    if (run.timedOut) throw new Error(`timed out after ${ctx.timeoutMs / MS_PER_SECOND} s and stopped with everything it had started`);
    if (run.exitCode !== 0) throw new Error(`exit ${run.exitCode}: ${lastLines(run.stderrTail || run.stdoutTail)}`);
    if (run.cpuMs === null) throw new Error('the CPU time of the step could not be read');
    detail = (await step.after?.(ctx, run, state)) ?? {};
    iterations = spec.iterations ?? 1;
    runs.push(run);
  }
  return {
    repeats,
    iterations,
    busyBefore,
    measures: Object.fromEntries(MEASURES.map((name) => [name, median(runs.map((run) => run[name]))])),
    ...(repeats > 1 ? { wallSpread: spreadOf(runs.map((run) => run.wallMs)), runs: runs.map((run) => Object.fromEntries(MEASURES.map((name) => [name, run[name]]))) } : {}),
    detail,
  };
}

async function resultOf(step, ctx, repeats, log) {
  const unmet = unmetRequirement(step, ctx);
  if (unmet) return { id: step.id, status: 'skipped', reason: unmet };
  log(`bench: ${step.id}`);
  try {
    return { id: step.id, status: 'measured', ...(await measureStep(step, ctx, repeats)) };
  } catch (error) {
    return { id: step.id, status: 'failed', reason: String(error.message ?? error).slice(0, REASON_CHARS) };
  }
}

export function stepIdsOf(only) {
  if (!only) return STEP_IDS;
  const unknown = only.filter((id) => !STEP_IDS.includes(id));
  if (unknown.length > 0) throw new Error(`unknown step ${unknown.join(', ')}; the steps are ${STEP_IDS.join(', ')}`);
  return STEP_IDS.filter((id) => only.includes(id));
}

export async function runBenchmark(options, log = () => {}) {
  const {
    repoRoot, only, cpuOnly, repeat, speech, masterSeconds, narradoSeconds, node, keep, timeoutSeconds, waitQuietSeconds, environment = process.env,
  } = options;
  const selected = stepIdsOf(only);
  if (cpuOnly) process.env.CUDA_VISIBLE_DEVICES = HIDDEN_CARD;
  const dataFolder = dataFolderOf(repoRoot, environment);
  const tools = discoverTools({ repoRoot, dataFolder });
  const machine = machineProfile();
  const workFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-bench-'));
  const fixtures = new Fixtures({
    repoRoot,
    dataFolder,
    tools,
    workFolder,
    cacheFolder: cacheFolderOf(environment),
    speech,
    masterSeconds,
    narradoSeconds,
    node,
    environment: {},
    timeoutMs: timeoutSeconds * MS_PER_SECOND,
  });
  const ctx = {
    repoRoot, dataFolder, tools, fixtures, node, speech, cpuOnly, environment: {}, network: environment.ESTUDIO_TESTE_REDE === '1', measuresCard: machine.gpu !== null && !cpuOnly, timeoutMs: timeoutSeconds * MS_PER_SECOND, waitQuietMs: waitQuietSeconds * MS_PER_SECOND,
  };
  const startedAt = new Date().toISOString();
  const steps = [];
  try {
    for (const step of STEPS.filter(({ id }) => selected.includes(id))) steps.push(await resultOf(step, ctx, repeat, log));
  } finally {
    if (keep) {
      log(`bench: kept ${workFolder}`);
    } else {
      fixtures.supportModules?.narrado.cleanup();
      fs.rmSync(workFolder, { recursive: true, force: true });
    }
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    startedAt,
    commit: commitOf(repoRoot),
    mode: cpuOnly ? 'cpu-only' : 'gpu',
    machine,
    measurement: MEASUREMENT_METHODS,
    fixtures: {
      speech,
      masterSeconds,
      narradoSeconds: speech === 'tone' ? narradoSeconds : null,
      ...fixtures.identity,
    },
    steps,
  };
}

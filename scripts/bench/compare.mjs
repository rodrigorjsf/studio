import fs from 'node:fs';
import { MEASURES } from './measure.mjs';

const NOISE_FLOOR = 0.05;
const BUSY_WARNING = 0.15;
const PERCENT = 100;
const PER_ITERATION = new Set(['wallMs', 'cpuMs']);
const COLUMNS = { wallMs: 'wall ms', cpuMs: 'cpu ms', peakRamMb: 'ram MB', peakVramMb: 'vram MB' };

export function readRun(file) {
  const run = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (run.schemaVersion !== 1 || !Array.isArray(run.steps)) throw new Error(`${file} is not a benchmark run of this schema (schemaVersion 1)`);
  return run;
}

const comparabilityKey = ({ machine, mode, fixtures }) => ({
  mode,
  os: machine.os,
  wsl: machine.wsl,
  cpuModel: machine.cpu.model,
  logicalProcessors: machine.cpu.logical,
  physicalCores: machine.cpu.physical,
  ramMb: machine.ramMb,
  gpu: machine.gpu?.name ?? null,
  speech: fixtures.speech,
  masterSeconds: fixtures.masterSeconds,
  narradoSeconds: fixtures.narradoSeconds,
  masterSha256: fixtures.masterSha256,
  narradoSpeechSha256: fixtures.narradoSpeechSha256,
});

export function differencesBetween(a, b) {
  const left = comparabilityKey(a);
  const right = comparabilityKey(b);
  return Object.keys(left)
    .filter((key) => JSON.stringify(left[key]) !== JSON.stringify(right[key]))
    .filter((key) => !(key.endsWith('Sha256') && (left[key] === null || right[key] === null)))
    .map((key) => `${key}: ${JSON.stringify(left[key])} against ${JSON.stringify(right[key])}`);
}

const normalized = (step, name) => {
  const value = step.measures[name];
  return value !== null && PER_ITERATION.has(name) ? value / step.iterations : value;
};

function verdictOf(before, after) {
  const noise = Math.max(before.wallSpread ?? 0, after.wallSpread ?? 0, NOISE_FLOOR);
  const change = (normalized(after, 'wallMs') - normalized(before, 'wallMs')) / normalized(before, 'wallMs');
  if (Math.abs(change) <= noise) return 'same';
  return change < 0 ? 'faster' : 'slower';
}

function rowOf(id, before, after) {
  if (!before || !after) return { id, verdict: `only in ${before ? 'the first run' : 'the second run'}` };
  const unmeasured = [before, after].find((step) => step.status !== 'measured');
  if (unmeasured) return { id, verdict: `not compared: ${unmeasured.status}${unmeasured.reason ? ` (${unmeasured.reason})` : ''}` };
  const measures = Object.fromEntries(MEASURES.map((name) => {
    const [first, second] = [normalized(before, name), normalized(after, name)];
    const change = first && second !== null ? Math.round(((second - first) / first) * PERCENT) : null;
    return [name, { before: first, after: second, changePercent: change }];
  }));
  return {
    id, measures, verdict: verdictOf(before, after), busyBefore: [before.busyBefore ?? null, after.busyBefore ?? null],
  };
}

export function compareRuns(a, b, { force = false } = {}) {
  const differences = differencesBetween(a, b);
  if (differences.length > 0 && !force) return { comparable: false, differences, rows: [] };
  const ids = [...new Set([...a.steps.map(({ id }) => id), ...b.steps.map(({ id }) => id)])];
  const find = (run, id) => run.steps.find((step) => step.id === id);
  return { comparable: true, differences, rows: ids.map((id) => rowOf(id, find(a, id), find(b, id))) };
}

const cell = ({ before, after, changePercent }) => {
  if (before === null || after === null) return 'n/a';
  const change = changePercent === null ? '' : ` (${changePercent > 0 ? '+' : ''}${changePercent}%)`;
  return `${Math.round(before)} -> ${Math.round(after)}${change}`;
};

const busyNote = (busyBefore) => (busyBefore.some((share) => share > BUSY_WARNING)
  ? [`machine busy before the step: ${busyBefore.map((share) => (share === null ? 'unknown' : `${Math.round(share * PERCENT)}%`)).join(' and ')}`]
  : []);

export function formatComparison({ comparable, differences, rows }) {
  if (!comparable) {
    return `not comparable: the two runs differ in\n${differences.map((line) => `  ${line}`).join('\n')}\n(--force compares them anyway)\n`;
  }
  const lines = rows.map(({
    id, measures, verdict, busyBefore,
  }) => (measures
    ? [id, ...MEASURES.map((name) => `${COLUMNS[name]} ${cell(measures[name])}`), verdict, ...busyNote(busyBefore)].join('  |  ')
    : `${id}  |  ${verdict}`));
  const warning = differences.length > 0 ? `compared with --force although the runs differ in\n${differences.map((line) => `  ${line}`).join('\n')}\n` : '';
  const note = `wall and cpu are per iteration; "same" means the wall time moved by no more than ${NOISE_FLOOR * PERCENT}% or the larger spread of the repeated runs\n`;
  return `${warning}${lines.join('\n')}\n${note}`;
}

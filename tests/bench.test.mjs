import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { needsRender, tools } from './support/tools.mjs';

export const resourceClasses = ['render'];

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bench = path.join(repoRoot, 'scripts', 'bench.mjs');
const { measureCommand, nvidiaBusyShare } = await import(path.join(repoRoot, 'scripts', 'bench', 'measure.mjs'));
const { busyShare, waitForQuiet } = await import(path.join(repoRoot, 'scripts', 'bench', 'quiet.mjs'));

const needsRenderAndPython = tools.python ? needsRender : { skip: 'no provisioned Python (set ESTUDIO_DADOS to an installed plugin data folder)' };

const roots = [];
after(() => roots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

const temporaryFolder = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-bench-'));
  roots.push(root);
  return root;
};

const HOLD_MEGABYTES = 200;
const BURN_MILLISECONDS = 600;
const burnFor = (milliseconds) => `const until = Date.now() + ${milliseconds}; let spin = 0; while (Date.now() < until) spin += 1;`;
const holdAndBurn = `const held = Buffer.alloc(${HOLD_MEGABYTES} * 1024 * 1024, 1); ${burnFor(BURN_MILLISECONDS)} console.log(held.length > 0 ? 'done' : 'empty');`;
const nodeEval = (script) => [process.execPath, '-e', script];

test('a measured command reports its wall time, its CPU time and the peak memory of its whole process tree', async () => {
  const nested = `require('node:child_process').execFileSync(process.execPath, ['-e', ${JSON.stringify(holdAndBurn)}], { stdio: 'inherit' })`;

  const result = await measureCommand({ argv: nodeEval(nested) });

  assert.equal(result.exitCode, 0, result.stderrTail);
  assert.match(result.stdoutTail, /done/);
  assert.ok(result.wallMs >= BURN_MILLISECONDS, `wall ${result.wallMs} ms`);
  assert.ok(result.cpuMs >= BURN_MILLISECONDS * 0.5, `cpu ${result.cpuMs} ms`);
  assert.ok(result.peakRamMb >= HOLD_MEGABYTES * 0.75, `ram ${result.peakRamMb} MB`);
  assert.equal(result.peakVramMb, null);
});

test('CPU time counts a process whose parent was killed before it finished, because the command still waited for it', async () => {
  const orphanBurns = 1500;
  const finished = path.join(temporaryFolder(), 'finished');
  const burner = `${burnFor(orphanBurns)} require('node:fs').writeFileSync(${JSON.stringify(finished)}, 'done');`;
  const middle = `require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(burner)}], { stdio: 'ignore' }); setInterval(() => {}, 1000);`;
  const launcher = `
    const { spawn } = require('node:child_process');
    const fs = require('node:fs');
    const middle = spawn(process.execPath, ['-e', ${JSON.stringify(middle)}], { stdio: 'ignore' });
    setTimeout(() => {
      middle.kill('SIGKILL');
      setInterval(() => { if (fs.existsSync(${JSON.stringify(finished)})) process.exit(0); }, 50);
    }, 400);
  `;

  const result = await measureCommand({ argv: nodeEval(launcher) });

  assert.equal(result.exitCode, 0, result.stderrTail);
  assert.ok(result.cpuMs >= orphanBurns * 0.5, `cpu ${result.cpuMs} ms of the ${orphanBurns} ms the orphan burned`);
});

test('a command that outlives its time limit is stopped with every process it started and is reported as timed out', async () => {
  const pidFile = path.join(temporaryFolder(), 'grandchild.pid');
  const grandchild = `require('node:fs').writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(() => {}, 1000);`;
  const launcher = `
    require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(grandchild)}], { stdio: 'ignore' });
    setInterval(() => {}, 1000);
  `;

  const result = await measureCommand({ argv: nodeEval(launcher), timeoutMs: 1500 });

  assert.equal(result.timedOut, true);
  assert.notEqual(result.exitCode, 0);
  assert.ok(result.wallMs < 10000, `wall ${result.wallMs} ms`);
  const grandchildPid = Number(fs.readFileSync(pidFile, 'utf8'));
  const stillAlive = () => {
    try {
      process.kill(grandchildPid, 0);
      return true;
    } catch {
      return false;
    }
  };
  for (let waited = 0; stillAlive() && waited < 3000; waited += 100) await new Promise((resolve) => { setTimeout(resolve, 100); });
  assert.equal(stillAlive(), false);
});

test('a command that finishes inside its time limit is not reported as timed out', async () => {
  const result = await measureCommand({ argv: nodeEval('process.exit(0)'), timeoutMs: 60000 });

  assert.equal(result.timedOut, false);
  assert.equal(result.exitCode, 0);
});

const probeOf = (levels) => async () => levels.shift() ?? levels.at(-1);

test('a machine that is already quiet is measured at once', async () => {
  const result = await waitForQuiet({ probe: probeOf([0.02]), maxBusy: 0.1, timeoutMs: 5000, pauseMs: 5 });

  assert.deepEqual({ quiet: result.quiet, busy: result.busy }, { quiet: true, busy: 0.02 });
});

test('a busy machine is waited for until the other work stops', async () => {
  const levels = [0.9, 0.8, 0.5, 0.05];

  const result = await waitForQuiet({ probe: probeOf(levels), maxBusy: 0.1, timeoutMs: 5000, pauseMs: 5 });

  assert.deepEqual({ quiet: result.quiet, busy: result.busy, probesLeft: levels.length }, { quiet: true, busy: 0.05, probesLeft: 0 });
});

test('a machine that never goes quiet is reported busy once the wait is over, with how busy it was', async () => {
  const result = await waitForQuiet({ probe: async () => 0.7, maxBusy: 0.1, timeoutMs: 100, pauseMs: 10 });

  assert.deepEqual({ quiet: result.quiet, busy: result.busy }, { quiet: false, busy: 0.7 });
});

test('with no time to wait, the machine is looked at once and the answer is kept', async () => {
  let looks = 0;

  const result = await waitForQuiet({ probe: async () => { looks += 1; return 0.4; }, maxBusy: 0.1, timeoutMs: 0, pauseMs: 10 });

  assert.deepEqual({ quiet: result.quiet, busy: result.busy, looks }, { quiet: false, busy: 0.4, looks: 1 });
});

test('the busy share of the card is a share between 0 and 1, or nothing on a computer without one', async () => {
  const share = await nvidiaBusyShare();

  assert.ok(share === null || (share >= 0 && share <= 1), `busy ${share}`);
});

test('the busy share of the machine is how much of its processors other work keeps running', async () => {
  const burning = Array.from({ length: os.availableParallelism() }, () => spawn(process.execPath, ['-e', burnFor(2500)], { stdio: 'ignore' }));

  const share = await busyShare(1000);
  await Promise.all(burning.map((child) => new Promise((resolve) => { child.once('close', resolve); })));

  assert.ok(share >= 0.5 && share <= 1, `busy ${share}`);
});

test('a command that fails keeps its exit code and the end of what it printed', async () => {
  const result = await measureCommand({ argv: nodeEval('console.error("the reason"); process.exit(7)') });

  assert.equal(result.exitCode, 7);
  assert.match(result.stderrTail, /the reason/);
});

test('with a graphics card probe, the peak memory is how far the card went above where it stood before the command', async () => {
  const levels = [1000, 1000, 1400, 1900, 1200];
  const probe = async () => levels.shift() ?? 1200;

  const result = await measureCommand({ argv: nodeEval('setTimeout(() => {}, 1500)'), gpuProbe: probe });

  assert.equal(result.peakVramMb, 900);
});

test('a command run several times is measured as a whole and stops at the first run that fails', async () => {
  const log = path.join(temporaryFolder(), 'runs.log');
  const append = `require('node:fs').appendFileSync(${JSON.stringify(log)}, 'x')`;
  const appendThenFail = `${append}; process.exit(3)`;

  const together = await measureCommand({ argv: nodeEval(append), iterations: 4 });
  const stopped = await measureCommand({ argv: nodeEval(appendThenFail), iterations: 4 });

  assert.equal(together.exitCode, 0, together.stderrTail);
  assert.equal(stopped.exitCode, 3);
  assert.equal(fs.readFileSync(log, 'utf8'), 'xxxxx');
});

const MEASURES = ['wallMs', 'cpuMs', 'peakRamMb', 'peakVramMb'];
const RUN_LIMIT_MS = 120000;

function runBench(args, environment = {}) {
  const out = path.join(temporaryFolder(), 'bench.json');
  const r = spawnSync(process.execPath, [bench, 'run', '--out', out, ...args], {
    cwd: repoRoot, encoding: 'utf8', env: { ...process.env, ...environment }, timeout: RUN_LIMIT_MS,
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, result: fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null };
}

const emptyDataFolder = () => temporaryFolder();

function assertRunShape(result) {
  assert.equal(result.schemaVersion, 1);
  assert.match(result.commit.sha, /^[0-9a-f]{40}$/);
  assert.equal(typeof result.commit.dirty, 'boolean');
  assert.ok(['gpu', 'cpu-only'].includes(result.mode));
  assert.ok(Number.isInteger(result.machine.cpu.logical) && result.machine.cpu.logical >= 1);
  assert.ok(result.machine.cpu.physical === null || Number.isInteger(result.machine.cpu.physical));
  assert.ok(result.machine.ramMb > 0);
  assert.ok(result.machine.gpu === null || (typeof result.machine.gpu.name === 'string' && result.machine.gpu.vramMb > 0));
  assert.deepEqual(Object.keys(result.measurement), MEASURES);
  assert.ok(Array.isArray(result.steps) && result.steps.length > 0);
}

test('a step whose tool is missing is reported as skipped with its reason, with no measures at all', () => {
  const steps = ['transcricao-placa', 'transcricao-placa-longa', 'transcricao-processador', 'quadros-da-versao', 'prova-narrado', 'narracao-voz-gratis', 'narracao-do-roteiro', 'ingestao-gravado'];

  const { code, result } = runBench(['--only', steps.join(',')], { ESTUDIO_DADOS: emptyDataFolder() });

  assert.equal(code, 0);
  assertRunShape(result);
  assert.deepEqual(result.steps.map((step) => step.id), steps);
  for (const step of result.steps) {
    assert.equal(step.status, 'skipped', JSON.stringify(step));
    assert.ok(typeof step.reason === 'string' && step.reason.length > 0, JSON.stringify(step));
    assert.equal('measures' in step, false, JSON.stringify(step));
  }
});

test('the full Preparação downloads for real, so it is skipped unless the network tests are asked for, and says how to ask', () => {
  const { code, result } = runBench(['--only', 'preparacao-completa'], { ESTUDIO_DADOS: emptyDataFolder(), ESTUDIO_TESTE_REDE: '' });

  assert.equal(code, 0);
  assertRunShape(result);
  assert.deepEqual(result.steps.map((step) => [step.id, step.status]), [['preparacao-completa', 'skipped']]);
  assert.match(result.steps[0].reason, /ESTUDIO_TESTE_REDE=1/);
});

test('a measured step carries the four measures, the machine profile and what the benchmark measured', () => {
  const { code, result } = runBench(['--only', 'cli-estado,verificacao-do-computador', '--wait-quiet-seconds', '1'], { ESTUDIO_DADOS: emptyDataFolder() });

  assert.equal(code, 0);
  assertRunShape(result);
  assert.deepEqual(result.steps.map((step) => [step.id, step.status]), [['cli-estado', 'measured'], ['verificacao-do-computador', 'measured']]);
  for (const step of result.steps) {
    assert.deepEqual(Object.keys(step.measures), MEASURES);
    for (const name of MEASURES.slice(0, 3)) assert.ok(Number.isFinite(step.measures[name]) && step.measures[name] > 0, `${step.id} ${name}`);
    assert.ok(step.measures.peakVramMb === null || Number.isFinite(step.measures.peakVramMb));
    assert.ok(Number.isInteger(step.iterations) && step.iterations >= 1);
    assert.equal(step.repeats, 1);
    assert.ok(step.busyBefore >= 0 && step.busyBefore <= 1, `${step.id} was ${step.busyBefore} busy before it ran`);
  }
  assert.deepEqual(result.steps[0].detail, { command: 'estado' });
  assert.ok(Array.isArray(result.steps[1].detail.missing));
});

test('a CPU-only run says so, measures no graphics memory and hides the card from every program it runs, the ones that decide how to render included', () => {
  const log = path.join(temporaryFolder(), 'seen.log');
  const recording = path.join(temporaryFolder(), 'node');
  fs.writeFileSync(recording, `#!/bin/sh\nprintf '%s %s\\n' "$2" "\${CUDA_VISIBLE_DEVICES:-visible}" >> ${log}\nexec ${process.execPath} "$@"\n`, { mode: 0o755 });

  const cpuOnly = runBench(['--only', 'cli-estado', '--cpu-only', '--node', recording], { ESTUDIO_DADOS: emptyDataFolder() });
  const hiddenCalls = fs.readFileSync(log, 'utf8');
  fs.rmSync(log);
  runBench(['--only', 'cli-estado', '--node', recording], { ESTUDIO_DADOS: emptyDataFolder(), CUDA_VISIBLE_DEVICES: '' });

  assert.equal(cpuOnly.result.mode, 'cpu-only');
  assert.equal(cpuOnly.result.steps[0].measures.peakVramMb, null);
  assert.match(hiddenCalls, /^criar -1$/m);
  assert.match(hiddenCalls, /^estado -1$/m);
  assert.doesNotMatch(fs.readFileSync(log, 'utf8'), /-1/);
});

test('a CPU-only run renders the Narrado parts without the card: the render does not wait on an encoder that cannot open', needsRender, () => {
  const { code, result } = runBench(['--only', 'narrado-partes', '--cpu-only', '--speech', 'tone', '--narrado-seconds', '4', '--timeout-seconds', '90'], { ESTUDIO_BENCH_CACHE: temporaryFolder() });

  assert.equal(result.steps[0].status, 'measured', JSON.stringify(result.steps[0]));
  assert.equal(code, 0);
  assert.deepEqual(result.steps[0].detail, { parts: 1 });
  assert.equal(result.steps[0].measures.peakVramMb, null);
});

test('a step that fails is reported as failed with its reason and no measures, and makes the run exit non-zero', () => {
  const { code, result } = runBench(['--only', 'cli-estado', '--node', '/bin/false'], { ESTUDIO_DADOS: emptyDataFolder() });

  assert.equal(code, 1);
  assert.equal(result.steps[0].status, 'failed');
  assert.match(result.steps[0].reason, /exit 1/);
  assert.equal('measures' in result.steps[0], false);
});

test('a step that never ends is stopped at its time limit and reported as failed, not waited for', () => {
  const hanging = path.join(temporaryFolder(), 'node');
  fs.writeFileSync(hanging, `#!/bin/sh\ncase "$2" in estado) exec sleep 600;; *) exec ${process.execPath} "$@";; esac\n`, { mode: 0o755 });

  const { code, result } = runBench(['--only', 'cli-estado', '--node', hanging, '--timeout-seconds', '2'], { ESTUDIO_DADOS: emptyDataFolder() });

  assert.equal(code, 1);
  assert.equal(result.steps[0].status, 'failed');
  assert.match(result.steps[0].reason, /timed out after 2 s/);
  assert.equal('measures' in result.steps[0], false);
});

test('a repeated step keeps the median of its runs, the runs themselves and how far apart they were', () => {
  const { result } = runBench(['--only', 'cli-estado', '--repeat', '3'], { ESTUDIO_DADOS: emptyDataFolder() });

  const [step] = result.steps;
  assert.equal(step.repeats, 3);
  assert.equal(step.runs.length, 3);
  assert.deepEqual(Object.keys(step.runs[0]), MEASURES);
  const walls = step.runs.map((run) => run.wallMs).sort((a, b) => a - b);
  assert.equal(step.measures.wallMs, walls[1]);
  assert.ok(step.wallSpread >= 0);
});

test('with a tone for speech, the Narrado fixture is still built and measured, and the steps that need words are skipped', needsRenderAndPython, () => {
  const cache = temporaryFolder();

  const { code, result } = runBench(['--only', 'mixar-audio,transcricao-processador,prova-narrado,narracao-voz-gratis,narracao-do-roteiro,ingestao-gravado', '--speech', 'tone', '--narrado-seconds', '4'], { ESTUDIO_BENCH_CACHE: cache });

  assert.equal(code, 0);
  assert.equal(result.fixtures.speech, 'tone');
  const byId = Object.fromEntries(result.steps.map((step) => [step.id, step]));
  assert.equal(byId['mixar-audio'].status, 'measured', JSON.stringify(byId['mixar-audio']));
  assert.deepEqual(byId['mixar-audio'].detail, { mixed: true });
  for (const id of ['transcricao-processador', 'prova-narrado', 'narracao-voz-gratis', 'narracao-do-roteiro', 'ingestao-gravado']) {
    assert.equal(byId[id].status, 'skipped', id);
    assert.match(byId[id].reason, /--speech tone/);
  }
  assert.deepEqual(fs.readdirSync(cache), []);
});

test('a flag without its value is refused for run and for gate alike', () => {
  for (const command of ['run', 'gate']) {
    const r = spawnSync(process.execPath, [bench, command, '--out'], { cwd: repoRoot, encoding: 'utf8' });

    assert.equal(r.status, 2, command);
    assert.match(r.stderr, /--out takes a value/, command);
  }
});

test('an unknown step is refused and the known ones are named', () => {
  const { code, stderr } = runBench(['--only', 'not-a-step'], { ESTUDIO_DADOS: emptyDataFolder() });

  assert.equal(code, 2);
  assert.match(stderr, /unknown step not-a-step; the steps are cli-estado, verificacao-do-computador, transcricao-placa/);
});

const machineOf = (overrides = {}) => ({
  os: 'linux',
  arch: 'x64',
  kernel: '6.1',
  wsl: false,
  node: 'v24.0.0',
  cpu: { model: 'Test CPU', logical: 16, physical: 8 },
  ramMb: 16000,
  gpu: { name: 'Test GPU', vramMb: 8192, driver: '1' },
  ...overrides,
});

const stepOf = (id, wallMs, extra = {}) => ({
  id,
  status: 'measured',
  repeats: 1,
  iterations: 1,
  measures: {
    wallMs, cpuMs: wallMs * 2, peakRamMb: 1000, peakVramMb: 300,
  },
  detail: {},
  ...extra,
});

const runOf = (steps, { machine = machineOf(), mode = 'gpu' } = {}) => ({
  schemaVersion: 1,
  startedAt: '2026-12-15T00:00:00.000Z',
  commit: { sha: 'a'.repeat(40), dirty: false },
  mode,
  machine,
  measurement: {},
  fixtures: {
    speech: 'voice', masterSeconds: 60, narradoSeconds: null, masterSha256: 'm'.repeat(64), narradoSpeechSha256: 'n'.repeat(64),
  },
  steps,
});

function compareBench(first, second, ...flags) {
  const folder = temporaryFolder();
  const files = [first, second].map((run, index) => {
    const file = path.join(folder, `run-${index}.json`);
    fs.writeFileSync(file, JSON.stringify(run));
    return file;
  });
  const r = spawnSync(process.execPath, [bench, 'compare', ...files, ...flags], { cwd: repoRoot, encoding: 'utf8' });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

test('comparing two runs shows each step\'s change in the four measures and says which got faster or slower', () => {
  const before = runOf([stepOf('render-da-versao', 60000), stepOf('qc-gravado', 5000), stepOf('mixar-audio', 1000)]);
  const after = runOf([stepOf('render-da-versao', 36000), stepOf('qc-gravado', 5100), stepOf('mixar-audio', 2000)]);

  const { code, stdout } = compareBench(before, after);

  assert.equal(code, 0, stdout);
  assert.match(stdout, /^render-da-versao {2}\|.*wall ms 60000 -> 36000 \(-40%\).*cpu ms 120000 -> 72000 \(-40%\).*ram MB 1000 -> 1000 \(0%\).*vram MB 300 -> 300 \(0%\) {2}\| {2}faster$/m);
  assert.match(stdout, /^qc-gravado .*wall ms 5000 -> 5100 \(\+2%\).* {2}same$/m);
  assert.match(stdout, /^mixar-audio .*wall ms 1000 -> 2000 \(\+100%\).* {2}slower$/m);
});

test('a step run several times is held to the spread of its runs before a change counts', () => {
  const noisy = stepOf('render-da-versao', 60000, { repeats: 3, wallSpread: 0.3 });
  const before = runOf([noisy]);
  const after = runOf([stepOf('render-da-versao', 48000)]);

  const { stdout } = compareBench(before, after);

  assert.match(stdout, /^render-da-versao .*wall ms 60000 -> 48000 \(-20%\).* {2}same$/m);
});

test('wall and CPU time of a step run in a loop are compared per iteration', () => {
  const before = runOf([stepOf('cli-estado', 1000, { iterations: 10 })]);
  const after = runOf([stepOf('cli-estado', 600, { iterations: 5 })]);

  const { stdout } = compareBench(before, after);

  assert.match(stdout, /wall ms 100 -> 120 \(\+20%\)/);
  assert.match(stdout, / {2}slower$/m);
});

test('a step measured while the machine was busy says so, with how busy it was before each run', () => {
  const before = runOf([stepOf('render-da-versao', 60000, { busyBefore: 0.62 }), stepOf('qc-gravado', 5000, { busyBefore: 0.02 })]);
  const after = runOf([stepOf('render-da-versao', 86000, { busyBefore: 0.02 }), stepOf('qc-gravado', 5000, { busyBefore: 0.03 })]);

  const { stdout } = compareBench(before, after);

  assert.match(stdout, /^render-da-versao .* {2}slower {2}\| {2}machine busy before the step: 62% and 2%$/m);
  assert.doesNotMatch(stdout, /^qc-gravado .*busy/m);
});

test('a step that was skipped or failed in one run is named and not compared', () => {
  const before = runOf([stepOf('transcricao-placa', 6000), stepOf('qc-gravado', 5000)]);
  const after = runOf([{ id: 'transcricao-placa', status: 'skipped', reason: 'this is a CPU-only run' }, stepOf('qc-gravado', 5000), stepOf('mixar-audio', 900)]);

  const { stdout } = compareBench(before, after);

  assert.match(stdout, /^transcricao-placa {2}\| {2}not compared: skipped \(this is a CPU-only run\)$/m);
  assert.match(stdout, /^mixar-audio {2}\| {2}only in the second run$/m);
});

test('two runs from different machines or fixtures are refused, and --force compares them anyway', () => {
  const before = runOf([stepOf('qc-gravado', 5000)]);
  const after = runOf([stepOf('qc-gravado', 4000)], { machine: machineOf({ cpu: { model: 'Test CPU', logical: 8, physical: 4 } }), mode: 'cpu-only' });

  const refused = compareBench(before, after);
  const forced = compareBench(before, after, '--force');

  assert.equal(refused.code, 2);
  assert.match(refused.stdout, /not comparable/);
  assert.match(refused.stdout, /mode: "gpu" against "cpu-only"/);
  assert.match(refused.stdout, /logicalProcessors: 16 against 8/);
  assert.equal(forced.code, 0);
  assert.match(forced.stdout, /compared with --force although the runs differ/);
  assert.match(forced.stdout, /^qc-gravado .*wall ms 5000 -> 4000 \(-20%\)/m);
});

test('comparison is also available as JSON', () => {
  const { stdout } = compareBench(runOf([stepOf('qc-gravado', 5000)]), runOf([stepOf('qc-gravado', 2000)]), '--json');

  const { rows } = JSON.parse(stdout);
  assert.equal(rows[0].verdict, 'faster');
  assert.deepEqual(rows[0].measures.wallMs, { before: 5000, after: 2000, changePercent: -60 });
});

const standInTests = (files) => {
  const folder = temporaryFolder();
  return Object.entries(files).map(([name, body]) => {
    const file = path.join(folder, name);
    fs.writeFileSync(file, `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n${body}\n`);
    return file;
  });
};

function gateBench(...args) {
  const out = path.join(temporaryFolder(), 'gate.json');
  const r = spawnSync(process.execPath, [bench, 'gate', '--out', out, ...args], { cwd: repoRoot, encoding: 'utf8' });
  return { code: r.status, stdout: r.stdout, result: fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null };
}

test('the gate baseline keeps the seconds and the counts the per-file runner prints for each file', () => {
  const [fast, skipping] = standInTests({
    'fast.test.mjs': "test('passes', () => {});",
    'skipping.test.mjs': "test('passes', () => {});\ntest('skips', { skip: 'not here' }, () => {});\ntest('slow', async () => { await new Promise((resolve) => setTimeout(resolve, 1200)); });",
  });

  const { code, result } = gateBench(fast, skipping);

  assert.equal(code, 0);
  assert.equal(result.schemaVersion, 1);
  assert.equal(result.green, true);
  assert.match(result.commit.sha, /^[0-9a-f]{40}$/);
  assert.ok(result.machine.cpu.logical >= 1);
  assert.deepEqual(result.files.map(({ file, status, tests, pass, fail, skipped }) => ({ file, status, tests, pass, fail, skipped })), [
    { file: fast, status: 'ok', tests: 1, pass: 1, fail: 0, skipped: 0 },
    { file: skipping, status: 'ok', tests: 3, pass: 2, fail: 0, skipped: 1 },
  ]);
  assert.ok(result.files[1].seconds >= 1.2, `${result.files[1].seconds} s`);
  assert.deepEqual({ files: result.total.files, tests: result.total.tests, pass: result.total.pass, skipped: result.total.skipped }, { files: 2, tests: 4, pass: 3, skipped: 1 });
});

test('a gate with a failing file is recorded as not green and the command exits non-zero', () => {
  const [good, bad] = standInTests({
    'good.test.mjs': "test('passes', () => {});",
    'bad.test.mjs': "test('fails', () => { assert.equal(1, 2); });",
  });

  const { code, result } = gateBench(good, bad);

  assert.equal(code, 1);
  assert.equal(result.green, false);
  assert.deepEqual(Object.fromEntries(result.files.map(({ file, status }) => [file, status])), { [good]: 'ok', [bad]: 'fail' });
});

test('the baseline can be read from the output of a run that was kept', () => {
  const kept = path.join(temporaryFolder(), 'gate.log');
  fs.writeFileSync(kept, [
    'ok   tests/a.test.mjs  tests 12 pass 12 fail 0 skipped 0  (31.4 s)',
    'FAIL tests/b.test.mjs  no test summary (exit 1)  (2.0 s)',
    'total: 2 files, tests 12 pass 12 fail 0 skipped 0  (33.4 s)',
    'failed: tests/b.test.mjs',
  ].join('\n'));

  const { result } = gateBench('--from', kept);

  assert.deepEqual(result.files, [
    { file: 'tests/a.test.mjs', status: 'ok', seconds: 31.4, tests: 12, pass: 12, fail: 0, skipped: 0 },
    { file: 'tests/b.test.mjs', status: 'fail', seconds: 2, tests: null, pass: null, fail: null, skipped: null },
  ]);
  assert.equal(result.total.seconds, 33.4);
  assert.equal(result.green, false);
});

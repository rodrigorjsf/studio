import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { planFor } from '../scripts/ci-plan.mjs';
import { realToolTestsIn } from '../scripts/lib/real-tool-tests.mjs';
import { quickTestFilesIn, slowTestFilesIn, testFilesIn } from '../scripts/lib/test-files.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const plan = (...changed) => planFor(repoRoot, changed);
const workflow = (name) => fs.readFileSync(path.join(repoRoot, '.github', 'workflows', name), 'utf8');
const HAS_A_GATE = /^(?:import \{[^}]*|const )\bneeds(?:Ffmpeg|Render)\b/m;
const NO_JOB = {
  render: [], 'ffmpeg-1': [], 'ffmpeg-2': [], 'ffmpeg-3': [],
};
const NOTHING_MORE = { gate: 'quick', tests: [], ...NO_JOB };

test('every test file that skips with no ffmpeg is in exactly one of the two groups of the render workflow', () => {
  const { render, ffmpeg } = realToolTestsIn(repoRoot);
  const grouped = [...render, ...ffmpeg];
  const gated = testFilesIn(repoRoot).filter((file) => HAS_A_GATE.test(fs.readFileSync(path.join(repoRoot, file), 'utf8')));

  assert.equal(new Set(grouped).size, grouped.length);
  assert.deepEqual(gated.filter((file) => !grouped.includes(file)), []);
});

test('a change to what the studio runs on, or to what every test builds on, asks for everything', () => {
  const { render, ffmpeg } = realToolTestsIn(repoRoot);

  for (const file of [
    'plugin/estudio/scripts/lib/qc.mjs', 'plugin/estudio/template/src/_shared/kit.ts', 'plugin/estudio/hosts.json',
    'tests/support/tools.mjs', 'tests/fixtures/x.json', 'tests/painel-eventos/x.json', 'package.json', 'package-lock.json', 'tsconfig.json',
  ]) {
    const { gate, tests, render: drawn, ...jobs } = plan('README.md', file);
    assert.deepEqual([gate, tests, drawn], ['full', [], render], file);
    assert.deepEqual(Object.values(jobs).flat().sort(), ffmpeg, file);
    assert.ok(Object.values(jobs).every((files) => files.length > 0), file);
  }
});

test('a document of the repo, a workflow or a hook asks for the quick gate alone', () => {
  assert.deepEqual(plan('docs/cloud-container.md', 'wiki/concepts/plugin-architecture.md', '.github/workflows/check.yml', '.githooks/pre-push'), NOTHING_MORE);
});

test('a document the plugin ships asks for every slow test that reads documents, the ones that need the real programs too', () => {
  const { gate, tests, ...jobs } = plan('plugin/estudio/agents/critico-do-espectador.md');

  assert.equal(gate, 'quick');
  assert.ok(Object.values(jobs).flat().includes('tests/mcp-judge-render.test.mjs'));
  assert.ok(tests.includes('tests/plugin-structure.test.mjs'));
  assert.ok(tests.length < slowTestFilesIn(repoRoot).length);
});

test('a script of the repo asks for its own slow test, and a changed test file for itself, with the real programs when it uses them', () => {
  for (const [script, test] of [
    ['scripts/bench.mjs', 'tests/bench.test.mjs'], ['scripts/bench/x.mjs', 'tests/bench.test.mjs'], ['scripts/espelhar-rosto.sh', 'tests/espelhar-rosto.test.mjs'],
    ['scripts/check-plugin.mjs', 'tests/plugin-structure.test.mjs'], ['CLAUDE.md', 'tests/plugin-structure.test.mjs'],
  ]) {
    const { tests, gate } = plan(script);
    assert.equal(gate, 'quick');
    assert.ok([...tests, ...quickTestFilesIn(repoRoot)].includes(test), `${script}: ${tests}`);
  }
  assert.deepEqual(plan('tests/curto-render.test.mjs'), { ...NOTHING_MORE, tests: ['tests/curto-render.test.mjs'], render: ['tests/curto-render.test.mjs'] });
  assert.deepEqual(plan('tests/gone.test.mjs', 'scripts/gone.mjs'), NOTHING_MORE);
});

test('the command prints one line for each output the workflows read, and needs a base', () => {
  const command = (...args) => spawnSync(process.execPath, [path.join(repoRoot, 'scripts', 'ci-plan.mjs'), ...args], { encoding: 'utf8' });
  const lines = command('HEAD').stdout.trim().split('\n');

  const jobs = /reaches: \[([^\]]+)\]/.exec(workflow('render.yml'))[1].split(', ');
  assert.deepEqual(lines.map((line) => line.split('=')[0]), ['gate', 'tests', ...jobs]);
  for (const output of ['gate', 'tests']) assert.ok(workflow('check.yml').includes(`steps.plan.outputs.${output}`), output);
  assert.equal(command().status, 2);
});

test('a plan that fails stops the job: both workflows run it with pipefail, and only the word quick leaves the whole gate out', () => {
  for (const name of ['check.yml', 'render.yml']) assert.match(workflow(name), /- id: plan\n +shell: bash\n +run: node scripts\/ci-plan\.mjs /, name);
  assert.match(workflow('check.yml'), /- if: steps\.plan\.outputs\.gate != 'quick'\n +run: node scripts\/check\.mjs\n/);
});

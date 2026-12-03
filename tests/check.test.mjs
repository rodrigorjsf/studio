import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The done-gate's test step: it runs through the shared test environment, so the real-tool tests run
// when that folder is prepared, and it runs them one file at a time then, because parallel real
// renders exhaust the memory of a small machine. `--print-steps` prints the plan without running it.
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const check = path.join(repoRoot, 'scripts', 'check.mjs');

const roots = [];
after(() => roots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

function plan({ prepared }) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-check-'));
  roots.push(folder);
  if (prepared) fs.writeFileSync(path.join(folder, '.preparado'), 'test\n');
  const r = spawnSync(process.execPath, [check, '--print-steps'], {
    cwd: repoRoot, encoding: 'utf8', env: { ...process.env, ESTUDIO_TEST_DADOS: folder },
  });
  assert.equal(r.status, 0, r.stderr);
  return { steps: JSON.parse(r.stdout), stderr: r.stderr };
}

const testArgs = (steps) => steps.find(([name]) => name === 'tests')[1].slice(1).map((a) => path.basename(a));

test('with a prepared test environment, the tests run through it one file at a time', () => {
  const { steps, stderr } = plan({ prepared: true });
  const args = testArgs(steps);
  assert.deepEqual(args.slice(0, 3), ['test-env.mjs', 'run', '--']);
  assert.ok(args.includes('--test-concurrency=1'), args.join(' '));
  assert.equal(stderr, '');
});

test('without it, the tests still run through it, in parallel, and the gate says the real-tool tests skip', () => {
  const { steps, stderr } = plan({ prepared: false });
  const args = testArgs(steps);
  assert.deepEqual(args.slice(0, 3), ['test-env.mjs', 'run', '--']);
  assert.ok(!args.some((a) => a.startsWith('--test-concurrency')), args.join(' '));
  assert.match(stderr, /not prepared.*real-tool tests skip/s);
  assert.match(stderr, /test-env\.mjs prepare/);
});

test('the other steps are unchanged', () => {
  const names = plan({ prepared: false }).steps.map(([name]) => name);
  assert.deepEqual(names, ['tests', 'typecheck', 'split layouts', 'plugin structure', 'wiki and raw']);
});

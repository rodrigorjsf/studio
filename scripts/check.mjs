#!/usr/bin/env node
// The one done-gate: the test suite, the typecheck, the plugin structure check and the wiki/raw
// integrity check, in that order. Runs every step even after a failure, prints one line per step
// and exits 1 when any step failed. Plain `node`, so it works where `npm` does not.
// Usage: node scripts/check.mjs [--print-steps]
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const node = process.execPath;
const tsc = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');

const testEnv = path.join(root, 'scripts', 'test-env.mjs');
const prepared = spawnSync(node, [testEnv, 'folder'], { cwd: root, encoding: 'utf8' }).status === 0;
if (!prepared) {
  process.stderr.write('check: the test environment is not prepared, so the real-tool tests skip; '
    + 'prepare it with: node scripts/test-env.mjs prepare\n');
}

const steps = [
  ['tests', prepared ? [node, path.join(root, 'scripts', 'test-each.mjs')] : [node, testEnv, 'run', '--', node, '--test', 'tests/**/*.test.mjs']],
  ['typecheck', [node, tsc, '--noEmit']],
  ['split layouts', [node, 'scripts/check-split-layouts.mjs']],
  ['plugin structure', [node, 'scripts/check-plugin.mjs', '.']],
  ['test classes', [node, 'scripts/check-test-classes.mjs', '.']],
  ['wiki and raw', [node, 'scripts/check-wiki.mjs', '.']],
];

if (process.argv.includes('--print-steps')) {
  console.log(JSON.stringify(steps));
  process.exit(0);
}

const showsItsOwnProgress = (name) => name === 'tests' && prepared;

let failed = 0;
for (const [name, [cmd, ...args]] of steps) {
  const live = showsItsOwnProgress(name);
  const r = spawnSync(cmd, args, { cwd: root, ...(live ? { stdio: 'inherit' } : { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }) });
  const ok = r.status === 0;
  if (!ok) {
    failed += 1;
    if (!live) process.stderr.write(`\n--- ${name} output ---\n${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? String(r.error) : ''}\n`);
  }
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
}
// exitCode, not exit(): exit() drops what a pipe has not taken yet, cutting a failure's output at 64 KB.
process.exitCode = failed ? 1 : 0;

#!/usr/bin/env node
// The one done-gate: the test suite, the typecheck, the plugin structure check and the wiki/raw
// integrity check, in that order. Runs every step even after a failure, prints one line per step
// and exits 1 when any step failed. Plain `node`, so it works where `npm` does not.
// Usage: node scripts/check.mjs
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const node = process.execPath;
const tsc = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');

const steps = [
  ['tests', [node, '--test', 'tests/**/*.test.mjs']],
  ['typecheck', [node, tsc, '--noEmit']],
  ['split layouts', [node, 'scripts/check-split-layouts.mjs']],
  ['plugin structure', [node, 'scripts/check-plugin.mjs', '.']],
  ['wiki and raw', [node, 'scripts/check-wiki.mjs', '.']],
];

let failed = 0;
for (const [name, [cmd, ...args]] of steps) {
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const ok = r.status === 0;
  if (!ok) {
    failed += 1;
    process.stderr.write(`\n--- ${name} output ---\n${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? String(r.error) : ''}\n`);
  }
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
}
process.exit(failed ? 1 : 0);

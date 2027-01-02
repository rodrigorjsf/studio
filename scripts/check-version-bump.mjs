#!/usr/bin/env node
// Fails when the plugin's version is not above the one of the branch a pull request goes to.
// An installed copy is updated only when the version changes, so every merge raises it.
// Usage: node scripts/check-version-bump.mjs <base ref>
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const MANIFEST = 'plugin/estudio/.claude-plugin/plugin.json';
const [, , base] = process.argv;

const numbersOf = (version) => version.split('.').map(Number);
function isAbove(version, other) {
  const [mine, theirs] = [numbersOf(version), numbersOf(other)];
  const first = mine.findIndex((number, index) => number !== theirs[index]);
  return first !== -1 && mine[first] > theirs[first];
}

const shown = spawnSync('git', ['show', `${base}:${MANIFEST}`], { encoding: 'utf8' });
if (!base || shown.status !== 0) {
  console.error(`check-version-bump: cannot read ${MANIFEST} at "${base ?? ''}"; usage: node scripts/check-version-bump.mjs <base ref>\n${shown.stderr ?? ''}`);
  process.exit(2);
}
const before = JSON.parse(shown.stdout).version;
const now = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')).version;
if (!isAbove(now, before)) {
  console.error(`check-version-bump: the version is ${now} and ${base} has ${before}; raise "version" in ${MANIFEST}, at least the patch`);
  process.exit(1);
}
console.log(`check-version-bump: ${before} → ${now}`);

#!/usr/bin/env node
// Fails when a change touches a file the plugin ships and leaves the plugin's version as it was. An
// installed copy is updated only when the version changes. A change to anything else (the repo's
// documents, scripts, tests and workflows) needs no version: nobody's studio works differently.
// Usage: node scripts/check-version-bump.mjs <base ref>
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { changedFiles } from './lib/changed-files.mjs';

const PACKAGE = 'plugin/estudio';
const MANIFEST = `${PACKAGE}/.claude-plugin/plugin.json`;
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
if (!changedFiles(process.cwd(), base).some((file) => file.startsWith(`${PACKAGE}/`))) {
  console.log(`check-version-bump: nothing under ${PACKAGE} changes, so the version stays`);
  process.exit(0);
}
const before = JSON.parse(shown.stdout).version;
const now = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')).version;
if (!isAbove(now, before)) {
  console.error(`check-version-bump: the version is ${now} and ${base} has ${before}; raise "version" in ${MANIFEST}, at least the patch`);
  process.exit(1);
}
console.log(`check-version-bump: ${before} → ${now}`);

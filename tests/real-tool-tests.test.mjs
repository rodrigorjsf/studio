import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { testFilesIn } from '../scripts/lib/test-files.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const list = (...args) => spawnSync(process.execPath, [path.join(repoRoot, 'scripts', 'real-tool-tests.mjs'), ...args], { cwd: repoRoot, encoding: 'utf8' });
const filesOf = (group) => list(group).stdout.trim().split('\n');
const HAS_A_GATE = /^(?:import \{[^}]*|const )\bneeds(?:Ffmpeg|Render)\b/m;

test('every test file that skips with no ffmpeg is in exactly one of the two groups of the render workflow', () => {
  const grouped = [...filesOf('render'), ...filesOf('ffmpeg')];
  const gated = testFilesIn(repoRoot).filter((file) => HAS_A_GATE.test(fs.readFileSync(path.join(repoRoot, file), 'utf8')));

  assert.equal(new Set(grouped).size, grouped.length);
  assert.deepEqual(gated.filter((file) => !grouped.includes(file)), []);
});

test('the render workflow asks for both groups, by the names the script knows', () => {
  const workflow = fs.readFileSync(path.join(repoRoot, '.github', 'workflows', 'render.yml'), 'utf8');
  const [, groups] = /reaches: \[([^\]]+)\]/.exec(workflow);

  assert.deepEqual(groups.split(', '), ['render', 'ffmpeg']);
  for (const group of groups.split(', ')) assert.equal(list(group).status, 0, group);
});

test('a group it does not know is refused, and the workflow stops there instead of running the whole suite', () => {
  assert.equal(list('sound').status, 2);
  assert.equal(list().status, 2);
  const workflow = fs.readFileSync(path.join(repoRoot, '.github', 'workflows', 'render.yml'), 'utf8');
  assert.match(workflow, /^ +files=\$\(node scripts\/real-tool-tests\.mjs /m);
});

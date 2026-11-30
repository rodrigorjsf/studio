// Knowledge-base integrity: drives scripts/check-wiki.mjs as a CLI and asserts only on its exit
// code and JSON verdict. A fixture repo holds one defect per test; the real repo must pass.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checker = path.join(repoRoot, 'scripts', 'check-wiki.mjs');

function check(root) {
  const r = spawnSync(process.execPath, [checker, root], { encoding: 'utf8' });
  return { code: r.status, verdict: JSON.parse(r.stdout) };
}

const roots = [];
after(() => roots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

// A minimal valid knowledge base: one research topic with its README, one indexed wiki page.
function fixture(files = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'check-wiki-'));
  roots.push(root);
  const base = {
    'raw/research/topic/README.md': '| [notes/a.md](notes/a.md) | note |\n| [frames/](frames/) | frames |\n',
    'raw/research/topic/notes/a.md': '# A\n',
    'raw/research/topic/frames/001.jpg': 'x',
    'wiki/index.md': '- [Page](concepts/page.md) — a page\n- [Overview](overview.md) — overview\n',
    'wiki/log.md': '## [2026-11-30] ingest | x\n',
    'wiki/SCHEMA.md': 'Pages live at [category](<category>/<slug>.md).\n',
    'wiki/overview.md': 'See [page](concepts/page.md).\n',
    'wiki/concepts/page.md': 'From [a](../../raw/research/topic/notes/a.md) and [web](https://example.com).\n',
  };
  for (const [rel, content] of Object.entries({ ...base, ...files })) {
    if (content === null) continue;
    const file = path.join(root, ...rel.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return root;
}

test('the repo wiki and raw research pass the integrity check', () => {
  const { code, verdict } = check(repoRoot);
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

test('a valid fixture passes: folder links cover their files, URLs and placeholders are skipped', () => {
  const { code, verdict } = check(fixture());
  assert.deepEqual(verdict.errors, []);
  assert.equal(code, 0);
});

test('a raw research file missing from its README fails', () => {
  const { code, verdict } = check(fixture({ 'raw/research/topic/notes/b.md': '# B\n' }));
  assert.equal(code, 1);
  assert.deepEqual(verdict.errors, ['raw/research/topic/README.md: does not list raw/research/topic/notes/b.md']);
});

test('a research topic without a README fails', () => {
  const { code, verdict } = check(fixture({ 'raw/research/other/notes/c.md': '# C\n' }));
  assert.equal(code, 1);
  assert.deepEqual(verdict.errors, ['raw/research/other: missing README.md listing its files']);
});

test('a wiki page missing from the index fails', () => {
  const { code, verdict } = check(fixture({ 'wiki/sources/new.md': '# New\n' }));
  assert.equal(code, 1);
  assert.deepEqual(verdict.errors, ['wiki/index.md: does not list wiki/sources/new.md']);
});

test('a broken relative link in the wiki fails', () => {
  const { code, verdict } = check(fixture({ 'wiki/concepts/page.md': 'See [gone](missing.md#part).\n' }));
  assert.equal(code, 1);
  assert.deepEqual(verdict.errors, ['wiki/concepts/page.md: broken link to wiki/concepts/missing.md']);
});

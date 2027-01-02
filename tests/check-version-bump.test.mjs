import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runGit, withoutGitVariables } from './support/git.mjs';

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'check-version-bump.mjs');
const env = withoutGitVariables(process.env);
const roots = [];
after(() => roots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

function checked(before, now, base = 'main') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-version-'));
  roots.push(root);
  const manifest = path.join(root, 'plugin', 'estudio', '.claude-plugin', 'plugin.json');
  const write = (version) => fs.writeFileSync(manifest, JSON.stringify({ version }));
  fs.mkdirSync(path.dirname(manifest), { recursive: true });
  write(before);
  runGit(root, env, 'init', '-q', '-b', 'main');
  runGit(root, env, 'add', '-A');
  runGit(root, env, 'commit', '-qm', 'base');
  write(now);
  const r = spawnSync(process.execPath, [script, ...(base ? [base] : [])], { cwd: root, env, encoding: 'utf8' });
  return { code: r.status, text: r.stdout + r.stderr };
}

test('a version above the base passes, compared number by number', () => {
  for (const [before, now] of [['0.16.0', '0.16.1'], ['0.9.9', '0.10.0'], ['0.16.4', '1.0.0']]) assert.equal(checked(before, now).code, 0, `${before} to ${now}`);
});

test('the same version or an older one fails, and the message names the file to change', () => {
  for (const now of ['0.16.1', '0.16.0', '0.9.9']) {
    const { code, text } = checked('0.16.1', now);
    assert.equal(code, 1, now);
    assert.match(text, /raise "version" in plugin\/estudio\/\.claude-plugin\/plugin\.json/);
  }
});

test('a base it cannot read is an error of its own, never a pass', () => {
  assert.equal(checked('0.16.0', '0.16.1', 'gone').code, 2);
  assert.equal(checked('0.16.0', '0.16.1', '').code, 2);
});

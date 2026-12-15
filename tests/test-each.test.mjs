import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runner = path.join(repoRoot, 'scripts', 'test-each.mjs');

const tempRoots = [];
after(() => tempRoots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

function testFiles(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-test-each-'));
  tempRoots.push(root);
  return Object.entries(files).map(([name, body]) => {
    const file = path.join(root, name);
    fs.writeFileSync(file, `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n${body}\n`);
    return file;
  });
}

function runEach(files) {
  const r = spawnSync(process.execPath, [runner, ...files], { cwd: repoRoot, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

const PROCESS_ID = 'test(\'records its process\', async () => { const fs = await import(\'node:fs\'); fs.appendFileSync(new URL(\'pids\', import.meta.url), `${process.pid}\\n`); });';

test('each file runs in a process of its own, and the totals add up the files', () => {
  const files = testFiles({
    'a.test.mjs': `${PROCESS_ID}\ntest('passes', () => {});\ntest('skips', { skip: 'not here' }, () => {});`,
    'b.test.mjs': `${PROCESS_ID}\ntest('passes too', () => {});`,
  });

  const { code, out } = runEach(files);

  assert.equal(code, 0, out);
  const pids = new Set(fs.readFileSync(path.join(path.dirname(files[0]), 'pids'), 'utf8').trim().split('\n'));
  assert.equal(pids.size, 2, out);
  assert.match(out, /^ok\s+\S*a\.test\.mjs\s+tests 3 pass 2 fail 0 skipped 1\b/m);
  assert.match(out, /^ok\s+\S*b\.test\.mjs\s+tests 2 pass 2 fail 0 skipped 0\b/m);
  assert.match(out, /^total: 2 files, tests 5 pass 4 fail 0 skipped 1\b/m);
});

test('a skipped test says why: one line per reason after its file, with how many tests skipped for it', () => {
  const files = testFiles({
    'skipper.test.mjs': [
      "test('needs ffmpeg', { skip: 'no provisioned ffmpeg' }, () => {});",
      "test('needs ffmpeg too', { skip: 'no provisioned ffmpeg' }, () => {});",
      "test('needs python', { skip: 'no python: set ESTUDIO_DADOS' }, () => {});",
      "test('skips unexplained', { skip: true }, () => {});",
      "test('parent', async (t) => { await t.test('inside', { skip: 'no provisioned ffmpeg' }, () => {}); });",
      "test('passes', () => {});",
    ].join('\n'),
    'whole.test.mjs': 'test(\'passes\', () => {});',
  });

  const { code, out } = runEach(files);

  assert.equal(code, 0, out);
  const lines = out.split('\n');
  const skipperAt = lines.findIndex((line) => /^ok\s+\S*skipper\.test\.mjs\s+tests 7 pass 2 fail 0 skipped 5\b/.test(line));
  assert.notEqual(skipperAt, -1, out);
  assert.deepEqual(lines.slice(skipperAt + 1, skipperAt + 4).map((line) => line.trim()), [
    'skipped 3: no provisioned ffmpeg',
    'skipped 1: no python: set ESTUDIO_DADOS',
    'skipped 1: no reason given',
  ]);
  assert.match(lines[skipperAt + 4], /^ok\s+\S*whole\.test\.mjs\s+tests 1 pass 1 fail 0 skipped 0\b/, 'a file that skips nothing prints no skip line');
});

test('a failing file shows its output, is named, and makes the run exit non-zero while the other files still run', () => {
  const files = testFiles({
    'bad.test.mjs': 'test(\'fails\', () => { assert.equal(1, 2, \'the failing assertion\'); });',
    'good.test.mjs': 'test(\'passes\', () => {});',
  });

  const { code, out } = runEach(files);

  assert.equal(code, 1, out);
  assert.match(out, /the failing assertion/);
  assert.match(out, /^FAIL\s+\S*bad\.test\.mjs\s+tests 1 pass 0 fail 1 skipped 0\b/m);
  assert.match(out, /^ok\s+\S*good\.test\.mjs\s+tests 1 pass 1 fail 0 skipped 0\b/m);
  assert.match(out, /^total: 2 files, tests 2 pass 1 fail 1 skipped 0\b/m);
  assert.match(out, /^failed: \S*bad\.test\.mjs$/m);
});

test('a file whose test process is killed before it reports fails the run and says no summary came', () => {
  const files = testFiles({
    'killed.test.mjs': 'test(\'is killed\', () => { process.kill(process.ppid, \'SIGKILL\'); process.exit(1); });',
    'after.test.mjs': 'test(\'passes\', () => {});',
  });

  const { code, out } = runEach(files);

  assert.equal(code, 1, out);
  assert.match(out, /^FAIL\s+\S*killed\.test\.mjs\s+no test summary \(exit \d+\)/m);
  assert.match(out, /^ok\s+\S*after\.test\.mjs\s+tests 1 pass 1\b/m);
  assert.match(out, /^failed: \S*killed\.test\.mjs$/m);
});

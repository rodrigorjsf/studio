import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workflow = fs.readFileSync(path.join(repoRoot, '.github', 'workflows', 'macos.yml'), 'utf8').replaceAll('\r\n', '\n');

const triggers = (workflow.match(/^on:\n((?: {2}.*\n|\n)+)/m)?.[1] ?? '')
  .split('\n')
  .flatMap((line) => /^ {2}(\w+):/.exec(line)?.slice(1) ?? []);
const commands = [...workflow.matchAll(/^ +(?:- )?run: (.+)$/gm)].map(([, command]) => command);
const positionOf = (pattern) => commands.findIndex((command) => pattern.test(command));

test('runs on demand and on a weekly schedule, never per pull request or push', () => {
  assert.deepEqual(triggers, ['workflow_dispatch', 'schedule']);

  const [minute, hour, dayOfMonth, month, dayOfWeek] = /cron: '([^']+)'/.exec(workflow)[1].split(' ');
  assert.match(minute, /^\d+$/);
  assert.match(hour, /^\d+$/);
  assert.equal(dayOfMonth, '*');
  assert.equal(month, '*');
  assert.match(dayOfWeek, /^[0-6]$/);
});

test('runs on the Apple Silicon runner macos-15', () => {
  assert.match(workflow, /^ {4}runs-on: macos-15$/m);
});

test('prepares the test environment, then benchmarks in floor mode and runs the real-tool tests on it', () => {
  const prepare = positionOf(/^node scripts\/test-env\.mjs prepare$/);
  const benchmark = positionOf(/^node scripts\/test-env\.mjs run -- node scripts\/bench\.mjs run .*--cpu-only/);
  const tests = positionOf(/^node scripts\/test-each\.mjs$/);

  assert.ok(prepare >= 0, 'no step prepares the test environment');
  assert.ok(benchmark > prepare, 'the benchmark runs on the prepared environment, in floor mode');
  assert.ok(tests > prepare, 'the real-tool tests run on the prepared environment, so they do not skip');
});

test('uploads, as an artifact, the JSON the benchmark writes', () => {
  const written = /bench\.mjs run .*--out (\S+)/.exec(commands.join('\n'))?.[1];

  assert.ok(written, 'the benchmark step names its output file');
  assert.match(workflow, /uses: actions\/upload-artifact@v\d+/);
  assert.equal(/^ +path: (.+)$/m.exec(workflow)?.[1], written);
});

test('every script a step runs exists in the repository', () => {
  const scripts = commands.flatMap((command) => command.match(/scripts\/[\w./-]+\.mjs/g) ?? []);

  assert.ok(scripts.length >= 3, `found only ${scripts.join(', ')}`);
  for (const script of scripts) assert.ok(fs.existsSync(path.join(repoRoot, script)), `${script} does not exist`);
});

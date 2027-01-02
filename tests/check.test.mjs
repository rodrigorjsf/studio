import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { slowTestFilesIn, testFilesIn } from '../scripts/lib/test-files.mjs';
import { spawnAndCollect } from './support/spawn-and-collect.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const check = path.join(repoRoot, 'scripts', 'check.mjs');

const roots = [];
after(() => roots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

function plan({ prepared, flags = [] }) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-check-'));
  roots.push(folder);
  if (prepared) fs.writeFileSync(path.join(folder, '.preparado'), 'test\n');
  const r = spawnSync(process.execPath, [check, ...flags, '--print-steps'], {
    cwd: repoRoot, encoding: 'utf8', env: { ...process.env, ESTUDIO_TEST_DADOS: folder },
  });
  assert.equal(r.status, 0, r.stderr);
  return { steps: JSON.parse(r.stdout), stderr: r.stderr };
}

const testArgs = (steps) => steps.find(([name]) => name === 'tests')[1].slice(1).map((a) => path.basename(a));

test('with a prepared test environment, the tests run one file per process through the per-file runner', () => {
  const { steps, stderr } = plan({ prepared: true });
  assert.deepEqual(testArgs(steps), ['test-each.mjs']);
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

test('the other steps follow the tests, the test classes check among them', () => {
  const names = plan({ prepared: false }).steps.map(([name]) => name);
  assert.deepEqual(names, ['tests', 'typecheck', 'split layouts', 'plugin structure', 'test classes', 'wiki and raw']);
});

const filesOf = (steps) => steps[0][1].filter((argument) => argument.endsWith('.test.mjs'));

test('the quick gate runs every step, with all the test files but the slow ones, whatever is prepared', () => {
  const slow = slowTestFilesIn(repoRoot);
  for (const prepared of [true, false]) {
    const { steps, stderr } = plan({ prepared, flags: ['--quick'] });

    assert.deepEqual(steps.map(([name]) => name), ['quick tests', 'typecheck', 'split layouts', 'plugin structure', 'test classes', 'wiki and raw']);
    assert.deepEqual(filesOf(steps), testFilesIn(repoRoot).filter((file) => !slow.includes(file)));
    assert.equal(stderr, '', 'the quick gate never promised the real-tool tests');
  }
});

test('every file of the slow list exists, once and in order, so a renamed test is never lost from the quick gate', () => {
  const slow = slowTestFilesIn(repoRoot);

  assert.deepEqual(slow.filter((file) => !testFilesIn(repoRoot).includes(file)), []);
  assert.deepEqual(slow, [...new Set(slow)].sort());
});

test('an option the gate does not know is refused, so a mistyped --quick never starts the whole suite', () => {
  const r = spawnSync(process.execPath, [check, '--quik'], { cwd: repoRoot, encoding: 'utf8' });

  assert.equal(r.status, 2);
  assert.match(r.stderr, /unknown option --quik.*--quick/s);
});

const IDLE_STEP = '';

function standInGate(testEachSource) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-check-gate-'));
  roots.push(root);
  const write = (relative, source) => {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), source);
  };
  fs.mkdirSync(path.join(root, 'scripts'));
  fs.copyFileSync(check, path.join(root, 'scripts', 'check.mjs'));
  write('scripts/lib/test-files.mjs', fs.readFileSync(path.join(repoRoot, 'scripts', 'lib', 'test-files.mjs'), 'utf8'));
  write('scripts/test-env.mjs', "process.exit(process.argv[2] === 'folder' ? 0 : 1);\n");
  write('scripts/test-each.mjs', testEachSource);
  for (const step of ['check-split-layouts', 'check-plugin', 'check-test-classes', 'check-wiki']) write(`scripts/${step}.mjs`, IDLE_STEP);
  write('node_modules/typescript/bin/tsc', IDLE_STEP);
  return root;
}

const runGate = (root, onOutput) => spawnAndCollect(process.execPath, [path.join(root, 'scripts', 'check.mjs')], {
  cwd: root,
  env: { ...process.env, ESTUDIO_TEST_DADOS: path.join(root, 'dados') },
  onOutput,
});

test('the gate shows each file\'s line as the per-file runner prints it, not when the whole run ends', async () => {
  const root = standInGate([
    "import fs from 'node:fs';",
    `const released = ${JSON.stringify('released')};`,
    "console.log('ok   tests/first.test.mjs');",
    'const giveUpAt = Date.now() + 15000;',
    'while (!fs.existsSync(released) && Date.now() < giveUpAt) await new Promise((resolve) => setTimeout(resolve, 20));',
    "console.log('ok   tests/second.test.mjs');",
    'process.exit(fs.existsSync(released) ? 0 : 1);',
    '',
  ].join('\n'));

  const { code, out, err } = await runGate(root, (printed) => {
    if (printed.includes('tests/first.test.mjs')) fs.writeFileSync(path.join(root, 'released'), '');
  });

  assert.equal(code, 0, out + err);
  assert.match(out, /tests\/first\.test\.mjs\nok {3}tests\/second\.test\.mjs\nok {3}tests\n/);
});

test('when the per-file runner fails, its output is shown once, as it printed, and the gate names the step', async () => {
  const root = standInGate("console.log('FAIL tests/broken.test.mjs  tests 1 pass 0 fail 1 skipped 0');\nprocess.exit(1);\n");

  const { code, out, err } = await runGate(root);

  assert.equal(code, 1);
  assert.equal(out.split('tests/broken.test.mjs').length - 1, 1, out + err);
  assert.match(out, /^FAIL tests$/m);
});

test('a failing step\'s output reaches a pipe whole, its last line included, however long it is', async () => {
  const root = standInGate("process.exit(0);\n");
  fs.writeFileSync(path.join(root, 'scripts', 'check-wiki.mjs'),
    "process.stdout.write('ok   page\\n'.repeat(100000));\nconsole.log('the last line of a long failure');\nprocess.exitCode = 1;\n");

  const { code, out, err } = await runGate(root);

  assert.equal(code, 1);
  assert.match(err, /the last line of a long failure/, `stderr held ${err.length} characters`);
  assert.match(out, /^FAIL wiki and raw$/m);
});

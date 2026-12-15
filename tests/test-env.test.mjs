import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const testEnv = path.join(repoRoot, 'scripts', 'test-env.mjs');

const tempRoots = [];
after(() => tempRoots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')
  && key !== 'ESTUDIO_DADOS' && key !== 'ESTUDIO_MODELOS' && key !== 'ESTUDIO_VOSK_PYTHON' && key !== 'ESTUDIO_TEST_DADOS'));

function tempRoot() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio test-env ')));
  tempRoots.push(root);
  return root;
}

function git(cwd, ...args) {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, env: cleanEnv, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}

const STAND_IN_INSTALLER = `#!/bin/sh
echo "$1 $2" >> "$2/installer.log"
[ "$1" = "\${FAIL_STEP:-none}" ] && exit 1
exit 0
`;

function checkout() {
  const root = tempRoot();
  const main = path.join(root, 'main');
  fs.mkdirSync(path.join(main, 'plugin', 'estudio', 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(main, 'plugin', 'estudio', 'scripts', 'instalar.sh'), STAND_IN_INSTALLER);
  fs.writeFileSync(path.join(main, '.gitignore'), 'node_modules\n');
  git(main, 'init', '-q');
  git(main, 'add', '-A');
  git(main, 'commit', '-q', '-m', 'init');
  return { root, main, dados: path.join(root, 'shared dados') };
}

function testEnvIn(cwd, args, { dados, env = {} } = {}) {
  return spawnSync(process.execPath, [testEnv, ...args], {
    cwd, encoding: 'utf8', env: { ...cleanEnv, ...(dados ? { ESTUDIO_TEST_DADOS: dados } : {}), ...env },
  });
}

const printEnv = [process.execPath, '-e',
  'console.log(JSON.stringify({ dados: process.env.ESTUDIO_DADOS ?? null, modelos: process.env.ESTUDIO_MODELOS ?? null }))'];

test('a worktree without node_modules gets the main checkout\'s root and template node_modules linked before the command runs', () => {
  const { root, main, dados } = checkout();
  fs.mkdirSync(path.join(main, 'node_modules', 'typescript'), { recursive: true });
  fs.mkdirSync(path.join(main, 'plugin', 'estudio', 'template', 'node_modules', 'remotion'), { recursive: true });
  const worktree = path.join(root, 'worktree');
  git(main, 'worktree', 'add', '-q', worktree);

  const r = testEnvIn(worktree, ['run', '--', process.execPath, '-e',
    'const fs = require("fs"); console.log(fs.existsSync("node_modules/typescript"), fs.existsSync("plugin/estudio/template/node_modules/remotion"))'], { dados });

  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'true true');
  assert.equal(fs.realpathSync(path.join(worktree, 'node_modules')), path.join(main, 'node_modules'));
  const status = spawnSync('git', ['status', '--porcelain'], { cwd: worktree, env: cleanEnv, encoding: 'utf8' });
  assert.equal(status.stdout, '');
});

test('the main checkout and a worktree that has its own node_modules are left as they are', () => {
  const { root, main, dados } = checkout();
  fs.mkdirSync(path.join(main, 'node_modules'));
  const worktree = path.join(root, 'worktree');
  git(main, 'worktree', 'add', '-q', worktree);
  fs.mkdirSync(path.join(worktree, 'node_modules'));

  assert.equal(testEnvIn(main, ['run', '--', 'true'], { dados }).status, 0);
  assert.equal(testEnvIn(worktree, ['run', '--', 'true'], { dados }).status, 0);

  assert.equal(fs.lstatSync(path.join(worktree, 'node_modules')).isSymbolicLink(), false);
  assert.equal(fs.lstatSync(path.join(main, 'node_modules')).isSymbolicLink(), false);
  assert.equal(fs.existsSync(path.join(worktree, 'plugin', 'estudio', 'template', 'node_modules')), false);
});

test('with the shared folder unprepared, the command runs unchanged after one line naming the command that prepares it', () => {
  const { main, dados } = checkout();

  const r = testEnvIn(main, ['run', '--', ...printEnv], { dados });

  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { dados: null, modelos: null });
  const lines = r.stderr.trim().split('\n');
  assert.equal(lines.length, 1);
  assert.match(lines[0], /real-tool tests will skip/);
  assert.ok(lines[0].includes(`ESTUDIO_TEST_DADOS='${dados}' node scripts/test-env.mjs prepare`), lines[0]);
});

test('prepare runs the plugin\'s installer into the shared folder once per Preparação step, and later runs get its paths', () => {
  const { main, dados } = checkout();

  const prepared = testEnvIn(main, ['prepare'], { dados });
  assert.equal(prepared.status, 0, prepared.stderr + prepared.stdout);
  assert.deepEqual(fs.readFileSync(path.join(dados, 'installer.log'), 'utf8').trim().split('\n'),
    ['node', 'ffmpeg', 'python', 'ytdlp', 'modelo', 'vosk', 'voz'].map((step) => `${step} ${dados}`));

  const r = testEnvIn(main, ['run', '--', ...printEnv], { dados });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { dados, modelos: path.join(dados, 'modelos') });
  assert.equal(r.stderr, '');

  const folder = testEnvIn(main, ['folder'], { dados });
  assert.equal(folder.status, 0);
  assert.equal(folder.stdout.trim(), dados);
});

const printVoskPython = [process.execPath, '-e', 'console.log(JSON.stringify(process.env.ESTUDIO_VOSK_PYTHON ?? null))'];
const PYTHON_OF_A_FOLDER = path.join('runtime', 'python', process.platform === 'win32' ? path.join('Scripts', 'python.exe') : path.join('bin', 'python'));

test('a prepared folder that holds its Python hands it to the command as the Python of the Vosk test, and an unprepared one hands none', () => {
  const { main, dados } = checkout();
  const python = path.join(dados, PYTHON_OF_A_FOLDER);
  fs.mkdirSync(path.dirname(python), { recursive: true });
  fs.writeFileSync(python, '');
  const vosk = () => JSON.parse(testEnvIn(main, ['run', '--', ...printVoskPython], { dados }).stdout);

  assert.equal(vosk(), null);
  assert.equal(testEnvIn(main, ['prepare'], { dados }).status, 0);

  assert.equal(vosk(), python);
});

test('a prepared folder without a Python hands none to the command, so the Vosk test skips instead of failing', () => {
  const { main, dados } = checkout();
  assert.equal(testEnvIn(main, ['prepare'], { dados }).status, 0);

  assert.equal(JSON.parse(testEnvIn(main, ['run', '--', ...printVoskPython], { dados }).stdout), null);
});

test('a failed installer step leaves the folder unprepared and prepare exits non-zero', () => {
  const { main, dados } = checkout();

  const prepared = testEnvIn(main, ['prepare'], { dados, env: { FAIL_STEP: 'modelo' } });

  assert.notEqual(prepared.status, 0);
  assert.equal(fs.readFileSync(path.join(dados, 'installer.log'), 'utf8').trim().split('\n').at(-1), `modelo ${dados}`);
  const folder = testEnvIn(main, ['folder'], { dados });
  assert.equal(folder.status, 1);
  assert.equal(folder.stdout.trim(), dados);
  assert.deepEqual(JSON.parse(testEnvIn(main, ['run', '--', ...printEnv], { dados }).stdout), { dados: null, modelos: null });
});

test('run exits with the command\'s exit code', () => {
  const { main, dados } = checkout();

  assert.equal(testEnvIn(main, ['run', '--', process.execPath, '-e', 'process.exit(7)'], { dados }).status, 7);
});

test('without an override the shared folder is a per-user cache path', () => {
  const { main } = checkout();
  const cache = tempRoot();

  const folder = testEnvIn(main, ['folder'], { env: { XDG_CACHE_HOME: cache } });

  assert.equal(folder.stdout.trim(), path.join(cache, 'estudio', 'test-dados'));
});

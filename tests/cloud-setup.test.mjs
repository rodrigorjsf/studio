import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withoutGitVariables } from './support/git.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const roots = [];
after(() => roots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

const onPosix = process.platform === 'win32' ? { skip: 'the pre-push check and the cloud container are POSIX' } : {};

function git(cwd, ...args) {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, env: withoutGitVariables(process.env), encoding: 'utf8' });
  return { ...r, text: `${r.stdout}${r.stderr}` };
}

function checkout() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-cloud-')));
  roots.push(root);
  const write = (relative, source, mode) => {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, source, { mode });
  };
  git(root, 'init', '-q', '-b', 'main');
  write('scripts/cloud-setup.mjs', fs.readFileSync(path.join(repoRoot, 'scripts', 'cloud-setup.mjs'), 'utf8'));
  write('.githooks/pre-push', fs.readFileSync(path.join(repoRoot, '.githooks', 'pre-push'), 'utf8'), 0o755);
  return { root, write };
}

const REMOTION_STAND_IN = `
const fs = require('node:fs');
const path = require('node:path');
const versionFolder = path.join(process.cwd(), 'node_modules', '.remotion', 'chrome-headless-shell', 'v1');
const executablePath = path.join(versionFolder, 'linux64', 'chrome-headless-shell-linux64', 'chrome-headless-shell');
exports.getPlatform = () => 'linux64';
exports.getExpectedVersion = () => 'v1';
exports.getRevisionInfo = () => ({ executablePath, local: fs.existsSync(path.join(versionFolder, 'VERSION')) && fs.existsSync(executablePath) });
`;

function setUp(root, environment) {
  const r = spawnSync(process.execPath, [path.join(root, 'scripts', 'cloud-setup.mjs')], { encoding: 'utf8', env: { ...withoutGitVariables(process.env), ...environment } });
  return { code: r.status, out: r.stdout + r.stderr };
}

test('outside a cloud container the preparation changes nothing', onPosix, () => {
  const { root } = checkout();

  const { code, out } = setUp(root, { CLAUDE_CODE_REMOTE: '' });

  assert.equal(code, 0);
  assert.match(out, /nothing to do/);
  assert.equal(git(root, 'config', 'core.hooksPath').stdout, '');
});

test('in a cloud container it links the browser that is already there to where Remotion looks, and turns the pre-push check on', onPosix, () => {
  const { root, write } = checkout();
  write('node_modules/.package-lock.json', '{}');
  write('node_modules/@remotion/renderer/dist/browser/BrowserFetcher.js', REMOTION_STAND_IN);
  write('browsers/chromium_headless_shell-9/chrome-headless-shell-linux64/chrome-headless-shell', 'old');
  write('browsers/chromium_headless_shell-10/chrome-headless-shell-linux64/chrome-headless-shell', 'newest');
  const inTheCloud = { CLAUDE_CODE_REMOTE: 'true', PLAYWRIGHT_BROWSERS_PATH: path.join(root, 'browsers') };

  const first = setUp(root, inTheCloud);
  const second = setUp(root, inTheCloud);

  assert.equal(first.code, 0, first.out);
  const linked = path.join(root, 'node_modules', '.remotion', 'chrome-headless-shell', 'v1', 'linux64', 'chrome-headless-shell-linux64', 'chrome-headless-shell');
  assert.equal(fs.readFileSync(linked, 'utf8'), 'newest');
  assert.equal(git(root, 'config', 'core.hooksPath').stdout.trim(), '.githooks');
  assert.equal(second.code, 0, second.out);
  assert.match(second.out, /browser: already linked/);
});

test('packages older than the lockfile are installed again, so a container that pulled a new one is not left behind', onPosix, () => {
  const { root, write } = checkout();
  write('node_modules/.package-lock.json', '{}');
  write('package-lock.json', '{}');
  fs.utimesSync(path.join(root, 'node_modules', '.package-lock.json'), 1, 1);
  write('bin/npm', '#!/bin/sh\necho "$@" > npm-was-asked\n', 0o755);

  const { out } = setUp(root, { CLAUDE_CODE_REMOTE: 'true', PATH: `${path.join(root, 'bin')}${path.delimiter}${process.env.PATH}` });

  assert.match(out, /packages: installed/);
  assert.match(fs.readFileSync(path.join(root, 'npm-was-asked'), 'utf8'), /^ci /);
});

test('packages that are a link to the main checkout are left alone, however old: npm would empty the other side', onPosix, () => {
  const { root, write } = checkout();
  write('main/.package-lock.json', '{}');
  write('package-lock.json', '{}');
  fs.utimesSync(path.join(root, 'main', '.package-lock.json'), 1, 1);
  fs.symlinkSync(path.join(root, 'main'), path.join(root, 'node_modules'), 'dir');
  write('bin/npm', '#!/bin/sh\necho "$@" > npm-was-asked\n', 0o755);

  const { out } = setUp(root, { CLAUDE_CODE_REMOTE: 'true', PATH: `${path.join(root, 'bin')}${path.delimiter}${process.env.PATH}` });

  assert.match(out, /packages: the main checkout's, through a link/);
  assert.equal(fs.existsSync(path.join(root, 'npm-was-asked')), false);
});

test('a step that fails is named with its reason, the next ones still run and the exit says so', onPosix, () => {
  const { root, write } = checkout();
  write('node_modules/.package-lock.json', '{}');
  write('node_modules/@remotion/renderer/dist/browser/BrowserFetcher.js', REMOTION_STAND_IN);
  write('browsers/empty', '');

  const { code, out } = setUp(root, { CLAUDE_CODE_REMOTE: 'true', PLAYWRIGHT_BROWSERS_PATH: path.join(root, 'browsers') });

  assert.equal(code, 1);
  assert.match(out, /browser: FAILED, no headless shell in/);
  assert.match(out, /pre-push: the quick check/);
});

function pushable(gateExit) {
  const { root, write } = checkout();
  write('scripts/check.mjs', `console.log('gate ' + process.argv.slice(2).join(' ') + ' in ' + process.cwd() + ', GIT_DIR ' + process.env.GIT_DIR);\nprocess.exit(${gateExit});\n`);
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'first');
  git(root, 'branch', 'finished');
  const remote = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-cloud-remote-'));
  roots.push(remote);
  git(remote, 'init', '-q', '--bare');
  git(root, 'remote', 'add', 'origin', remote);
  git(root, 'push', '-q', 'origin', 'finished');
  git(root, 'config', 'core.hooksPath', '.githooks');
  return { root, remoteHas: (branch) => git(remote, 'rev-parse', '--verify', '-q', branch).status === 0 };
}

test('a push runs the quick gate first, and a red gate stops it', onPosix, () => {
  const green = pushable(0);
  const red = pushable(1);

  const sent = git(green.root, 'push', 'origin', 'main');
  const stopped = git(red.root, 'push', 'origin', 'main');

  assert.equal(sent.status, 0, sent.text);
  assert.match(sent.text, /gate --quick/);
  assert.ok(green.remoteHas('main'));
  assert.notEqual(stopped.status, 0);
  assert.ok(!red.remoteHas('main'), stopped.text);
});

test('a push from a linked worktree checks that worktree, and hands the gate no git variable of the push', onPosix, () => {
  const { root, remoteHas } = pushable(0);
  const worktree = path.join(root, 'linked');
  git(root, 'worktree', 'add', '-q', '-b', 'feature', worktree);

  const sent = git(worktree, 'push', 'origin', 'feature');

  assert.equal(sent.status, 0, sent.text);
  assert.ok(sent.text.includes(`gate --quick in ${worktree}, GIT_DIR undefined`), sent.text);
  assert.ok(remoteHas('feature'));
});

test('a push that only deletes a remote branch sends no code, so the gate does not run', onPosix, () => {
  const { root, remoteHas } = pushable(1);

  const deleted = git(root, 'push', 'origin', '--delete', 'finished');

  assert.equal(deleted.status, 0, deleted.text);
  assert.doesNotMatch(deleted.text, /gate/);
  assert.ok(!remoteHas('finished'));
});

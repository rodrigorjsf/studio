import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cli } from './support/painel.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';
import { browserOpener, browserReach } from '../plugin/estudio/scripts/lib/navegador.mjs';

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'estudios');
const URL_OF_PAINEL = 'http://127.0.0.1:41234/abc_DEF-123/';

function estudio() {
  const dir = path.join(newTemporaryFolder('estúdio alcance '), 'Meu Estúdio');
  fs.cpSync(path.join(fixtures, 'valido'), dir, { recursive: true });
  return dir;
}

function painelOf(dir, set = {}) {
  const env = { ...process.env, DISPLAY: ':0' };
  for (const name of ['CLAUDE_CODE_REMOTE', 'SSH_CONNECTION', 'SSH_CLIENT', 'SSH_TTY']) delete env[name];
  const ran = spawnSync(process.execPath, [cli, 'estado', dir], { encoding: 'utf8', env: { ...env, ...set } });
  assert.equal(ran.stderr, '', `stderr: ${ran.stderr}`);
  return JSON.parse(ran.stdout).painel;
}

test('estado says her browser can reach this computer when nothing marks the session as remote', () => {
  assert.deepEqual(painelOf(estudio()), { reachable: true, reason: null });
});

test('estado says the Painel cannot reach her in a cloud session', () => {
  assert.deepEqual(painelOf(estudio(), { CLAUDE_CODE_REMOTE: 'true' }), { reachable: false, reason: 'cloud-session' });
});

test('a variable that only reads false is no cloud session', () => {
  assert.deepEqual(painelOf(estudio(), { CLAUDE_CODE_REMOTE: 'false' }), { reachable: true, reason: null });
});

test('estado says the Painel cannot reach her in a shell she reached over SSH, whichever variable says so', () => {
  for (const set of [{ SSH_CONNECTION: '10.0.0.2 51234 10.0.0.9 22' }, { SSH_CLIENT: '10.0.0.2 51234 22' }, { SSH_TTY: '/dev/pts/3' }]) {
    assert.deepEqual(painelOf(estudio(), set), { reachable: false, reason: 'remote-shell' }, JSON.stringify(set));
  }
});

test('a cloud session is told apart from a remote shell when both are marked', () => {
  assert.deepEqual(painelOf(estudio(), { CLAUDE_CODE_REMOTE: 'true', SSH_CONNECTION: '10.0.0.2 51234 10.0.0.9 22' }), { reachable: false, reason: 'cloud-session' });
});

test('a Linux computer with no screen cannot show a page, but Windows, a Mac and WSL, which have their own browser, can', () => {
  const noScreen = {};
  assert.deepEqual(browserReach({ env: noScreen, platform: 'linux', wsl: false }), { reachable: false, reason: 'no-screen' });
  assert.deepEqual(browserReach({ env: { DISPLAY: ':0' }, platform: 'linux', wsl: false }), { reachable: true, reason: null });
  assert.deepEqual(browserReach({ env: { WAYLAND_DISPLAY: 'wayland-0' }, platform: 'linux', wsl: false }), { reachable: true, reason: null });
  assert.deepEqual(browserReach({ env: noScreen, platform: 'linux', wsl: true }), { reachable: true, reason: null });
  assert.deepEqual(browserReach({ env: noScreen, platform: 'darwin', wsl: false }), { reachable: true, reason: null });
  assert.deepEqual(browserReach({ env: noScreen, platform: 'win32', wsl: false }), { reachable: true, reason: null });
});

test('the program that shows the page is the computer\'s own: open on a Mac, explorer on Windows and in WSL, xdg-open on a Linux desktop', () => {
  assert.deepEqual(browserOpener(URL_OF_PAINEL, { platform: 'darwin', wsl: false }), { programa: 'open', argumentos: [URL_OF_PAINEL] });
  assert.deepEqual(browserOpener(URL_OF_PAINEL, { platform: 'win32', wsl: false }), { programa: 'explorer', argumentos: [URL_OF_PAINEL] });
  assert.deepEqual(browserOpener(URL_OF_PAINEL, { platform: 'linux', wsl: true }), { programa: 'explorer.exe', argumentos: [URL_OF_PAINEL] });
  assert.deepEqual(browserOpener(URL_OF_PAINEL, { platform: 'linux', wsl: false }), { programa: 'xdg-open', argumentos: [URL_OF_PAINEL] });
});

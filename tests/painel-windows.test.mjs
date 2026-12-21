import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dataFolderWithNode, estudioWithVideos, registryFileOf, stopPainel } from './support/painel.mjs';
import { pluginRoot } from './support/mcp-session.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';
import { runWindowsHarness, windowsPainelScene, withWindowsGitBash, withWindowsNode } from './support/painel-windows.mjs';

const ANSWER_LIMIT_MS = 5000;
const STOPPED_SERVER_LIMIT_MS = 12000;
const pretendWindows = fileURLToPath(new URL('./support/pretend-windows.mjs', import.meta.url));

function assertAnswered(run, label, t) {
  assert.notEqual(run.closeMs, null, `${label}: the standard output of the call never closed while the server lived`);
  t.diagnostic(`${label}: the call ended its standard output after ${run.closeMs} ms and exited after ${run.exitMs} ms`);
  assert.ok(run.closeMs < ANSWER_LIMIT_MS, `${label}: the standard output closed after ${run.closeMs} ms`);
  assert.equal(run.exitCode, 0, `${label}: exit code`);
  assert.equal(run.stderr, '', `${label}: stderr`);
  const answer = JSON.parse(run.stdout);
  assert.equal(answer.open, true, `${label}: ${run.stdout}`);
  assert.match(answer.address, /^http:\/\/127\.0\.0\.1:\d+\/[A-Za-z0-9_-]{20,}\/$/, label);
  assert.equal(run.estadoStatus, 200, `${label}: the server answers estado after the call ended`);
}

test('through PowerShell on Windows, the call of painel ends its standard output while the server goes on answering', withWindowsNode, (t) => {
  const { runs } = runWindowsHarness(windowsPainelScene(), 'powershell');
  assertAnswered(runs[0], 'powershell', t);
});

test('started directly with node.exe, the call of painel ends its standard output while the server goes on answering', withWindowsNode, (t) => {
  const { runs } = runWindowsHarness(windowsPainelScene(), 'direct');
  assertAnswered(runs[0], 'direct', t);
});

test('through cmd.exe /c, the call of painel ends its standard output while the server goes on answering', withWindowsNode, (t) => {
  const { runs } = runWindowsHarness(windowsPainelScene(), 'cmd');
  assertAnswered(runs[0], 'cmd', t);
});

test('through Git Bash, the call of painel ends its standard output while the server goes on answering', withWindowsGitBash, (t) => {
  const { runs } = runWindowsHarness(windowsPainelScene(), 'gitbash');
  assertAnswered(runs[0], 'gitbash', t);
});

test('asked twice through PowerShell, the command answers the same address and leaves one server, on an Estúdio path with a space and an accent', withWindowsNode, (t) => {
  const scene = windowsPainelScene();
  assert.match(scene.estudio, /Meu Estúdio$/);
  const { runs, servers, pid } = runWindowsHarness(scene, 'powershell', { times: 2 });
  assertAnswered(runs[0], 'first ask', t);
  assertAnswered(runs[1], 'second ask', t);
  assert.equal(runs[1].address, runs[0].address);
  assert.equal(servers, 1);
  assert.ok(Number.isInteger(pid) && pid > 0, 'the registry names the server');
});

test('through PowerShell on Windows, a server that ends before it listens is refused with its own reason', withWindowsNode, () => {
  for (const [code, reason] of [[3, 'cannot-listen'], [4, 'cannot-write'], [1, 'did-not-start']]) {
    const { runs } = runWindowsHarness(windowsPainelScene({ serverScript: `process.exit(${code});\n` }), 'powershell');
    assert.deepEqual({ answer: JSON.parse(runs[0].stdout), exitCode: runs[0].exitCode, stderr: runs[0].stderr }, { answer: { open: false, reason }, exitCode: 0, stderr: '' }, `exit ${code}`);
    assert.ok(runs[0].closeMs < ANSWER_LIMIT_MS, `exit ${code} closed after ${runs[0].closeMs} ms`);
  }
});

test('through PowerShell on Windows, a server that never listens is stopped and refused, not left running', withWindowsNode, () => {
  const scene = windowsPainelScene({ serverScript: 'setTimeout(() => {}, 120000);\n' });
  const { runs, servers } = runWindowsHarness(scene, 'powershell');
  assert.deepEqual(JSON.parse(runs[0].stdout), { open: false, reason: 'did-not-start' });
  assert.ok(runs[0].closeMs < STOPPED_SERVER_LIMIT_MS, `closed after ${runs[0].closeMs} ms`);
  assert.equal(servers, 0);
});

test('on Windows where PowerShell cannot be run, the command starts the server itself and answers its address', () => {
  const estudio = estudioWithVideos();
  const data = dataFolderWithNode();
  const noPrograms = newTemporaryFolder('estudio-sem-programas-');
  const ran = spawnSync(process.execPath, [path.join(pluginRoot, 'scripts', 'estudio.mjs'), 'painel', estudio, data], {
    encoding: 'utf8', env: { ...process.env, PATH: noPrograms, NODE_OPTIONS: `--import=${pathToFileURL(pretendWindows)}` },
  });
  assert.equal(JSON.parse(ran.stdout).open, true, ran.stdout + ran.stderr);
  stopPainel(JSON.parse(fs.readFileSync(registryFileOf(data), 'utf8')));
});

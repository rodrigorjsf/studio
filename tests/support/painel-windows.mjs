import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempRoots } from './stand-in-programs.mjs';
import { pluginRoot } from './mcp-session.mjs';
import { hasWindows, linux, windows } from './windows-computer.mjs';

const harness = path.join(path.dirname(fileURLToPath(import.meta.url)), 'painel-windows-harness.mjs');
const HARNESS_TIMEOUT_MS = 120000;

const powershellAnswer = (question) => spawnSync('powershell.exe', ['-NoProfile', '-Command', question], { encoding: 'utf8' }).stdout.trim();

const programNamed = (name) => (hasWindows ? powershellAnswer(`(Get-Command ${name} -ErrorAction SilentlyContinue).Source`) : '');

const gitBashProgram = () => {
  if (!hasWindows) return '';
  const git = programNamed('git.exe');
  if (!git) return '';
  const bash = path.win32.join(path.win32.dirname(path.win32.dirname(git)), 'bin', 'bash.exe');
  return fs.existsSync(linux(bash)) ? bash : '';
};

export const windowsNode = programNamed('node.exe');
export const windowsGitBash = gitBashProgram();

export const withWindowsNode = hasWindows && windowsNode ? {} : { skip: 'needs powershell.exe and a Windows node.exe (WSL)' };
export const withWindowsGitBash = hasWindows && windowsNode && windowsGitBash ? {} : { skip: 'needs powershell.exe, a Windows node.exe and Git Bash (WSL)' };

let counter = 0;

export function windowsPainelScene({ serverScript } = {}) {
  const temp = linux(powershellAnswer('[IO.Path]::GetTempPath()'));
  counter += 1;
  const root = path.join(temp, `estúdio painel ${process.pid} ${counter}`);
  fs.mkdirSync(root, { recursive: true });
  tempRoots.push(root);
  const plugin = path.join(root, 'plugin', 'estudio');
  fs.cpSync(pluginRoot, plugin, { recursive: true, filter: (source) => !source.split(path.sep).includes('node_modules') });
  if (serverScript) fs.writeFileSync(path.join(plugin, 'painel', 'servidor.mjs'), serverScript);
  const estudio = path.join(root, 'Meu Estúdio');
  fs.mkdirSync(estudio);
  fs.writeFileSync(path.join(estudio, 'estudio.json'), '{"schemaVersion": 1}\n');
  const data = path.join(root, 'dados do plugin');
  fs.mkdirSync(data);
  const copiedHarness = path.join(root, 'painel-windows-harness.mjs');
  fs.copyFileSync(harness, copiedHarness);
  return { root, estudio, data, cli: path.join(plugin, 'scripts', 'estudio.mjs'), harness: copiedHarness };
}

export function runWindowsHarness(scene, launcher, { times = 1 } = {}) {
  const ran = spawnSync(linux(windowsNode), [
    windows(scene.harness), launcher, windowsNode, windows(scene.cli), windows(scene.estudio), windows(scene.data), String(times),
  ], { encoding: 'utf8', cwd: scene.root, timeout: HARNESS_TIMEOUT_MS, env: { ...process.env, PAINEL_BASH: windowsGitBash, WSLENV: `${process.env.WSLENV ?? ''}:PAINEL_BASH` } });
  if (ran.status !== 0) throw new Error(`the Windows harness (${launcher}) exited ${ran.status}: ${ran.error ?? ran.stderr}`);
  return JSON.parse(ran.stdout);
}

import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const [launcher, nodeProgram, cli, estudio, data, times = '1'] = process.argv.slice(2);
const CLOSE_LIMIT_MS = 15000;
const ESTADO_TIMEOUT_MS = 3000;

const doubleQuoted = (text) => `"${text}"`;
const singleQuoted = (text) => `'${text.replaceAll("'", "''")}'`;
const command = [nodeProgram, cli, 'painel', estudio, data];

const LAUNCHERS = {
  direct: () => [nodeProgram, [cli, 'painel', estudio, data], {}],
  cmd: () => ['cmd.exe', ['/d', '/s', '/c', `"${command.map(doubleQuoted).join(' ')}"`], { windowsVerbatimArguments: true }],
  gitbash: () => [process.env.PAINEL_BASH, ['-c', command.map(singleQuoted).join(' ')], {}],
  powershell: () => ['powershell.exe', ['-NoProfile', '-Command', `& ${command.map(singleQuoted).join(' ')}`], {}],
};

function launch() {
  return new Promise((resolve) => {
    const [program, args, options] = LAUNCHERS[launcher]();
    const started = performance.now();
    const elapsed = () => Math.round(performance.now() - started);
    const result = { exitMs: null, closeMs: null, exitCode: null, stdout: '', stderr: '' };
    const child = spawn(program, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, ...options });
    child.stdout.setEncoding('utf8').on('data', (chunk) => { result.stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { result.stderr += chunk; });
    child.on('error', (error) => { result.stderr += String(error); });
    child.on('exit', (code) => {
      result.exitMs = elapsed();
      result.exitCode = code;
    });
    const giveUp = setTimeout(() => {
      child.stdout.destroy();
      child.stderr.destroy();
      resolve(result);
    }, CLOSE_LIMIT_MS);
    child.on('close', () => {
      clearTimeout(giveUp);
      result.closeMs = elapsed();
      resolve(result);
    });
  });
}

function statusOf(address) {
  return new Promise((resolve) => {
    const asked = http.get(`${address}estado`, { agent: false, timeout: ESTADO_TIMEOUT_MS }, (response) => {
      response.resume();
      response.on('end', () => resolve(response.statusCode));
    });
    asked.on('timeout', () => asked.destroy());
    asked.on('error', () => resolve(null));
  });
}

function addressOf(stdout) {
  try {
    return JSON.parse(stdout).address ?? null;
  } catch {
    return null;
  }
}

function serversRunning() {
  const query = '@(Get-CimInstance Win32_Process -Filter "Name = \'node.exe\'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains(\'servidor.mjs\') -and $_.CommandLine.Contains($env:PAINEL_DATA) }).Count';
  const counted = execFileSync('powershell.exe', ['-NoProfile', '-Command', query], { encoding: 'utf8', env: { ...process.env, PAINEL_DATA: data } });
  return Number.parseInt(counted.trim(), 10);
}

function registryPid() {
  const [folder] = fs.readdirSync(path.join(data, 'painel'));
  return JSON.parse(fs.readFileSync(path.join(data, 'painel', folder, 'painel.json'), 'utf8')).pid;
}

const runs = [];
for (let run = 0; run < Number(times); run += 1) {
  const launched = await launch();
  const address = addressOf(launched.stdout);
  runs.push({ ...launched, address, estadoStatus: address ? await statusOf(address) : null });
}

const servers = serversRunning();
let pid = null;
try {
  pid = registryPid();
  process.kill(pid);
} catch {
  pid = null;
}
process.stdout.write(`${JSON.stringify({ launcher, runs, servers, pid })}\n`);

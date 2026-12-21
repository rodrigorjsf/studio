import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MARKER } from './layout.mjs';
import { openerOf } from './navegador.mjs';
import {
  EXIT_CANNOT_LISTEN, EXIT_CANNOT_WRITE, OPENING_LOCK, OPEN_FILE, REASONS_FILE, SESSIONS_FOLDER, painelFolderOf,
} from './painel-registro.mjs';

const SERVER_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'painel', 'servidor.mjs');
const START_TIMEOUT_MS = 10000;
const PROBE_TIMEOUT_MS = 1500;
const POLL_MS = 50;
const LOCK_STALE_MS = START_TIMEOUT_MS + 5000;
const LOCK_WAIT_MS = LOCK_STALE_MS + 5000;
const FILE_SYSTEM_ERRORS = new Set(['EACCES', 'EPERM', 'EROFS', 'ENOSPC', 'EDQUOT', 'ENOENT', 'ENOTDIR', 'EISDIR', 'EMFILE', 'ENFILE']);
const WINDOWS_LAUNCHER_MARGIN_MS = 2000;
const WINDOWS_LAUNCHER = [
  '$server = Start-Process -FilePath $env:ESTUDIO_PAINEL_NODE -ArgumentList $env:ESTUDIO_PAINEL_ARGUMENTS -WindowStyle Hidden -PassThru',
  '$deadline = [DateTime]::UtcNow.AddMilliseconds([double]$env:ESTUDIO_PAINEL_WAIT_MS)',
  'while (-not $server.HasExited -and -not (Test-Path -LiteralPath $env:ESTUDIO_PAINEL_OPEN_FILE)) { if ([DateTime]::UtcNow -gt $deadline) { Stop-Process -Id $server.Id -Force; exit 5 }; Start-Sleep -Milliseconds 50 }',
  'if ($server.HasExited) { exit $server.ExitCode }',
].join('; ');
const REASON_OF_EXIT = new Map([[EXIT_CANNOT_LISTEN, 'cannot-listen'], [EXIT_CANNOT_WRITE, 'cannot-write']]);

const addressOf = ({ port, token }) => `http://127.0.0.1:${port}/${token}/`;

const refusal = (reason) => ({ open: false, reason });

const wait = (milliseconds) => new Promise((resolve) => { setTimeout(resolve, milliseconds); });

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

function stop(pid) {
  try {
    process.kill(pid);
  } catch {
    return;
  }
}

function registryIn(folder) {
  try {
    const registry = JSON.parse(fs.readFileSync(path.join(folder, OPEN_FILE), 'utf8'));
    return Number.isInteger(registry.port) && typeof registry.token === 'string' && Number.isInteger(registry.pid) ? registry : null;
  } catch {
    return null;
  }
}

function askServer(registry, route) {
  return new Promise((resolve) => {
    const asked = http.get(`${addressOf(registry)}${route}`, { agent: false, timeout: PROBE_TIMEOUT_MS }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
      response.on('close', () => resolve(null));
    });
    asked.on('timeout', () => asked.destroy());
    asked.on('error', () => resolve(null));
  });
}

async function answersState(registry) {
  return (await askServer(registry, 'estado'))?.status === 200;
}

async function pageIsWatching(registry) {
  const answer = await askServer(registry, 'paginas');
  try {
    return JSON.parse(answer?.body).pages > 0;
  } catch {
    return false;
  }
}

async function runningIn(folder) {
  const registry = registryIn(folder);
  return registry && await answersState(registry) ? registry : null;
}

function lockIsStale(file) {
  try {
    if (Date.now() - fs.statSync(file).mtimeMs > LOCK_STALE_MS) return true;
    const owner = Number.parseInt(fs.readFileSync(file, 'utf8'), 10);
    return Number.isInteger(owner) && !isRunning(owner);
  } catch {
    return false;
  }
}

async function takeLock(folder) {
  const file = path.join(folder, OPENING_LOCK);
  const deadline = Date.now() + LOCK_WAIT_MS;
  while (Date.now() < deadline) {
    try {
      fs.writeFileSync(file, `${process.pid}\n`, { flag: 'wx' });
      return () => fs.rmSync(file, { force: true });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    if (lockIsStale(file)) fs.rmSync(file, { force: true });
    else await wait(POLL_MS);
  }
  return null;
}

function deleteLeftovers(folder) {
  for (const leftover of [OPEN_FILE, REASONS_FILE, SESSIONS_FOLDER]) fs.rmSync(path.join(folder, leftover), { recursive: true, force: true });
}

function detachedServer(root, dataDir) {
  const server = spawn(process.execPath, [SERVER_FILE, root, dataDir], { detached: true, stdio: 'ignore', windowsHide: true });
  server.unref();
  return server;
}

const quotedForWindowsCommandLine = (text) => `"${text.replace(/\\+$/, (run) => run + run)}"`;

function serverThroughPowerShell(folder, root, dataDir) {
  return spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_LAUNCHER], {
    stdio: 'ignore',
    windowsHide: true,
    env: {
      ...process.env,
      ESTUDIO_PAINEL_NODE: process.execPath,
      ESTUDIO_PAINEL_ARGUMENTS: [SERVER_FILE, root, dataDir].map(quotedForWindowsCommandLine).join(' '),
      ESTUDIO_PAINEL_OPEN_FILE: path.join(folder, OPEN_FILE),
      ESTUDIO_PAINEL_WAIT_MS: String(START_TIMEOUT_MS - WINDOWS_LAUNCHER_MARGIN_MS),
    },
  });
}

function startServer(folder, root, dataDir) {
  return new Promise((resolve) => {
    let launched = null;
    const settle = (answer) => {
      clearInterval(listening);
      clearTimeout(timeout);
      resolve(answer);
    };
    const settleIfStarted = () => {
      const started = registryIn(folder);
      if (started) settle({ open: true, registry: started });
      return started !== null;
    };
    const listening = setInterval(settleIfStarted, POLL_MS);
    const timeout = setTimeout(() => {
      stop(launched.pid);
      settle(refusal('did-not-start'));
    }, START_TIMEOUT_MS);
    const followLaunch = (child, { detachedOnError }) => {
      launched = child;
      child.on('error', () => (detachedOnError ? followLaunch(detachedServer(root, dataDir), { detachedOnError: false }) : settle(refusal('did-not-start'))));
      child.on('exit', (code) => {
        if (code === 0 && settleIfStarted()) return;
        settle(refusal(REASON_OF_EXIT.get(code) ?? 'did-not-start'));
      });
    };
    if (process.platform === 'win32') followLaunch(serverThroughPowerShell(folder, root, dataDir), { detachedOnError: true });
    else followLaunch(detachedServer(root, dataDir), { detachedOnError: false });
  });
}

async function openIn(folder, root, dataDir) {
  const running = await runningIn(folder);
  if (running) return { open: true, registry: running };
  deleteLeftovers(folder);
  return startServer(folder, root, dataDir);
}

async function openingAnswer(opened) {
  if (!opened.open) return opened;
  const address = addressOf(opened.registry);
  const watching = await pageIsWatching(opened.registry);
  return { open: true, address, watching, abrir: watching ? null : openerOf(address) };
}

export async function painel(root, dataDir) {
  if (!fs.existsSync(path.join(root, MARKER))) return refusal('not-estudio');
  if (!fs.statSync(dataDir, { throwIfNoEntry: false })?.isDirectory()) return refusal('no-data-folder');
  const folder = painelFolderOf(dataDir, root);
  let release = null;
  try {
    fs.mkdirSync(folder, { recursive: true });
    release = await takeLock(folder);
    return release ? await openingAnswer(await openIn(folder, root, dataDir)) : refusal('did-not-start');
  } catch (error) {
    if (FILE_SYSTEM_ERRORS.has(error?.code)) return refusal('cannot-write');
    throw error;
  } finally {
    release?.();
  }
}

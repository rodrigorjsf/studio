import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MARKER } from './layout.mjs';
import { OPEN_FILE, painelFolderOf } from './painel-registro.mjs';

const SERVER_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'painel', 'servidor.mjs');
const START_TIMEOUT_MS = 10000;
const PROBE_TIMEOUT_MS = 1500;
const POLL_MS = 50;

const addressOf = ({ port, token }) => `http://127.0.0.1:${port}/${token}/`;

const stop = (pid) => {
  try {
    process.kill(pid);
    return true;
  } catch {
    return false;
  }
};

const wait = (milliseconds) => new Promise((resolve) => { setTimeout(resolve, milliseconds); });

function registryIn(folder) {
  try {
    const registry = JSON.parse(fs.readFileSync(path.join(folder, OPEN_FILE), 'utf8'));
    return Number.isInteger(registry.port) && typeof registry.token === 'string' && Number.isInteger(registry.pid) ? registry : null;
  } catch {
    return null;
  }
}

function answersState(registry) {
  return new Promise((resolve) => {
    const asked = http.get(`${addressOf(registry)}estado`, { agent: false, timeout: PROBE_TIMEOUT_MS }, (response) => {
      response.resume();
      resolve(response.statusCode === 200);
    });
    asked.on('timeout', () => asked.destroy());
    asked.on('error', () => resolve(false));
  });
}

async function runningIn(folder) {
  const registry = registryIn(folder);
  if (registry && await answersState(registry)) return registry;
  if (registry) fs.rmSync(path.join(folder, OPEN_FILE), { force: true });
  return null;
}

export async function painel(root, dataDir) {
  if (!fs.existsSync(path.join(root, MARKER))) return { open: false, reason: 'not-estudio' };
  if (!fs.statSync(dataDir, { throwIfNoEntry: false })?.isDirectory()) return { open: false, reason: 'no-data-folder' };
  const folder = painelFolderOf(dataDir, root);
  const running = await runningIn(folder);
  if (running) return { open: true, address: addressOf(running) };
  fs.mkdirSync(folder, { recursive: true });
  const server = spawn(process.execPath, [SERVER_FILE, root, dataDir], { detached: true, stdio: 'ignore', windowsHide: true });
  server.unref();
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const started = registryIn(folder);
    if (started) return { open: true, address: addressOf(started) };
    await wait(POLL_MS);
  }
  stop(server.pid);
  return { open: false, reason: 'did-not-start' };
}

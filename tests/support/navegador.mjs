import { after } from 'node:test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const shellsFolder = path.join(repoRoot, 'node_modules', '.remotion', 'chrome-headless-shell');
const START_TIMEOUT_MS = 10000;

export const wait = (milliseconds) => new Promise((resolve) => { setTimeout(resolve, milliseconds); });

function browserFile(folder = shellsFolder) {
  try {
    const [version] = fs.readdirSync(folder);
    const file = path.join(folder, version, 'linux64', 'chrome-headless-shell-linux64', 'chrome-headless-shell');
    return fs.existsSync(file) ? file : null;
  } catch {
    return null;
  }
}

export function browserMissing(folder = shellsFolder, platform = process.platform) {
  if (platform !== 'linux') return `the test helper drives the headless browser of the Remotion template on Linux only, not on ${platform}`;
  return browserFile(folder) === null ? 'the headless browser of the Remotion template is not installed (npx remotion browser ensure installs it)' : false;
}

const freePort = () => new Promise((resolve) => {
  const server = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

const SHUTDOWN_MS = 3000;
const openBrowsers = [];

async function stop({ child, profile }) {
  const exited = new Promise((resolve) => { child.once('exit', resolve); });
  const stillRunning = () => child.exitCode === null && child.signalCode === null;
  if (stillRunning()) {
    child.kill('SIGTERM');
    await Promise.race([exited, wait(SHUTDOWN_MS)]);
  }
  if (stillRunning()) {
    child.kill('SIGKILL');
    await exited;
  }
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

after(() => Promise.all(openBrowsers.map(stop)));

async function pageTargetOf(port) {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = targets.find((target) => target.type === 'page');
      if (page) return page;
    } catch {
      await wait(100);
    }
  }
  throw new Error('the headless browser did not open a page');
}

export async function openBrowser() {
  const port = await freePort();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-navegador-'));
  const child = spawn(browserFile(), [`--remote-debugging-port=${port}`, '--no-sandbox', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  const browser = { child, profile };
  openBrowsers.push(browser);
  const socket = new WebSocket((await pageTargetOf(port)).webSocketDebuggerUrl);
  await new Promise((resolve) => { socket.onopen = resolve; });
  let lastId = 0;
  const pending = new Map();
  const listeners = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id === undefined) listeners.get(message.method)?.forEach((listener) => listener(message.params));
    else pending.get(message.id)?.(message);
  };
  const send = (method, params = {}) => new Promise((resolve) => {
    lastId += 1;
    pending.set(lastId, resolve);
    socket.send(JSON.stringify({ id: lastId, method, params }));
  });
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.result.value;
  return {
    open: (address) => send('Page.navigate', { url: address }),
    evaluate,
    async command(method, params) {
      const answer = await send(method, params);
      if (answer.error) throw new Error(`${method} failed: ${answer.error.message}`);
      return answer.result;
    },
    heard(method) {
      const received = [];
      listeners.set(method, [...(listeners.get(method) ?? []), (params) => received.push(params)]);
      return received;
    },
    async until(expression, expected, limitMs = 6000) {
      const deadline = Date.now() + limitMs;
      let seen;
      while (Date.now() < deadline) {
        seen = await evaluate(expression);
        if (seen === expected) return seen;
        await wait(100);
      }
      throw new Error(`${expression} stayed ${JSON.stringify(seen)} and never became ${JSON.stringify(expected)}`);
    },
    close() {
      socket.close();
      return stop(browser);
    },
  };
}

import { after } from 'node:test';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const serverFile = path.join(repoRoot, 'plugin', 'estudio', 'mcp', 'server.mjs');
export const pluginRoot = path.join(repoRoot, 'plugin', 'estudio');
export const manifestFile = path.join(pluginRoot, '.claude-plugin', 'plugin.json');

export const asInstalled = (text, dataFolder) => text.replaceAll('${CLAUDE_PLUGIN_ROOT}', pluginRoot).replaceAll('${CLAUDE_PLUGIN_DATA}', dataFolder);

export function placePortableNode(dataFolder) {
  fs.mkdirSync(path.join(dataFolder, 'runtime', 'node', 'bin'), { recursive: true });
  fs.symlinkSync(process.execPath, path.join(dataFolder, 'runtime', 'node', 'bin', 'node'));
}

const openServers = [];
const openProviders = [];
after(async () => {
  await Promise.all(openServers.map((server) => server.stop()));
  openProviders.forEach((provider) => {
    provider.closeAllConnections();
    provider.close();
  });
});

export function startServer(environment, command = process.execPath, args = [serverFile]) {
  const child = spawn(command, args, {
    env: { PATH: process.env.PATH, ...environment },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  let nextId = 1;
  const waiting = new Map();
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  createInterface({ input: child.stdout }).on('line', (line) => {
    stdout += `${line}\n`;
    const message = JSON.parse(line);
    waiting.get(message.id)?.(message);
  });
  const exited = new Promise((_, reject) => {
    child.once('close', (code) => reject(new Error(`server exited with ${code}: ${stderr}`)));
  });
  exited.catch(() => {});
  const send = (message) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  const server = {
    request(method, params) {
      const id = nextId++;
      const answer = new Promise((resolve) => waiting.set(id, resolve));
      send({ id, method, params });
      return Promise.race([answer, exited]);
    },
    notify: (method, params) => send({ method, params }),
    requestRaw(line) {
      const answer = new Promise((resolve) => waiting.set(null, resolve));
      child.stdin.write(`${line}\n`);
      return Promise.race([answer, exited]);
    },
    output: () => ({ stdout, stderr }),
    stop: () => new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      child.once('close', resolve);
      child.stdin.end();
    }),
  };
  openServers.push(server);
  return server;
}

export async function openSession(environment, ...launch) {
  const server = startServer(environment, ...launch);
  const handshake = await server.request('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'seam-4-test', version: '0.0.0' },
  });
  server.notify('notifications/initialized');
  return { server, handshake };
}

export async function callTool(server, name, args) {
  const answer = await server.request('tools/call', { name, arguments: args });
  return answer.result;
}

export async function startProvider(respond) {
  const requests = [];
  const provider = http.createServer((request, response) => {
    const body = [];
    request.on('data', (chunk) => body.push(chunk));
    request.on('end', () => {
      const bytes = Buffer.concat(body);
      requests.push({ method: request.method, url: request.url, headers: request.headers, body: bytes.toString('utf8'), bytes });
      respond(request, response, requests.at(-1));
    });
  });
  await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve));
  openProviders.push(provider);
  return {
    requests,
    url: `http://127.0.0.1:${provider.address().port}`,
    close: () => new Promise((resolve) => {
      provider.closeAllConnections();
      provider.close(resolve);
    }),
  };
}

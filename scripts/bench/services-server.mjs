import { spawn } from 'node:child_process';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const server = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'plugin', 'estudio', 'mcp', 'server.mjs');
const STATED_COMPUTER = ['ESTUDIO_PHYSICAL_CORES', 'ESTUDIO_PROCESSADORES'];

export async function openServices(dataFolder) {
  const child = spawn(process.execPath, [server], {
    env: {
      PATH: process.env.PATH,
      CLAUDE_PLUGIN_DATA: dataFolder,
      HOME: process.env.HOME ?? '',
      ...Object.fromEntries(STATED_COMPUTER.filter((name) => process.env[name]).map((name) => [name, process.env[name]])),
    },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const waiting = new Map();
  let nextId = 1;
  createInterface({ input: child.stdout }).on('line', (line) => {
    const message = JSON.parse(line);
    waiting.get(message.id)?.(message);
  });
  const send = (message) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  const request = (method, params) => {
    const id = nextId++;
    const answer = new Promise((resolve) => { waiting.set(id, resolve); });
    send({ id, method, params });
    return answer;
  };
  await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'estudio-bench', version: '0.0.0' } });
  send({ method: 'notifications/initialized' });
  const exited = new Promise((resolve) => { child.once('close', resolve); });
  return {
    async tools() {
      return (await request('tools/list', {})).result.tools;
    },
    async call(name, args) {
      return (await request('tools/call', { name, arguments: args })).result;
    },
    async close() {
      child.stdin.end();
      await exited;
    },
  };
}

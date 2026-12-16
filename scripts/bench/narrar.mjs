import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const server = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'plugin', 'estudio', 'mcp', 'server.mjs');
const [dataFolder, folder, fileName, textFile] = process.argv.slice(2);
const STATED_COMPUTER = ['ESTUDIO_PHYSICAL_CORES', 'ESTUDIO_PROCESSADORES'];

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

function request(method, params) {
  const id = nextId++;
  const answer = new Promise((resolve) => { waiting.set(id, resolve); });
  send({ id, method, params });
  return answer;
}

await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'estudio-bench', version: '0.0.0' } });
send({ method: 'notifications/initialized' });
const { result } = await request('tools/call', {
  name: 'narrate',
  arguments: {
    provider: 'kokoro', voice: 'pm_alex', text: fs.readFileSync(textFile, 'utf8'), folder, fileName,
  },
});
const serverExited = new Promise((resolve) => { child.once('close', resolve); });
child.stdin.end();
await serverExited;
process.stdout.write(`${JSON.stringify(result.structuredContent ?? result)}\n`);
process.exit(result.isError ? 1 : 0);

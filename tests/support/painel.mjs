import { after } from 'node:test';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { asInstalled, placePortableNode, pluginRoot } from './mcp-session.mjs';
import { newTemporaryFolder } from './temporary-folder.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const cli = path.join(pluginRoot, 'scripts', 'estudio.mjs');
export const eventsFolder = path.join(repoRoot, 'tests', 'painel-eventos');
export const REPORTER = 'painel-reporter.mjs';

export const PROJECT = 'canal-teste';
export const VIDEO = 'video-um';

export const eventsOf = (name) => fs.readFileSync(path.join(eventsFolder, `${name}.jsonl`), 'utf8')
  .replace(/\r\n/g, '\n').split('\n').filter(Boolean).map((line) => JSON.parse(line));

export const hookedEventsOf = (name) => {
  const { hooks } = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'hooks', 'hooks.json'), 'utf8'));
  return eventsOf(name).filter((event) => Object.hasOwn(hooks, event.hook_event_name));
};

export function estudioWithVideos(...videos) {
  const estudio = path.join(newTemporaryFolder('estudio-painel-'), 'Meu Estúdio');
  fs.mkdirSync(estudio);
  fs.writeFileSync(path.join(estudio, 'estudio.json'), '{"schemaVersion": 1}\n');
  for (const [project, video] of videos.length > 0 ? videos : [[PROJECT, VIDEO]]) {
    fs.mkdirSync(path.join(estudio, 'projetos', project, 'videos', video), { recursive: true });
  }
  return estudio;
}

export function dataFolderWithNode() {
  const data = newTemporaryFolder('estudio-painel-dados-');
  placePortableNode(data);
  return data;
}

const dataFoldersWithPainels = new Set();
const openedPids = new Set();

export function serversOf(data) {
  const listed = spawnSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8' });
  return (listed.stdout ?? '').split('\n')
    .filter((line) => line.includes(`${path.join('painel', 'servidor.mjs')} `) && line.includes(data))
    .map((line) => ({ pid: Number(line.trim().split(/\s+/)[0]), args: line }));
}

after(() => {
  const running = [...openedPids, ...[...dataFoldersWithPainels].flatMap((data) => serversOf(data).map(({ pid }) => pid))];
  for (const pid of new Set(running)) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      continue;
    }
  }
});

export const clockOf = (at, step = 2000) => ({ at, step });

const painelEnvironment = (now) => ({ ...process.env, ...(now === undefined ? {} : { ESTUDIO_NOW: new Date(now).toISOString() }) });

function answerOfCommand({ stdout, stderr, status }, data) {
  if (stderr !== '') throw new Error(`painel wrote to stderr: ${stderr}`);
  const answer = JSON.parse(stdout);
  if (!answer.open) return { ...answer, status };
  const url = new URL(answer.address);
  const registry = JSON.parse(fs.readFileSync(registryFileOf(data), 'utf8'));
  openedPids.add(registry.pid);
  return { ...answer, status, port: Number(url.port), token: url.pathname.split('/')[1], pid: registry.pid };
}

export function openPainel(estudio, data, { now } = {}) {
  dataFoldersWithPainels.add(data);
  const ran = spawnSync(process.execPath, [cli, 'painel', estudio, data], { encoding: 'utf8', env: painelEnvironment(now) });
  return answerOfCommand(ran, data);
}

export function openPainelAsync(estudio, data, { now } = {}) {
  dataFoldersWithPainels.add(data);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, 'painel', estudio, data], { env: painelEnvironment(now) });
    const output = { stdout: '', stderr: '' };
    child.stdout.setEncoding('utf8').on('data', (chunk) => { output.stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { output.stderr += chunk; });
    child.on('error', reject);
    child.on('close', (status) => {
      try {
        resolve(answerOfCommand({ ...output, status }, data));
      } catch (error) {
        reject(error);
      }
    });
  });
}

export function painelFolderIn(data) {
  const [folder] = fs.readdirSync(path.join(data, 'painel'));
  return path.join(data, 'painel', folder);
}

export const registryFileOf = (data) => path.join(painelFolderIn(data), 'painel.json');

export function reasonsIn(data) {
  const file = path.join(painelFolderIn(data), 'motivos.jsonl');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : [];
}

export function stopPainel({ pid }) {
  process.kill(pid, 'SIGTERM');
}

export const reporterCommand = (eventName) => {
  const { hooks } = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'hooks', 'hooks.json'), 'utf8'));
  return hooks[eventName].flatMap((group) => group.hooks).find((hook) => hook.command.includes(REPORTER)).command;
};

export function report(event, { estudio, data, projectDir = estudio, input = JSON.stringify(event), clock }) {
  const command = asInstalled(reporterCommand(event?.hook_event_name ?? 'Stop'), data).replaceAll('${CLAUDE_PROJECT_DIR}', projectDir);
  const env = clock ? { ...process.env, ESTUDIO_NOW: new Date(clock.at).toISOString() } : process.env;
  if (clock) clock.at += clock.step;
  return spawnSync('/bin/bash', ['-c', command], { input, encoding: 'utf8', cwd: projectDir, env });
}

export function reportAll(events, scene) {
  for (const event of events) {
    const ran = report(event, scene);
    if (ran.status !== 0 || ran.stdout !== '' || ran.stderr !== '') throw new Error(`reporter said something: ${JSON.stringify(ran)}`);
  }
}

export function request(address, route, { headers = {}, method = 'GET', host } = {}) {
  const url = new URL(route, address);
  return new Promise((resolve, reject) => {
    const asked = http.request({
      host: url.hostname, port: url.port, path: url.pathname + url.search, method, headers: { ...(host ? { Host: host } : {}), ...headers }, agent: false,
    }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    asked.on('error', reject);
    asked.end();
  });
}

export async function stateAt(address) {
  const answer = await request(address, 'estado');
  if (answer.status !== 200) throw new Error(`state answered ${answer.status}`);
  return JSON.parse(answer.body);
}

export const filesUnder = (folder) => fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(folder, entry.name);
  return entry.isDirectory() ? filesUnder(full) : [full];
});

export function followStream(painel) {
  const states = [];
  let buffered = '';
  const waiting = [];
  const asked = http.get(`${painel.address}fluxo`, { agent: false }, (response) => {
    response.setEncoding('utf8');
    response.on('data', (chunk) => {
      buffered += chunk;
      const messages = buffered.split('\n\n');
      buffered = messages.pop();
      for (const message of messages) {
        const data = message.split('\n').find((row) => row.startsWith('data: '));
        if (data) states.push(JSON.parse(data.slice('data: '.length)));
      }
      waiting.splice(0).forEach((resolve) => resolve());
    });
  });
  asked.on('error', () => {});
  const until = async (check, limitMs = 5000) => {
    const deadline = Date.now() + limitMs;
    while (!states.some(check)) {
      if (Date.now() > deadline) throw new Error(`the stream never sent the state: ${JSON.stringify(states.at(-1))}`);
      await new Promise((resolve) => { waiting.push(resolve); setTimeout(resolve, 200); });
    }
    return states.find(check);
  };
  return { states, until, close: () => asked.destroy() };
}

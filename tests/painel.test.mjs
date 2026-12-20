import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import {
  PROJECT, VIDEO, dataFolderWithNode, estudioWithVideos, eventsOf, filesUnder, openPainel, reasonsIn, registryFileOf, report, reportAll, request, stateAt, stopPainel,
} from './support/painel.mjs';
import { pluginRoot } from './support/mcp-session.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const CRITIC = 'critico-de-roteiro';
const untilToolEnds = (events) => events.slice(0, events.findIndex((event) => event.hook_event_name === 'SubagentStop'));

function scene() {
  const estudio = estudioWithVideos();
  const data = dataFolderWithNode();
  return { estudio, data, painel: openPainel(estudio, data) };
}

test('the Painel answers an address, and the recorded events of a persona show in its state from its start to its end', async () => {
  const { estudio, data, painel } = scene();
  assert.equal(painel.open, true);
  assert.match(painel.address, /^http:\/\/127\.0\.0\.1:\d+\/[A-Za-z0-9_-]{20,}\/$/);
  assert.deepEqual((await stateAt(painel.address)).personas, []);

  const events = eventsOf('persona-in-background');
  reportAll(untilToolEnds(events), { estudio, data });
  const [working] = (await stateAt(painel.address)).personas;
  assert.deepEqual(
    { persona: working.persona, name: working.name, project: working.project, video: working.video, status: working.status, work: working.work, sentence: working.sentence, until: working.until },
    { persona: CRITIC, name: 'Crítico de roteiro', project: PROJECT, video: VIDEO, status: 'working', work: 'reading', sentence: 'Lendo o roteiro para julgá-lo', until: null },
  );

  reportAll(events.slice(untilToolEnds(events).length), { estudio, data });
  const { personas } = await stateAt(painel.address);
  assert.equal(personas.length, 1);
  assert.equal(personas[0].status, 'finished');
  assert.ok(personas[0].until >= personas[0].since);
  stopPainel(painel);
});

const standInNode = (data, marker) => {
  const bin = path.join(data, 'runtime', 'node', 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'node'), `#!/bin/sh\necho started >> '${marker}'\ncat > /dev/null\n`, { mode: 0o755 });
};

const aToolCall = eventsOf('persona-in-background').find((event) => event.hook_event_name === 'PostToolUse' && event.agent_id);

test('the reporter leaves before it starts Node outside an Estúdio and with no Painel open, and starts it when both hold', () => {
  const data = newTemporaryFolder('estudio-painel-dados-');
  const marker = path.join(data, 'node-started');
  standInNode(data, marker);
  const estudio = estudioWithVideos();
  const outside = newTemporaryFolder('estudio-fora-');

  assert.equal(report(aToolCall, { estudio, data, projectDir: outside }).status, 0);
  assert.equal(fs.existsSync(marker), false, 'outside an Estúdio');

  assert.equal(report(aToolCall, { estudio, data }).status, 0);
  assert.equal(fs.existsSync(marker), false, 'no Painel open');

  const painel = openPainel(estudio, dataFolderWithNode());
  fs.mkdirSync(path.join(data, 'painel', 'qualquer'), { recursive: true });
  fs.writeFileSync(path.join(data, 'painel', 'qualquer', 'painel.json'), '{}\n');
  assert.equal(report(aToolCall, { estudio, data }).status, 0);
  assert.equal(fs.readFileSync(marker, 'utf8'), 'started\n', 'Painel open for an Estúdio');
  stopPainel(painel);
});

test('the reporter writes nothing when the folder is no Estúdio, even with a Painel open for another', async () => {
  const { estudio, data, painel } = scene();
  const outside = newTemporaryFolder('estudio-fora-');
  reportAll(eventsOf('persona-in-background'), { estudio, data, projectDir: outside });
  assert.deepEqual((await stateAt(painel.address)).personas, []);
  stopPainel(painel);
});

test('the reporter exits successfully and silently on a damaged event, and the state stays empty', async () => {
  const { estudio, data, painel } = scene();
  const damaged = ['{"hook_event_name": "PostToolUse", "session_id"', '', 'não é json', '[]', 'null', '42', '{}', '{"hook_event_name":"PostToolUse"}', '{"hook_event_name":"Eclipse","session_id":"s-1"}', `{"session_id":"../../fora","hook_event_name":"Stop"}`];
  for (const input of damaged) {
    const ran = report({ hook_event_name: 'Stop' }, { estudio, data, input });
    assert.deepEqual({ status: ran.status, stdout: ran.stdout, stderr: ran.stderr }, { status: 0, stdout: '', stderr: '' }, input);
  }
  assert.deepEqual((await stateAt(painel.address)).personas, []);
  assert.deepEqual(filesUnder(path.join(data, 'painel')).map((file) => path.basename(file)).sort(), ['motivos.jsonl', 'painel.json']);
  assert.deepEqual(reasonsIn(data).map(({ from, reason, event }) => ({ from, reason, event })), [
    ...Array(6).fill({ from: 'reporter', reason: 'damaged-event', event: undefined }),
    ...Array(2).fill({ from: 'reporter', reason: 'no-session', event: undefined }),
    { from: 'reporter', reason: 'unknown-event', event: 'Eclipse' },
    { from: 'reporter', reason: 'no-session', event: undefined },
  ]);
  stopPainel(painel);
});

test('asking for the Painel of an Estúdio that already has one answers the same address, and a folder that is no Estúdio is refused with its reason', () => {
  const { estudio, data, painel } = scene();
  assert.equal(openPainel(estudio, data).address, painel.address);
  assert.deepEqual(openPainel(newTemporaryFolder('estudio-fora-'), data), { open: false, reason: 'not-estudio', status: 0 });
  assert.deepEqual(openPainel(estudio, path.join(data, 'não existe')), { open: false, reason: 'no-data-folder', status: 0 });
  stopPainel(painel);
});

test('the state answers the video named in the prompt that starts a persona that runs in the foreground, with no launch answer yet, and none for a folder the Estúdio does not have', async () => {
  const estudio = estudioWithVideos(['canal-teste', 'video-um'], ['canal-teste', 'vídeo com espaço']);
  const data = dataFolderWithNode();
  const painel = openPainel(estudio, data);
  const events = eventsOf('persona-in-background');
  const [session, prompt] = events;
  const launch = events.find((event) => event.hook_event_name === 'PreToolUse' && event.tool_name === 'Agent');
  const start = events.find((event) => event.hook_event_name === 'SubagentStart');
  const asking = (text) => ({ ...launch, tool_input: { ...launch.tool_input, prompt: text }, tool_use_id: `toolu_${text.length}` });
  const starting = (agent) => ({ ...start, agent_id: agent });
  reportAll([
    session, prompt,
    asking('Leia "projetos/canal-teste/videos/vídeo com espaço/roteiro.md" e dê o veredito'), starting('a0000000000000010'),
    asking('Leia projetos/canal-teste/videos/outro-video/roteiro.md e dê o veredito'), starting('a0000000000000011'),
  ], { estudio, data });
  const personas = (await stateAt(painel.address)).personas.sort((first, second) => first.id.localeCompare(second.id));
  assert.deepEqual(personas.map(({ id, project, video }) => ({ id, project, video })), [
    { id: 'a0000000000000010', project: 'canal-teste', video: 'vídeo com espaço' },
    { id: 'a0000000000000011', project: null, video: null },
  ]);
  stopPainel(painel);
});

const PRIVATE_MARKS = {
  prompt: 'SEGREDO-DO-PROMPT-71',
  agentPrompt: 'SEGREDO-DO-AGENTE-72',
  command: 'SEGREDO-DO-COMANDO-73',
  message: 'SEGREDO-DA-MENSAGEM-74',
  answer: 'SEGREDO-DA-RESPOSTA-75',
  path: 'SEGREDO-DO-CAMINHO-76',
  notification: 'SEGREDO-DO-AVISO-77',
};

function eventsFullOfSecrets() {
  const base = { session_id: 'sessao-segredos', transcript_path: `/home/${PRIVATE_MARKS.path}/t.jsonl`, cwd: `/home/${PRIVATE_MARKS.path}` };
  const persona = { agent_id: 'a0000000000000042', agent_type: 'estudio:motion-designer' };
  const reader = { agent_id: 'a0000000000000043', agent_type: 'estudio:critico-de-roteiro' };
  const note = (mark) => `chave sk-${mark} e senha ${mark}`;
  return [
    { ...base, hook_event_name: 'SessionStart' },
    { ...base, hook_event_name: 'UserPromptSubmit', prompt: note(PRIVATE_MARKS.prompt) },
    {
      ...base,
      hook_event_name: 'PreToolUse',
      tool_name: 'Agent',
      tool_use_id: 'toolu_a1',
      tool_input: { subagent_type: 'estudio:motion-designer', prompt: `Monte projetos/canal-teste/videos/video-um/plano.json. ${note(PRIVATE_MARKS.agentPrompt)}` },
    },
    { ...base, ...persona, hook_event_name: 'SubagentStart' },
    {
      ...base, ...persona, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_use_id: 'toolu_b1', tool_input: { command: `curl -H "Authorization: ${PRIVATE_MARKS.command}" https://exemplo.test` },
    },
    {
      ...base, ...persona, hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_use_id: 'toolu_b1', tool_input: { command: PRIVATE_MARKS.command }, tool_response: { stdout: PRIVATE_MARKS.command },
    },
    {
      ...base, hook_event_name: 'PermissionRequest', tool_name: 'AskUserQuestion', tool_input: { questions: [{ question: note(PRIVATE_MARKS.message) }] },
    },
    {
      ...base, hook_event_name: 'PostToolUse', tool_name: 'AskUserQuestion', tool_input: { answers: { 'qual?': PRIVATE_MARKS.answer } }, tool_response: { answers: { 'qual?': PRIVATE_MARKS.answer } },
    },
    { ...base, hook_event_name: 'Notification', notification_type: 'permission_prompt', message: note(PRIVATE_MARKS.notification) },
    {
      ...base, ...persona, hook_event_name: 'SubagentStop', last_assistant_message: note(PRIVATE_MARKS.message), background_tasks: [],
    },
    { ...base, hook_event_name: 'Stop', last_assistant_message: note(PRIVATE_MARKS.message), background_tasks: [] },
    { ...base, ...reader, hook_event_name: 'SubagentStart' },
    {
      ...base, ...reader, hook_event_name: 'PreToolUse', tool_name: 'Read', tool_use_id: 'toolu_c1', tool_input: { file_path: `/home/${PRIVATE_MARKS.path}/Meu Estúdio/projetos/canal-teste/videos/video-um/roteiro.md` },
    },
    {
      ...base, ...reader, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_use_id: 'toolu_c2', tool_input: { command: `npx remotion render src/index.ts V "projetos/canal-teste/videos/video-um/x.mp4" --token=${PRIVATE_MARKS.command}` },
    },
    { ...base, hook_event_name: 'SessionEnd' },
  ];
}

test('events whose prompt, command and message carry marked secrets leave none of them in the logs, the answers or the page', async () => {
  const { estudio, data, painel } = scene();
  reportAll(eventsFullOfSecrets(), { estudio, data });
  const state = await stateAt(painel.address);
  assert.deepEqual(state.personas.map(({ persona, project, video, status, work }) => ({ persona, project, video, status, work })), [
    { persona: 'critico-de-roteiro', project: 'canal-teste', video: 'video-um', status: 'cut-off', work: 'rendering' },
    { persona: 'motion-designer', project: 'canal-teste', video: 'video-um', status: 'finished', work: 'working' },
  ]);
  const everything = [
    ...filesUnder(path.join(data, 'painel')).filter((file) => !file.endsWith('painel.json')).map((file) => fs.readFileSync(file, 'utf8')),
    JSON.stringify(state),
    (await request(painel.address, '')).body,
    (await request(painel.address, 'painel.js')).body,
  ].join('\n');
  assert.ok(everything.includes('video-um'));
  for (const mark of Object.values(PRIVATE_MARKS)) assert.equal(everything.includes(mark), false, mark);
  stopPainel(painel);
});

test('a request with no token, a wrong token or another origin is refused, and a read with the token is answered', async () => {
  const { painel } = scene();
  const { port, token, address } = painel;
  const root = `http://127.0.0.1:${port}/`;
  const refusals = [
    ['no token at all', root, ''],
    ['no token, the state route', `${root}estado`, ''],
    ['a wrong token', `${root}${'x'.repeat(token.length)}/estado`, ''],
    ['a shorter token', `${root}${token.slice(1)}/estado`, ''],
    ['the token as a prefix', `${root}${token}extra/estado`, ''],
    ['another site as origin', `${address}estado`, 'https://exemplo.test'],
    ['an opaque origin', `${address}estado`, 'null'],
    ['another port on the same host as origin', `${address}estado`, `http://127.0.0.1:${port + 1}`],
    ['the page, from another origin', address, 'https://exemplo.test'],
  ];
  for (const [what, url, origin] of refusals) {
    const answer = await request(url, '', { headers: origin ? { Origin: origin } : {} });
    assert.equal(answer.status, 403, what);
    assert.equal(answer.body.includes(token), false, what);
  }
  assert.equal((await request(address, 'estado', { host: 'exemplo.test' })).status, 403, 'a host that is not the loopback one');
  for (const method of ['POST', 'PUT', 'DELETE', 'HEAD']) assert.equal((await request(address, 'estado', { method })).status, 405, method);
  assert.equal((await request(address, 'estado')).status, 200, 'the token, no origin');
  assert.equal((await request(address, 'estado', { headers: { Origin: `http://127.0.0.1:${port}` } })).status, 200, 'its own origin');
  assert.equal((await request(address, 'estado', { headers: { Origin: `http://localhost:${port}` }, host: `localhost:${port}` })).status, 200, 'localhost');
  stopPainel(painel);
});

test('the server is not reachable beyond the loopback address, and answers the page and its two files to the token only', async () => {
  const { painel } = scene();
  const external = Object.values(os.networkInterfaces()).flat().find((entry) => entry.family === 'IPv4' && !entry.internal);
  if (external) {
    const reached = await new Promise((resolve) => {
      const socket = net.connect({ host: external.address, port: painel.port, timeout: 2000 });
      socket.on('connect', () => resolve(true));
      socket.on('error', () => resolve(false));
      socket.on('timeout', () => resolve(false));
    });
    assert.equal(reached, false, `reachable at ${external.address}`);
  }
  const page = await request(painel.address, '');
  assert.equal(page.status, 200);
  assert.match(page.headers['content-type'], /^text\/html/);
  assert.match(page.headers['content-security-policy'], /default-src 'none'/);
  assert.equal(page.headers['referrer-policy'], 'no-referrer');
  for (const file of ['painel.js', 'painel.css']) assert.equal((await request(painel.address, file)).status, 200, file);
  assert.equal((await request(`http://127.0.0.1:${painel.port}/`, `${painel.token}`)).status, 302);
  assert.equal((await request(painel.address, 'outro-arquivo')).status, 404);
  stopPainel(painel);
});

function followStream(painel) {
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

test('the stream sends the state to the page as the events arrive, without the page asking again', async () => {
  const { estudio, data, painel } = scene();
  const stream = followStream(painel);
  await stream.until((state) => state.personas.length === 0);
  const events = eventsOf('persona-in-background');
  const stopAt = events.findIndex((event) => event.hook_event_name === 'SubagentStop');
  reportAll(events.slice(0, stopAt), { estudio, data });
  const working = await stream.until((state) => state.personas.some((persona) => persona.status === 'working' && persona.video === VIDEO));
  assert.equal(working.personas[0].sentence, 'Lendo o roteiro para julgá-lo');
  reportAll(events.slice(stopAt), { estudio, data });
  await stream.until((state) => state.personas.some((persona) => persona.status === 'finished'));
  stream.close();
  stopPainel(painel);
});

test('the Painel stops on SIGTERM, takes its address away so the reporter leaves at once, and deletes its logs', async () => {
  const { estudio, data, painel } = scene();
  reportAll(eventsOf('persona-in-background'), { estudio, data });
  const folder = path.dirname(registryFileOf(data));
  assert.ok(fs.existsSync(path.join(folder, 'sessoes')));
  stopPainel(painel);
  const deadline = Date.now() + 5000;
  while (fs.existsSync(path.join(folder, 'painel.json')) && Date.now() < deadline) await new Promise((resolve) => { setTimeout(resolve, 50); });
  assert.deepEqual(fs.readdirSync(folder), []);
  reportAll(eventsOf('persona-in-background'), { estudio, data });
  assert.deepEqual(fs.readdirSync(folder), []);
  const again = openPainel(estudio, data);
  assert.equal(again.open, true);
  stopPainel(again);
});

test('a Painel whose server was killed leaves a stale address, and asking again starts a new server at a new address', async () => {
  const { estudio, data, painel } = scene();
  process.kill(painel.pid, 'SIGKILL');
  const again = openPainel(estudio, data);
  assert.equal(again.open, true);
  assert.notEqual(again.address, painel.address);
  assert.deepEqual((await stateAt(again.address)).personas, []);
  stopPainel(again);
});

test('every persona of the package shows under its own name, and an agent that is no persona of the studio shows as a helper', async () => {
  const { estudio, data, painel } = scene();
  const agents = fs.readdirSync(path.join(pluginRoot, 'agents')).map((file) => file.replace(/\.md$/, ''));
  assert.ok(agents.length >= 18);
  const start = eventsOf('persona-in-background').find((event) => event.hook_event_name === 'SubagentStart');
  const starting = [...agents.map((agent) => `estudio:${agent}`), 'general-purpose'].map((type, index) => ({ ...start, agent_id: `a${String(index).padStart(16, '0')}`, agent_type: type }));
  reportAll(starting, { estudio, data });
  const { personas } = await stateAt(painel.address);
  const names = personas.map((persona) => persona.name);
  assert.equal(new Set(names).size, names.length);
  assert.equal(personas.find((persona) => persona.persona === 'helper').name, 'Ajudante');
  assert.equal(personas.filter((persona) => persona.persona !== 'helper' && persona.name === 'Ajudante').length, 0);
  assert.deepEqual(personas.map((persona) => persona.persona).filter((persona) => persona !== 'helper').sort(), [...agents].sort());
  stopPainel(painel);
});

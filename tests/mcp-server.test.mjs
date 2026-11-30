import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serverFile = path.join(repoRoot, 'plugin', 'estudio', 'mcp', 'server.mjs');
const launcherFile = path.join(repoRoot, 'plugin', 'estudio', 'mcp', 'launch.sh');

const SERVICES = [
  { id: 'gemini', keyVariable: 'GEMINI_API_KEY', baseUrlVariable: 'ESTUDIO_GEMINI_BASE_URL', keyHeader: 'x-goog-api-key', path: '/v1beta/models', environment: {} },
  { id: 'google-tts', keyVariable: 'GOOGLE_TTS_API_KEY', baseUrlVariable: 'ESTUDIO_GOOGLE_TTS_BASE_URL', keyHeader: 'x-goog-api-key', path: '/v1/voices', environment: {} },
  { id: 'azure-speech', keyVariable: 'AZURE_SPEECH_KEY', baseUrlVariable: 'ESTUDIO_AZURE_SPEECH_BASE_URL', keyHeader: 'ocp-apim-subscription-key', path: '/cognitiveservices/voices/list', environment: { AZURE_SPEECH_REGION: 'brazilsouth' } },
  { id: 'elevenlabs', keyVariable: 'ELEVENLABS_API_KEY', baseUrlVariable: 'ESTUDIO_ELEVENLABS_BASE_URL', keyHeader: 'xi-api-key', path: '/v1/models', environment: {} },
];

const openServers = [];
const openProviders = [];
const temporaryFolders = [];
after(async () => {
  temporaryFolders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true }));
  await Promise.all(openServers.map((server) => server.stop()));
  openProviders.forEach((provider) => {
    provider.closeAllConnections();
    provider.close();
  });
});

function startServer(environment, command = process.execPath, args = [serverFile]) {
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

async function openSession(environment, ...launch) {
  const server = startServer(environment, ...launch);
  const handshake = await server.request('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'seam-4-test', version: '0.0.0' },
  });
  server.notify('notifications/initialized');
  return { server, handshake };
}

async function callTool(server, name, args) {
  const answer = await server.request('tools/call', { name, arguments: args });
  return answer.result;
}

const keyTestOf = (result) => JSON.parse(result.content[0].text);

async function startProvider(respond) {
  const requests = [];
  const provider = http.createServer((request, response) => {
    requests.push({ method: request.method, url: request.url, headers: request.headers });
    respond(request, response);
  });
  await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve));
  openProviders.push(provider);
  return { requests, url: `http://127.0.0.1:${provider.address().port}` };
}

function providerAccepting(service, goodKey) {
  return startProvider((request, response) => {
    const received = request.headers[service.keyHeader];
    const pathOk = new URL(request.url, 'http://fake').pathname === service.path;
    response.writeHead(pathOk && received === goodKey ? 200 : 401, { 'content-type': 'application/json' });
    response.end(JSON.stringify(pathOk && received === goodKey ? { models: [] } : { error: `rejected key ${received}` }));
  });
}

function environmentFor(service, key, providerUrl) {
  return { ...service.environment, [service.keyVariable]: key, [service.baseUrlVariable]: providerUrl };
}

for (const service of SERVICES) {
  test(`${service.id}: a key the provider accepts passes the key test`, async () => {
    const provider = await providerAccepting(service, 'good-key-123');
    const { server } = await openSession(environmentFor(service, 'good-key-123', provider.url));

    const outcome = keyTestOf(await callTool(server, 'test_key', { service: service.id }));

    assert.equal(outcome.service, service.id);
    assert.equal(outcome.ok, true);
    assert.equal(outcome.reason, 'works');
    assert.ok(outcome.message.length > 0);
    assert.equal(provider.requests.length, 1);
    assert.equal(provider.requests[0].headers[service.keyHeader], 'good-key-123');
  });
}

const SECRET = 'sk-never-leak-THIS-0123456789';

for (const service of SERVICES) {
  test(`${service.id}: a key the provider rejects fails the key test and the provider's echo of it never reaches the output`, async () => {
    const provider = await providerAccepting(service, 'some-other-key');
    const { server } = await openSession(environmentFor(service, SECRET, provider.url));

    const outcome = keyTestOf(await callTool(server, 'test_key', { service: service.id }));
    const listed = await server.request('tools/list', {});
    await server.stop();

    assert.equal(outcome.ok, false);
    assert.equal(outcome.reason, 'rejected');
    assert.equal(outcome.status, 401);
    assert.ok(outcome.message.length > 0);
    const { stdout, stderr } = server.output();
    assert.ok(provider.requests[0].headers[service.keyHeader] === SECRET, 'the provider did receive the key');
    assert.ok(!stdout.includes(SECRET), 'no protocol message carries the key');
    assert.equal(stderr, '');
    assert.ok(!JSON.stringify(listed).includes(SECRET));
  });

  test(`${service.id}: a key the provider accepts is never in the output either`, async () => {
    const provider = await providerAccepting(service, SECRET);
    const { server, handshake } = await openSession(environmentFor(service, SECRET, provider.url));

    await callTool(server, 'test_key', { service: service.id });
    await server.stop();

    assert.ok(!server.output().stdout.includes(SECRET));
    assert.ok(!JSON.stringify(handshake).includes(SECRET));
    assert.equal(server.output().stderr, '');
  });

  test(`${service.id}: with no key set the key test says so and calls nobody`, async () => {
    const provider = await providerAccepting(service, 'unused');
    const { [service.keyVariable]: _omitted, ...withoutKey } = environmentFor(service, 'unused', provider.url);
    const { server } = await openSession(withoutKey);

    const outcome = keyTestOf(await callTool(server, 'test_key', { service: service.id }));

    assert.equal(outcome.ok, false);
    assert.equal(outcome.reason, 'missing');
    assert.equal(provider.requests.length, 0);
  });
}

test('a key pasted with spaces or a newline around it is tested without them', async () => {
  const [gemini] = SERVICES;
  const provider = await providerAccepting(gemini, 'good-key-123');
  const { server } = await openSession(environmentFor(gemini, '  good-key-123\n', provider.url));

  const outcome = keyTestOf(await callTool(server, 'test_key', { service: 'gemini' }));

  assert.equal(outcome.ok, true);
});

test('a key made only of spaces counts as not set', async () => {
  const [gemini] = SERVICES;
  const provider = await providerAccepting(gemini, 'unused');
  const { server } = await openSession(environmentFor(gemini, '   ', provider.url));

  const outcome = keyTestOf(await callTool(server, 'test_key', { service: 'gemini' }));

  assert.equal(outcome.reason, 'missing');
  assert.equal(provider.requests.length, 0);
});

test('a provider that answers with a server error leaves the key unconfirmed, not rejected', async () => {
  const [gemini] = SERVICES;
  const provider = await startProvider((_request, response) => { response.writeHead(503).end(); });
  const { server } = await openSession(environmentFor(gemini, SECRET, provider.url));

  const outcome = keyTestOf(await callTool(server, 'test_key', { service: 'gemini' }));

  assert.equal(outcome.ok, false);
  assert.equal(outcome.reason, 'unexpected');
  assert.equal(outcome.status, 503);
});

test('a provider nobody listens at is reported unreachable, naming the host', async () => {
  const [gemini] = SERVICES;
  const closed = await startProvider(() => {});
  const closedUrl = closed.url;
  openProviders.at(-1).closeAllConnections();
  openProviders.at(-1).close();
  await new Promise((resolve) => setTimeout(resolve, 50));
  const { server } = await openSession(environmentFor(gemini, SECRET, closedUrl));

  const outcome = keyTestOf(await callTool(server, 'test_key', { service: 'gemini' }));

  assert.equal(outcome.ok, false);
  assert.equal(outcome.reason, 'unreachable');
  assert.ok(outcome.message.includes(new URL(closedUrl).host));
  assert.ok(!server.output().stdout.includes(SECRET));
});

test('a provider that never answers is reported unreachable once the request timeout passes', async () => {
  const [gemini] = SERVICES;
  const provider = await startProvider(() => {});
  const { server } = await openSession({ ...environmentFor(gemini, SECRET, provider.url), ESTUDIO_REQUEST_TIMEOUT_MS: '200' });

  const outcome = keyTestOf(await callTool(server, 'test_key', { service: 'gemini' }));

  assert.equal(outcome.reason, 'unreachable');
});

test('Azure Speech without a region says so and calls nobody', async () => {
  const { server } = await openSession({ AZURE_SPEECH_KEY: SECRET });

  const outcome = keyTestOf(await callTool(server, 'test_key', { service: 'azure-speech' }));

  assert.equal(outcome.ok, false);
  assert.equal(outcome.reason, 'missing');
  assert.match(outcome.message, /region/i);
});

test('an Azure Speech region that is not a region name never becomes part of an address the key is sent to', async () => {
  const { server } = await openSession({ AZURE_SPEECH_KEY: SECRET, AZURE_SPEECH_REGION: 'attacker.example/x#' });

  const outcome = keyTestOf(await callTool(server, 'test_key', { service: 'azure-speech' }));

  assert.equal(outcome.reason, 'missing');
  assert.ok(!server.output().stdout.includes('attacker'));
});

test('the handshake names the server, offers tools and answers in the protocol version the client asked for', async () => {
  const { handshake } = await openSession({});

  assert.equal(handshake.result.protocolVersion, '2025-06-18');
  assert.deepEqual(handshake.result.capabilities, { tools: {} });
  assert.equal(handshake.result.serverInfo.name, 'estudio-services');
  assert.match(handshake.result.serverInfo.version, /^\d+\.\d+\.\d+$/);
});

test('a client asking for a protocol version the server does not know is answered with one it knows', async () => {
  const server = startServer({});
  const answer = await server.request('initialize', { protocolVersion: '1999-01-01', capabilities: {}, clientInfo: { name: 'old', version: '0' } });

  assert.equal(answer.result.protocolVersion, '2025-11-25');
});

test('the tool list holds the key test, which takes one of the four services', async () => {
  const { server } = await openSession({});

  const { result } = await server.request('tools/list', {});

  assert.deepEqual(result.tools.map((tool) => tool.name), ['test_key']);
  assert.deepEqual(result.tools[0].inputSchema.properties.service.enum, SERVICES.map((service) => service.id));
});

test('a key test for a service nobody offers is a tool error that calls nobody', async () => {
  const { server } = await openSession({});

  const result = await callTool(server, 'test_key', { service: 'made-up' });

  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /gemini/);
});

test('an unknown tool, an unknown method and a broken line each get a protocol error and the server keeps answering', async () => {
  const { server } = await openSession({});

  const unknownTool = await server.request('tools/call', { name: 'made_up', arguments: {} });
  const unknownMethod = await server.request('made/up', {});
  const broken = await server.requestRaw('{not json');
  const ping = await server.request('ping', {});

  assert.equal(unknownTool.error.code, -32602);
  assert.equal(unknownMethod.error.code, -32601);
  assert.equal(broken.error.code, -32700);
  assert.deepEqual(ping.result, {});
});

test('the server ends by itself when the client closes its input', async () => {
  const { server } = await openSession({});

  await server.stop();

  assert.equal(server.output().stderr, '');
});

function computerWithoutNode() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-launch-'));
  temporaryFolders.push(folder);
  const utilities = path.join(folder, 'utilities');
  fs.mkdirSync(utilities);
  fs.symlinkSync(spawnSync('which', ['uname'], { encoding: 'utf8' }).stdout.trim(), path.join(utilities, 'uname'));
  const dataFolder = path.join(folder, 'plugin-data');
  fs.mkdirSync(dataFolder);
  return { utilities, dataFolder };
}

test('the launcher starts the server on the portable Node of the plugin data folder when the computer has no Node', async () => {
  const { utilities, dataFolder } = computerWithoutNode();
  fs.mkdirSync(path.join(dataFolder, 'runtime', 'node', 'bin'), { recursive: true });
  fs.symlinkSync(process.execPath, path.join(dataFolder, 'runtime', 'node', 'bin', 'node'));

  const { handshake } = await openSession({ PATH: utilities, CLAUDE_PLUGIN_DATA: dataFolder }, '/bin/sh', [launcherFile]);

  assert.equal(handshake.result.serverInfo.name, 'estudio-services');
});

test('the launcher uses the computer\'s own Node when the plugin data folder has none', async () => {
  const { dataFolder } = computerWithoutNode();

  const { handshake } = await openSession({ CLAUDE_PLUGIN_DATA: dataFolder, PATH: `${path.dirname(process.execPath)}:${process.env.PATH}` }, '/bin/sh', [launcherFile]);

  assert.equal(handshake.result.serverInfo.name, 'estudio-services');
});

test('the launcher without any Node says so on the error stream, leaves the protocol stream empty and exits with an error', () => {
  const { utilities, dataFolder } = computerWithoutNode();

  const run = spawnSync('/bin/sh', [launcherFile], { env: { PATH: utilities, CLAUDE_PLUGIN_DATA: dataFolder }, encoding: 'utf8' });

  assert.equal(run.status, 1);
  assert.equal(run.stdout, '');
  assert.match(run.stderr, /Node/);
});

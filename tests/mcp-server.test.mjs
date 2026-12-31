import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  asInstalled, callTool, manifestFile, openSession, placePortableNode, serverFile, startProvider, startServer,
} from './support/mcp-session.mjs';
import { SERVICE_ACCESS, environmentOf } from './support/service-access.mjs';

const KEY_TEST_PATHS = { gemini: '/v1beta/models', 'google-tts': '/v1/voices', 'azure-speech': '/cognitiveservices/voices/list', elevenlabs: '/v1/models' };
const SERVICES = Object.entries(SERVICE_ACCESS).map(([id, access]) => ({ id, ...access, path: KEY_TEST_PATHS[id] }));

const temporaryFolders = [];
after(() => {
  temporaryFolders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true }));
});

const keyTestOf = (result) => JSON.parse(result.content[0].text);

function providerAccepting(service, goodKey) {
  return startProvider((request, response) => {
    const received = request.headers[service.keyHeader];
    const pathOk = new URL(request.url, 'http://fake').pathname === service.path;
    response.writeHead(pathOk && received === goodKey ? 200 : 401, { 'content-type': 'application/json' });
    response.end(JSON.stringify(pathOk && received === goodKey ? { models: [] } : { error: `rejected key ${received}` }));
  });
}

for (const service of SERVICES) {
  test(`${service.id}: a key the provider accepts passes the key test`, async () => {
    const provider = await providerAccepting(service, 'good-key-123');
    const { server } = await openSession(environmentOf(service, 'good-key-123', provider.url));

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
    const { server } = await openSession(environmentOf(service, SECRET, provider.url));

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
    const { server, handshake } = await openSession(environmentOf(service, SECRET, provider.url));

    await callTool(server, 'test_key', { service: service.id });
    await server.stop();

    assert.ok(!server.output().stdout.includes(SECRET));
    assert.ok(!JSON.stringify(handshake).includes(SECRET));
    assert.equal(server.output().stderr, '');
  });

  test(`${service.id}: with no key set the key test says so and calls nobody`, async () => {
    const provider = await providerAccepting(service, 'unused');
    const { [service.keyVariable]: _omitted, ...withoutKey } = environmentOf(service, 'unused', provider.url);
    const { server } = await openSession(withoutKey);

    const outcome = keyTestOf(await callTool(server, 'test_key', { service: service.id }));

    assert.equal(outcome.ok, false);
    assert.equal(outcome.reason, 'missing');
    assert.equal(provider.requests.length, 0);
  });
}

const registeredIn = (result) => Object.fromEntries(JSON.parse(result.content[0].text).services.map(({ service, registered }) => [service, registered]));

test('the key status says which services have a key, calls none of them and never shows a key', async () => {
  const [gemini] = SERVICES;
  const provider = await providerAccepting(gemini, SECRET);
  const { server } = await openSession(environmentOf(gemini, SECRET, provider.url));

  const result = await callTool(server, 'key_status', {});
  await server.stop();

  assert.deepEqual(registeredIn(result), { gemini: true, 'google-tts': false, 'azure-speech': false, elevenlabs: false });
  assert.equal(provider.requests.length, 0);
  assert.ok(!server.output().stdout.includes(SECRET));
});

test('the key status of a computer with no key says so for every service', async () => {
  const { server } = await openSession({ GEMINI_API_KEY: '   ' });
  assert.deepEqual(registeredIn(await callTool(server, 'key_status', {})), { gemini: false, 'google-tts': false, 'azure-speech': false, elevenlabs: false });
});

test('an Azure Speech key with no region is not registered, and the key status says what it lacks', async () => {
  const { server } = await openSession({ AZURE_SPEECH_KEY: SECRET });
  const { services } = JSON.parse((await callTool(server, 'key_status', {})).content[0].text);
  const azure = services.find(({ service }) => service === 'azure-speech');
  assert.deepEqual([azure.registered, azure.lacks], [false, 'region']);
});

test('a key pasted with spaces or a newline around it is tested without them', async () => {
  const [gemini] = SERVICES;
  const provider = await providerAccepting(gemini, 'good-key-123');
  const { server } = await openSession(environmentOf(gemini, '  good-key-123\n', provider.url));

  const outcome = keyTestOf(await callTool(server, 'test_key', { service: 'gemini' }));

  assert.equal(outcome.ok, true);
});

test('a key made only of spaces counts as not set', async () => {
  const [gemini] = SERVICES;
  const provider = await providerAccepting(gemini, 'unused');
  const { server } = await openSession(environmentOf(gemini, '   ', provider.url));

  const outcome = keyTestOf(await callTool(server, 'test_key', { service: 'gemini' }));

  assert.equal(outcome.reason, 'missing');
  assert.equal(provider.requests.length, 0);
});

test('a provider that answers with a server error leaves the key unconfirmed, not rejected', async () => {
  const [gemini] = SERVICES;
  const provider = await startProvider((_request, response) => { response.writeHead(503).end(); });
  const { server } = await openSession(environmentOf(gemini, SECRET, provider.url));

  const outcome = keyTestOf(await callTool(server, 'test_key', { service: 'gemini' }));

  assert.equal(outcome.ok, false);
  assert.equal(outcome.reason, 'unexpected');
  assert.equal(outcome.status, 503);
});

test('a provider nobody listens at is reported unreachable, naming the host', async () => {
  const [gemini] = SERVICES;
  const closed = await startProvider(() => {});
  const closedUrl = closed.url;
  await closed.close();
  const { server } = await openSession(environmentOf(gemini, SECRET, closedUrl));

  const outcome = keyTestOf(await callTool(server, 'test_key', { service: 'gemini' }));

  assert.equal(outcome.ok, false);
  assert.equal(outcome.reason, 'unreachable');
  assert.ok(outcome.message.includes(new URL(closedUrl).host));
  assert.ok(!server.output().stdout.includes(SECRET));
});

test('a provider that never answers is reported unreachable once the request timeout passes', async () => {
  const [gemini] = SERVICES;
  const provider = await startProvider(() => {});
  const { server } = await openSession({ ...environmentOf(gemini, SECRET, provider.url), ESTUDIO_REQUEST_TIMEOUT_MS: '200' });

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

test('the tool list holds the key status, the key test, the check before spending, the narration, the image, the thumbnails, the video review, the archive search start, poll and conclude and the five YouTube tools, the key test taking the four services and the narration those four and the free voice', async () => {
  const { server } = await openSession({});

  const { result } = await server.request('tools/list', {});

  const [, keyTest, , narration] = result.tools;
  assert.deepEqual(result.tools.map((tool) => tool.name), ['key_status', 'test_key', 'check_before_spending', 'narrate', 'generate_image', 'generate_thumbnails', 'review_video', 'judge_as_viewer', 'start_archive_search', 'poll_archive_search', 'conclude_archive_search', 'youtube_status', 'youtube_connect_start', 'youtube_connect_wait', 'youtube_read_numbers', 'youtube_read_retention', 'youtube_reach_switch_on', 'youtube_read_reach', 'youtube_disconnect']);
  assert.deepEqual(keyTest.inputSchema.properties.service.enum, SERVICES.map((service) => service.id));
  assert.deepEqual([...narration.inputSchema.properties.provider.enum].sort(), [...SERVICES.map((service) => service.id), 'kokoro'].sort());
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
  const dataFolder = path.join(folder, 'plugin-data');
  fs.mkdirSync(dataFolder);
  return { utilities, dataFolder };
}

function declaredLaunch(dataFolder) {
  const { command, args } = JSON.parse(fs.readFileSync(manifestFile, 'utf8')).mcpServers.services;
  const substitute = (text) => asInstalled(text, dataFolder);
  return [substitute(command), args.map(substitute)];
}

test('the declared command starts the server on the portable Node of the plugin data folder, with no shell and no Node on the PATH', async () => {
  const { utilities, dataFolder } = computerWithoutNode();
  placePortableNode(dataFolder);

  const { handshake } = await openSession({ PATH: utilities, CLAUDE_PLUGIN_DATA: dataFolder }, ...declaredLaunch(dataFolder));

  assert.equal(handshake.result.serverInfo.name, 'estudio-services');
});

test('the declared command names the portable Node and no shell, so it does not depend on sh or node being on the PATH', () => {
  const [command, args] = declaredLaunch('/data');

  assert.equal(command, '/data/runtime/node/bin/node');
  assert.deepEqual(args, [serverFile]);
});

const progressOf = (server, token) => server.output().stdout.split('\n').filter(Boolean).map((line) => JSON.parse(line))
  .filter((message) => message.method === 'notifications/progress' && message.params?.progressToken === token);

test('a long tool call tells a client that asked for progress it is still working, so the client does not give up on it', async () => {
  const service = SERVICES[0];
  const slow = await startProvider((request, response) => {
    setTimeout(() => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ models: [] }));
    }, 600);
  });
  const { server } = await openSession({ ...environmentOf(service, 'good-key-123', slow.url), ESTUDIO_PROGRESS_INTERVAL_MS: '100' });

  const asked = await server.request('tools/call', { name: 'test_key', arguments: { service: service.id }, _meta: { progressToken: 'revisao-longa' } });
  const settled = progressOf(server, 'revisao-longa').length;
  await new Promise((resolve) => { setTimeout(resolve, 300); });

  assert.equal(keyTestOf(asked.result).ok, true);
  assert.ok(settled >= 3, `only ${settled} progress notifications in 600 ms`);
  assert.deepEqual(progressOf(server, 'revisao-longa').map(({ params }) => params.progress), Array.from({ length: settled }, (_, index) => index + 1), 'progress kept coming after the answer');
  await server.request('tools/call', { name: 'test_key', arguments: { service: service.id } });
  assert.equal(server.output().stdout.split('\n').filter((line) => line.includes('notifications/progress')).length, settled, 'a call that asked for no progress got some');
});

test('the Estúdio\'s local server asks Claude Code to wait two hours for a call, longer than agy\'s longest review', () => {
  const { mcpServers } = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  assert.equal(mcpServers.services.timeout, 7200000);
});

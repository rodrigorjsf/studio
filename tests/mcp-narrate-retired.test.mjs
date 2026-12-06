import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { callTool, openSession } from './support/mcp-session.mjs';
import { KOKORO_VOICE, installKokoroVoice } from './support/kokoro-voice.mjs';
import { PIPER_KIT_VOICE } from './support/narrado.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const PIPER_VOICE_NAME = 'pt_BR-cadu-medium';
const LOCKED_RECORD = { schemaVersion: 1, aprovadoEm: '2026-11-30T12:00:00.000Z', voz: PIPER_KIT_VOICE };

async function narrateWithPiper(args = {}, environment = {}) {
  const { server } = await openSession(environment);
  const folder = newTemporaryFolder('estudio-video-');
  const result = await callTool(server, 'narrate', {
    provider: 'piper', voice: PIPER_VOICE_NAME, text: 'Olá, mundo.', folder, ...args,
  });
  return { result, folder };
}

test('narrate refuses piper as retired, names the voice step and the free voice, and writes nothing', async () => {
  const { result, folder } = await narrateWithPiper();

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.reason, 'retired');
  assert.match(result.content[0].text, /voice step/);
  assert.match(result.content[0].text, /kokoro/);
  assert.match(result.content[0].text, /pm_alex/);
  assert.deepEqual(fs.readdirSync(folder), []);
});

test('the refusal holds with the free voice installed, with a key set and in a folder whose Narração is locked, and nothing runs', async () => {
  const installation = installKokoroVoice();
  const folder = newTemporaryFolder('estudio-video-');
  fs.writeFileSync(path.join(folder, 'narracao.json'), JSON.stringify(LOCKED_RECORD));
  const { server } = await openSession({ ...installation.environment, GEMINI_API_KEY: 'sk-retired-0123456789' });

  const result = await callTool(server, 'narrate', {
    provider: 'piper', voice: PIPER_VOICE_NAME, text: 'Olá, mundo.', folder,
  });

  assert.equal(result.structuredContent.reason, 'retired');
  assert.deepEqual(installation.records(), []);
  assert.deepEqual(fs.readdirSync(folder), ['narracao.json']);
});

test('the retired provider is refused whatever else the call says', async () => {
  const { result } = await narrateWithPiper({ voice: 'qualquer', text: '', folder: 'not-absolute' });

  assert.equal(result.structuredContent.reason, 'retired');
});

test('the narration tool no longer offers piper, and still offers the free voice', async () => {
  const { server } = await openSession({});

  const { result } = await server.request('tools/list', {});

  const narration = result.tools.find((tool) => tool.name === 'narrate');
  assert.equal(narration.inputSchema.properties.provider.enum.includes('piper'), false);
  assert.ok(narration.inputSchema.properties.provider.enum.includes('kokoro'));
  assert.ok(!narration.description.includes('piper'));
  assert.ok(!narration.inputSchema.properties.voice.description.includes('pt_BR-cadu-medium'));
  assert.ok(narration.inputSchema.properties.voice.description.includes(KOKORO_VOICE));
});

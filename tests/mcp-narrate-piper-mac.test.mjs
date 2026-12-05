import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { callTool, openSession, serverFile } from './support/mcp-session.mjs';
import { readWavFile } from './support/fake-voices.mjs';
import {
  OFFLINE_TONE_HERTZ, OFFLINE_VOICE, frequencyOf, installOfflineVoice, newTemporaryFolder,
} from './support/offline-voice.mjs';

const SAMPLE_RATE = 24000;
const SHORT_SCRIPT = 'Olá, mundo.';
const KEY = 'sk-piper-mac-NEVER-LEAK-0123456789';
const pretendMac = fileURLToPath(new URL('./support/pretend-mac.mjs', import.meta.url));
const onAMac = [process.execPath, ['--import', pretendMac, serverFile]];

const narrationOf = (result) => JSON.parse(result.content[0].text);

async function narrateWithPiperOnAMac(installation, extraEnvironment = {}) {
  const { server } = await openSession({ ...installation.environment, ...extraEnvironment }, ...onAMac);
  const folder = newTemporaryFolder('estudio-video-');
  const result = await callTool(server, 'narrate', {
    provider: 'piper', voice: OFFLINE_VOICE, text: SHORT_SCRIPT, folder,
  });
  return { result, folder };
}

test('on a Mac, which keeps Piper until the free voice is proven there, narrate speaks with piper into one 24 kHz mono file at no cost', async () => {
  const installation = installOfflineVoice();

  const { result, folder } = await narrateWithPiperOnAMac(installation);

  assert.notEqual(result.isError, true, JSON.stringify(result));
  const narration = narrationOf(result);
  assert.equal(narration.provider, 'piper');
  assert.equal(narration.voice, OFFLINE_VOICE);
  assert.equal(narration.cost.usd, 0);
  const audio = readWavFile(fs.readFileSync(narration.path));
  assert.deepEqual({ channels: audio.channels, sampleRate: audio.sampleRate }, { channels: 1, sampleRate: SAMPLE_RATE });
  assert.ok(Math.abs(frequencyOf(audio.samples, SAMPLE_RATE) - OFFLINE_TONE_HERTZ) < 5);
  assert.deepEqual(fs.readdirSync(folder), ['narracao.wav']);
  const [run] = installation.runs();
  assert.deepEqual(run.heard, [SHORT_SCRIPT]);
  assert.equal(run.args[run.args.indexOf('-m') + 1], path.join(installation.data, 'modelos', 'voz', OFFLINE_VOICE, `${OFFLINE_VOICE}.onnx`));
});

test('on a Mac no key reaches the Piper engine, even when keys are set', async () => {
  const installation = installOfflineVoice();

  const { result } = await narrateWithPiperOnAMac(installation, { GEMINI_API_KEY: KEY, AZURE_SPEECH_KEY: KEY });

  assert.notEqual(result.isError, true);
  installation.runs().forEach((run) => assert.deepEqual(run.environment.filter((name) => /KEY/.test(name)), []));
});

test('on a Mac without the Piper engine the call is refused as missing and names the voz step', async () => {
  const installation = installOfflineVoice({ engine: false });

  const { result, folder } = await narrateWithPiperOnAMac(installation);

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.reason, 'missing');
  assert.match(result.content[0].text, /\bvoz\b/);
  assert.deepEqual(fs.readdirSync(folder), []);
});

test('on a Mac the narration tool offers piper beside the free voice', async () => {
  const { server } = await openSession({}, ...onAMac);

  const { result } = await server.request('tools/list', {});

  const narration = result.tools.find((tool) => tool.name === 'narrate');
  assert.ok(narration.inputSchema.properties.provider.enum.includes('piper'));
  assert.ok(narration.inputSchema.properties.provider.enum.includes('kokoro'));
});

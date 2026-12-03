import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { callTool, openSession } from './support/mcp-session.mjs';
import { readWavFile, scriptOf } from './support/fake-voices.mjs';
import {
  OFFLINE_TONE_HERTZ, OFFLINE_VOICE, frequencyOf, installOfflineVoice, newTemporaryFolder,
} from './support/offline-voice.mjs';
import {
  longSentence, pastaDoVideo, plannedStretches, unpunctuatedParagraph,
} from './support/narracao.mjs';

const SAMPLE_RATE = 24000;
const OFFLINE_CHUNK_CHARACTERS = 2500;
const SHORT_SCRIPT = 'Olá, mundo.';
const KEY = 'sk-offline-NEVER-LEAK-0123456789';

const narrationOf = (result) => JSON.parse(result.content[0].text);

async function narrateOffline(installation, args = {}, extraEnvironment = {}) {
  const { server } = await openSession({ ...installation.environment, ...extraEnvironment });
  const folder = newTemporaryFolder('estudio-video-');
  const result = await callTool(server, 'narrate', {
    provider: 'piper', voice: OFFLINE_VOICE, text: SHORT_SCRIPT, folder, ...args,
  });
  return { result, folder, server };
}

for (const [name, text] of [
  ['a sentence of 4000 characters', longSentence(4000)],
  ['a paragraph of 5000 characters without punctuation', unpunctuatedParagraph(5000)],
]) {
  test(`the offline voice narrates ${name}, planned as several stretches, with one engine run for each`, async () => {
    const installation = installOfflineVoice();
    const { dir, trechos } = plannedStretches(text);
    const { server } = await openSession(installation.environment);

    const results = [];
    for (const { arquivo, texto } of trechos) {
      results.push(await callTool(server, 'narrate', {
        provider: 'piper', voice: OFFLINE_VOICE, text: texto, folder: path.join(pastaDoVideo(dir), path.dirname(arquivo)), fileName: path.basename(arquivo),
      }));
    }

    assert.ok(trechos.length > 1);
    assert.deepEqual(installation.runs().map(({ heard }) => heard), trechos.map(({ texto }) => [texto]));
    for (const result of results) assert.equal(narrationOf(result).chunks, 1);
  });
}

test('the offline voice narrates a short text into one 24 kHz mono file with no key and no network', async () => {
  const installation = installOfflineVoice();

  const { result, folder } = await narrateOffline(installation);

  const narration = narrationOf(result);
  assert.notEqual(result.isError, true);
  assert.equal(narration.path, path.join(folder, 'narracao.wav'));
  const audio = readWavFile(fs.readFileSync(narration.path));
  assert.deepEqual({ channels: audio.channels, sampleRate: audio.sampleRate, bitsPerSample: audio.bitsPerSample }, { channels: 1, sampleRate: SAMPLE_RATE, bitsPerSample: 16 });
  assert.ok(Math.abs(audio.samples.length - SAMPLE_RATE) <= 2, `${audio.samples.length} samples for one second`);
  assert.equal(narration.provider, 'piper');
  assert.equal(narration.voice, OFFLINE_VOICE);
  assert.equal(narration.chunks, 1);
  assert.equal(narration.characters, SHORT_SCRIPT.length);
  assert.equal('timings' in narration, false);
  assert.deepEqual(fs.readdirSync(folder), ['narracao.wav']);
});

test('the engine is given the installed voice and exactly the text, and nothing else is written for it', async () => {
  const installation = installOfflineVoice();

  await narrateOffline(installation);

  const [run] = installation.runs();
  assert.equal(installation.runs().length, 1);
  assert.deepEqual(run.heard, [SHORT_SCRIPT]);
  const model = run.args[run.args.indexOf('-m') + 1];
  assert.equal(model, path.join(installation.data, 'modelos', 'voz', OFFLINE_VOICE, `${OFFLINE_VOICE}.onnx`));
  assert.ok(run.args.includes('--output-raw'));
});

test('the call costs nothing and says why', async () => {
  const { result } = await narrateOffline(installOfflineVoice());

  const { cost } = narrationOf(result);
  assert.equal(cost.usd, 0);
  assert.equal(cost.currency, 'USD');
  assert.match(cost.priceDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(cost.basis, /this computer/);
});

test('a voice recorded at 22.05 kHz keeps its pitch and its length when brought to 24 kHz', async () => {
  const installation = installOfflineVoice();

  const { result } = await narrateOffline(installation, { text: 'Um.\nDois.\nTrês.' });

  const audio = readWavFile(fs.readFileSync(narrationOf(result).path));
  const seconds = audio.samples.length / SAMPLE_RATE;
  assert.ok(Math.abs(seconds - 3) < 0.005, `${seconds} seconds for three`);
  const middle = audio.samples.subarray(SAMPLE_RATE, 2 * SAMPLE_RATE);
  assert.ok(Math.abs(frequencyOf(middle, SAMPLE_RATE) - OFFLINE_TONE_HERTZ) < 1, `${frequencyOf(middle, SAMPLE_RATE)} Hz`);
  const peak = middle.reduce((largest, sample) => Math.max(largest, Math.abs(sample)), 0);
  assert.ok(peak > 11800 && peak < 12300, `a peak of ${peak}`);
});

test('a voice already at 24 kHz is written as it came, sample for sample', async () => {
  const installation = installOfflineVoice({ sampleRate: SAMPLE_RATE });

  const { result } = await narrateOffline(installation);

  const audio = readWavFile(fs.readFileSync(narrationOf(result).path));
  assert.equal(audio.sampleRate, SAMPLE_RATE);
  assert.equal(audio.samples.length, SAMPLE_RATE);
});

test('a script too long for one run is split at sentence boundaries within the limit and joined into one file', async () => {
  const installation = installOfflineVoice();
  const script = scriptOf(300);

  const { result } = await narrateOffline(installation, { text: script });

  const narration = narrationOf(result);
  const heard = installation.runs().flatMap((run) => run.heard);
  assert.notEqual(result.isError, true);
  assert.ok(narration.chunks >= 2);
  assert.equal(heard.length, narration.chunks);
  heard.forEach((text) => assert.ok([...text].length <= OFFLINE_CHUNK_CHARACTERS, `a part of ${[...text].length} characters`));
  heard.forEach((text) => assert.match(text, /^Frase \d{4} .*testes\.$/));
  assert.equal(heard.join(' '), script);
  const audio = readWavFile(fs.readFileSync(narration.path));
  assert.ok(Math.abs(audio.samples.length - narration.chunks * SAMPLE_RATE) <= narration.chunks * 2);
  assert.equal(narration.durationSeconds, Math.round((audio.samples.length / SAMPLE_RATE) * 1000) / 1000);
});

test('with the voice not installed the call is refused as missing and names the preparation step', async () => {
  const installation = installOfflineVoice({ voice: null });

  const { result, folder } = await narrateOffline(installation);

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.reason, 'missing');
  assert.match(result.content[0].text, /instalar/);
  assert.match(result.content[0].text, /\bvoz\b/);
  assert.deepEqual(fs.readdirSync(folder), []);
  assert.deepEqual(installation.runs(), []);
});

test('with the engine not installed the call is refused as missing and names the preparation step', async () => {
  const installation = installOfflineVoice({ engine: false });

  const { result, folder } = await narrateOffline(installation);

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.reason, 'missing');
  assert.match(result.content[0].text, /\bvoz\b/);
  assert.deepEqual(fs.readdirSync(folder), []);
});

test('with no plugin data folder at all the call is refused as missing', async () => {
  const { server } = await openSession({});
  const folder = newTemporaryFolder('estudio-video-');

  const result = await callTool(server, 'narrate', { provider: 'piper', voice: OFFLINE_VOICE, text: SHORT_SCRIPT, folder });

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.reason, 'missing');
});

for (const voice of ['../../etc/passwd', 'pt_BR-cadu-medium/../x', 'pt BR', '']) {
  test(`the voice name ${JSON.stringify(voice)} is refused as invalid and the engine never runs`, async () => {
    const installation = installOfflineVoice();

    const { result, folder } = await narrateOffline(installation, { voice });

    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.reason, 'invalid');
    assert.deepEqual(installation.runs(), []);
    assert.deepEqual(fs.readdirSync(folder), []);
  });
}

test('an engine that fails is refused with a plain message that holds nothing of its own output', async () => {
  const installation = installOfflineVoice();

  const { result, folder } = await narrateOffline(installation, {}, { STAND_IN_FAILS: 'Traceback SECRET-TRACE' });

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.reason, 'unexpected');
  assert.ok(!JSON.stringify(result).includes('SECRET-TRACE'));
  assert.deepEqual(fs.readdirSync(folder), []);
});

test('an engine that does not answer in time is stopped and refused', async () => {
  const installation = installOfflineVoice();
  const engine = path.join(installation.data, 'runtime', 'python', 'bin', 'piper');
  fs.writeFileSync(engine, `#!${process.execPath}\nsetTimeout(() => {}, 60000);\nprocess.stdin.resume();\n`);

  const { result, folder } = await narrateOffline(installation, {}, { ESTUDIO_REQUEST_TIMEOUT_MS: '400' });

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.reason, 'unexpected');
  assert.match(result.content[0].text, /too long|did not answer/);
  assert.deepEqual(fs.readdirSync(folder), []);
});

test('a later part that fails reports what the finished parts used and writes nothing', async () => {
  const installation = installOfflineVoice();
  const engine = path.join(installation.data, 'runtime', 'python', 'bin', 'piper');
  const counter = path.join(installation.data, 'runs');
  fs.writeFileSync(engine, `#!${process.execPath}
const fs = require('node:fs');
fs.readFileSync(0);
const runs = fs.existsSync(${JSON.stringify(counter)}) ? Number(fs.readFileSync(${JSON.stringify(counter)}, 'utf8')) : 0;
fs.writeFileSync(${JSON.stringify(counter)}, String(runs + 1));
if (runs >= 1) process.exit(1);
process.stdout.write(Buffer.alloc(44100));
`, { mode: 0o755 });

  const { result, folder } = await narrateOffline(installation, { text: scriptOf(300) });

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.completedChunks, 1);
  assert.ok(result.structuredContent.totalChunks >= 2);
  assert.equal(result.structuredContent.cost.usd, 0);
  assert.deepEqual(fs.readdirSync(folder), []);
});

test('no key reaches the engine, a result or a file, even when keys are set', async () => {
  const installation = installOfflineVoice();

  const { result, folder, server } = await narrateOffline(installation, {}, {
    GEMINI_API_KEY: KEY, GOOGLE_TTS_API_KEY: KEY, AZURE_SPEECH_KEY: KEY, ELEVENLABS_API_KEY: KEY,
  });
  await server.stop();

  assert.notEqual(result.isError, true);
  const [run] = installation.runs();
  assert.deepEqual(run.environment.filter((name) => /KEY/.test(name)), []);
  assert.ok(!JSON.stringify(result).includes(KEY));
  assert.ok(!fs.readFileSync(installation.log, 'utf8').includes(KEY));
  fs.readdirSync(folder).forEach((name) => assert.ok(!fs.readFileSync(path.join(folder, name)).includes(KEY)));
  assert.equal(server.output().stderr, '');
});

test('the narration tool offers the offline voice beside the keyed ones', async () => {
  const { server } = await openSession({});

  const { result } = await server.request('tools/list', {});

  const narration = result.tools.find((tool) => tool.name === 'narrate');
  assert.ok(narration.inputSchema.properties.provider.enum.includes('piper'));
});

const dataFolder = process.env.ESTUDIO_DADOS ?? '';
const engineFile = path.join(dataFolder, 'runtime', 'python', process.platform === 'win32' ? 'Scripts' : 'bin', process.platform === 'win32' ? 'piper.exe' : 'piper');
const voiceFile = path.join(dataFolder, 'modelos', 'voz', OFFLINE_VOICE, `${OFFLINE_VOICE}.onnx`);
const engineRuns = dataFolder !== '' && fs.existsSync(engineFile) && spawnSync(engineFile, ['--help'], { encoding: 'utf8' }).status === 0;
const voiceInstalled = engineRuns && fs.existsSync(voiceFile);
const missingPart = dataFolder === '' ? 'ESTUDIO_DADOS is not set' : `the engine or the voice is absent from ${dataFolder}`;
const needsVoice = voiceInstalled ? {} : { skip: `the offline voice is not installed (${missingPart}; set ESTUDIO_DADOS to a plugin data folder where "instalar.sh voz" ran)` };

test('the installed offline voice narrates a short Portuguese text, on this computer alone', needsVoice, async () => {
  const { server } = await openSession({ CLAUDE_PLUGIN_DATA: dataFolder, HOME: process.env.HOME ?? '' });
  const folder = newTemporaryFolder('estudio-video-');
  const text = 'Na madrugada de três de março, o senhor Almeida chegou ao porto. Ninguém sabia o que a carta continha.';

  const result = await callTool(server, 'narrate', { provider: 'piper', voice: OFFLINE_VOICE, text, folder });

  assert.notEqual(result.isError, true, JSON.stringify(result));
  const narration = narrationOf(result);
  const audio = readWavFile(fs.readFileSync(narration.path));
  assert.deepEqual({ channels: audio.channels, sampleRate: audio.sampleRate, bitsPerSample: audio.bitsPerSample }, { channels: 1, sampleRate: SAMPLE_RATE, bitsPerSample: 16 });
  assert.ok(narration.durationSeconds > 4 && narration.durationSeconds < 14, `${narration.durationSeconds} seconds`);
  const loudness = Math.sqrt(audio.samples.reduce((total, sample) => total + sample * sample, 0) / audio.samples.length);
  assert.ok(loudness > 800, `a loudness of ${Math.round(loudness)} in 16-bit units`);
  const peak = audio.samples.reduce((largest, sample) => Math.max(largest, Math.abs(sample)), 0);
  assert.ok(peak < 32700, `a peak of ${peak}`);
  assert.equal(narration.cost.usd, 0);
  assert.equal('timings' in narration, false);
});

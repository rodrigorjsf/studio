import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { callTool, openSession, startProvider } from './support/mcp-session.mjs';
import { SERVICE_ACCESS, environmentOf } from './support/service-access.mjs';
import {
  CLIP_FRAMES, CLIP_SECONDS, SAMPLE_RATE, VOICE_PROVIDERS, providerVoicing, readWavFile, scriptOf, toneClip, wavBytes,
} from './support/fake-voices.mjs';

const temporaryFolders = [];
after(() => {
  temporaryFolders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true }));
});

function newVideoFolder() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-video-'));
  temporaryFolders.push(folder);
  return folder;
}

const narrationOf = (result) => JSON.parse(result.content[0].text);

const GOOD_KEY = 'good-key-123';
const SHORT_SCRIPT = 'Olá, mundo.';
const SHORT_SCRIPT_COST = { 'google-tts': 0.00033, 'azure-speech': 0.000165, elevenlabs: 0.00088, gemini: 0.000225 };

async function narrateWith(spec, args, { clip, extraEnvironment = {} } = {}) {
  const provider = await providerVoicing(spec, GOOD_KEY, { clip });
  const { server } = await openSession({ ...environmentOf(spec, GOOD_KEY, provider.url), ...extraEnvironment });
  const folder = newVideoFolder();
  const result = await callTool(server, 'narrate', { provider: spec.id, voice: spec.voice, folder, ...args });
  return { result, provider, server, folder };
}

for (const spec of VOICE_PROVIDERS) {
  test(`${spec.id}: a short script is narrated into one 24 kHz mono audio file in the Vídeo folder`, async () => {
    const { result, provider, folder } = await narrateWith(spec, { text: SHORT_SCRIPT });

    const narration = narrationOf(result);
    assert.notEqual(result.isError, true);
    assert.equal(narration.path, path.join(folder, 'narracao.wav'));
    const audio = readWavFile(fs.readFileSync(narration.path));
    assert.deepEqual({ channels: audio.channels, sampleRate: audio.sampleRate, bitsPerSample: audio.bitsPerSample }, { channels: 1, sampleRate: SAMPLE_RATE, bitsPerSample: 16 });
    assert.equal(audio.samples.length, CLIP_FRAMES);
    assert.equal(narration.durationSeconds, CLIP_SECONDS);
    assert.equal(narration.chunks, 1);
    assert.deepEqual(provider.heardTexts, [SHORT_SCRIPT]);
    assert.equal(provider.heardRequests[0].voice, spec.voice);
    assert.deepEqual(fs.readdirSync(folder).sort(), spec.id === 'elevenlabs' ? ['narracao.palavras.json', 'narracao.wav'] : ['narracao.wav']);
  });

  test(`${spec.id}: the call reports its cost in dollars at the provider's list price`, async () => {
    const { result } = await narrateWith(spec, { text: SHORT_SCRIPT });

    const { cost, characters } = narrationOf(result);
    assert.equal(characters, SHORT_SCRIPT.length);
    assert.equal(cost.usd, SHORT_SCRIPT_COST[spec.id]);
    assert.equal(cost.currency, 'USD');
    assert.match(cost.priceDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(cost.basis.length > 0);
  });
}

const LONG_SCRIPT = scriptOf(300);
const LONG_SCRIPT_COST = { 'google-tts': 0.43191, 'azure-speech': 0.215955, elevenlabs: 1.15184, gemini: 0.0009 };
const LARGEST_STEP_OF_THE_TONE = 2500;

const sizeOf = (limit, text) => (limit.unit === 'bytes' ? Buffer.byteLength(text, 'utf8') : [...text].length);
const sentencesIn = (text) => text.split('Frase ').length - 1;
const largestStep = (samples) => samples.reduce((largest, sample, index) => (index === 0 ? 0 : Math.max(largest, Math.abs(sample - samples[index - 1]))), 0);

test('the test tone jumps at its ends, so a join that did nothing about it would click', () => {
  const clip = toneClip();

  assert.ok(Math.abs(clip[0] - clip.at(-1)) > 20000);
});

for (const spec of VOICE_PROVIDERS) {
  test(`${spec.id}: a script too long for one request is split at sentence boundaries within the provider's limit`, async () => {
    const { result, provider } = await narrateWith(spec, { text: LONG_SCRIPT });

    assert.notEqual(result.isError, true);
    assert.equal(narrationOf(result).chunks, spec.chunkCount);
    assert.equal(provider.heardTexts.length, spec.chunkCount);
    provider.heardTexts.forEach((text) => assert.ok(sizeOf(spec.limit, text) <= spec.limit.max, `a part of ${sizeOf(spec.limit, text)} ${spec.limit.unit}`));
    provider.heardTexts.forEach((text) => assert.match(text, /^Frase \d{4} .*testes\.$/));
    assert.equal(sentencesIn(provider.heardTexts[0]), spec.sentencesPerChunk);
    assert.equal(provider.heardTexts.join(' '), LONG_SCRIPT);
  });

  test(`${spec.id}: the parts are joined into one continuous file with the expected duration and no click`, async () => {
    const { result } = await narrateWith(spec, { text: LONG_SCRIPT });

    const narration = narrationOf(result);
    const audio = readWavFile(fs.readFileSync(narration.path));
    const clip = toneClip();
    assert.equal(audio.samples.length, spec.chunkCount * CLIP_FRAMES);
    assert.equal(narration.durationSeconds, spec.chunkCount * CLIP_SECONDS);
    assert.ok(largestStep(audio.samples) <= LARGEST_STEP_OF_THE_TONE, `a step of ${largestStep(audio.samples)}`);
    assert.equal(audio.samples[0], clip[0]);
    assert.equal(audio.samples.at(-1), clip.at(-1));
  });

  test(`${spec.id}: the cost of a long script adds up over every part`, async () => {
    const { result } = await narrateWith(spec, { text: LONG_SCRIPT });

    assert.equal(narrationOf(result).cost.usd, LONG_SCRIPT_COST[spec.id]);
  });
}

test('a title such as Sr. never ends a part, even where the part is full', async () => {
  const [google] = VOICE_PROVIDERS;
  const filler = scriptOf(99);
  const text = `${filler} Sr. Silva chegou ao porto de Santos ao amanhecer de domingo.`;

  const { provider } = await narrateWith(google, { text });

  assert.equal(provider.heardTexts.length, 2);
  assert.ok(!provider.heardTexts[0].endsWith('Sr.'));
  assert.ok(provider.heardTexts[1].startsWith('Sr. Silva'));
});

test('one sentence longer than a request is split at its commas, never inside a word', async () => {
  const [google] = VOICE_PROVIDERS;
  const text = 'palavra, '.repeat(800).trim();

  const { provider } = await narrateWith(google, { text });

  assert.ok(provider.heardTexts.length >= 2);
  provider.heardTexts.forEach((part) => assert.ok(Buffer.byteLength(part) <= 5000));
  assert.equal(provider.heardTexts.join(' '), text);
});

test('one word longer than a request is cut into parts that give it back whole', async () => {
  const [google] = VOICE_PROVIDERS;
  const text = 'a'.repeat(12000);

  const { provider } = await narrateWith(google, { text });

  assert.deepEqual(provider.heardTexts.map((part) => part.length), [5000, 5000, 2000]);
  assert.equal(provider.heardTexts.join(''), text);
});

const [GOOGLE, AZURE, ELEVENLABS, GEMINI] = VOICE_PROVIDERS;
const WORDS_PER_SENTENCE = 8;

test('ElevenLabs timings come back as words on the clock of the joined file', async () => {
  const { result, folder } = await narrateWith(ELEVENLABS, { text: LONG_SCRIPT });

  const { timings } = narrationOf(result);
  const words = JSON.parse(fs.readFileSync(timings.path, 'utf8'));
  assert.equal(timings.path, path.join(folder, 'narracao.palavras.json'));
  assert.equal(timings.words, 300 * WORDS_PER_SENTENCE);
  assert.equal(words.length, 300 * WORDS_PER_SENTENCE);
  assert.deepEqual(words[0], { w: 'Frase', s: 0, e: 0.05 });
  assert.deepEqual(words[208 * WORDS_PER_SENTENCE], { w: 'Frase', s: 1, e: 1.05 });
  assert.deepEqual(words.at(-1), { w: 'testes.', s: 45.08, e: 45.15 });
});

for (const spec of [GOOGLE, AZURE, GEMINI]) {
  test(`${spec.id}: a provider that returns no timings leaves the timings out`, async () => {
    const { result, folder } = await narrateWith(spec, { text: LONG_SCRIPT });

    assert.equal(narrationOf(result).timings, null);
    assert.deepEqual(fs.readdirSync(folder), ['narracao.wav']);
  });
}

test('ElevenLabs answering without timings leaves the timings out', async () => {
  const withoutAlignment = { ...ELEVENLABS, answer: (response, clip) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ audio_base64: Buffer.from(clip.buffer).toString('base64'), alignment: null }));
  } };

  const { result, folder } = await narrateWith(withoutAlignment, { text: SHORT_SCRIPT });

  assert.equal(narrationOf(result).timings, null);
  assert.deepEqual(fs.readdirSync(folder), ['narracao.wav']);
});

test('a narration without timings never sits beside the timings of the narration it replaced', async () => {
  const folder = newVideoFolder();
  const elevenlabs = await providerVoicing(ELEVENLABS, GOOD_KEY);
  const google = await providerVoicing(GOOGLE, GOOD_KEY);
  const first = await openSession(environmentOf(ELEVENLABS, GOOD_KEY, elevenlabs.url));
  const second = await openSession(environmentOf(GOOGLE, GOOD_KEY, google.url));

  await callTool(first.server, 'narrate', { provider: 'elevenlabs', voice: ELEVENLABS.voice, text: SHORT_SCRIPT, folder });
  assert.deepEqual(fs.readdirSync(folder).sort(), ['narracao.palavras.json', 'narracao.wav']);
  await callTool(second.server, 'narrate', { provider: 'google-tts', voice: GOOGLE.voice, text: SHORT_SCRIPT, folder });

  assert.deepEqual(fs.readdirSync(folder), ['narracao.wav']);
});

test('the file name chosen by the caller names the audio and its timings', async () => {
  const { result, folder } = await narrateWith(ELEVENLABS, { text: SHORT_SCRIPT, fileName: 'trecho-01.wav' });

  assert.equal(narrationOf(result).path, path.join(folder, 'trecho-01.wav'));
  assert.deepEqual(fs.readdirSync(folder).sort(), ['trecho-01.palavras.json', 'trecho-01.wav']);
});

const SECRET = 'sk-never-leak-THIS-0123456789';

const refusalOf = (result) => ({ reason: result.structuredContent.reason, message: result.content[0].text, details: result.structuredContent });

async function narrateAgainst(spec, respond, args = {}, extraEnvironment = {}) {
  const provider = await startProvider(respond);
  const { server } = await openSession({ ...environmentOf(spec, SECRET, provider.url), ...extraEnvironment });
  const folder = newVideoFolder();
  const result = await callTool(server, 'narrate', { provider: spec.id, voice: spec.voice, folder, text: SHORT_SCRIPT, ...args });
  return { result, provider, server, folder };
}

const answeringWith = (status) => (request, response) => {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ error: `trouble with key ${request.headers[keyHeaderOf(request)]}` }));
};
const keyHeaderOf = (request) => Object.values(SERVICE_ACCESS).map((access) => access.keyHeader).find((name) => request.headers[name]);

function assertPlainRefusal({ result, server, folder }, reason) {
  assert.equal(result.isError, true);
  assert.equal(refusalOf(result).reason, reason);
  assert.ok(refusalOf(result).message.length > 0);
  assert.ok(!JSON.stringify(result).includes(SECRET), 'the refusal carries the key');
  assert.ok(!server.output().stdout.includes(SECRET));
  assert.equal(server.output().stderr, '');
  assert.deepEqual(fs.readdirSync(folder), []);
}

for (const spec of VOICE_PROVIDERS) {
  test(`${spec.id}: a key the provider rejects comes back as a plain refusal that never holds the key, with nothing written`, async () => {
    const provider = await providerVoicing(spec, 'some-other-key');
    const { server } = await openSession(environmentOf(spec, SECRET, provider.url));
    const folder = newVideoFolder();

    const result = await callTool(server, 'narrate', { provider: spec.id, voice: spec.voice, folder, text: SHORT_SCRIPT });

    assertPlainRefusal({ result, server, folder }, 'rejected');
  });

  for (const [status, reason] of [[403, 'rejected'], [429, 'limited'], [503, 'unexpected']]) {
    test(`${spec.id}: HTTP ${status} is a refusal with the reason "${reason}" and never holds the key`, async () => {
      const attempt = await narrateAgainst(spec, answeringWith(status));

      assertPlainRefusal(attempt, reason);
    });
  }

  test(`${spec.id}: a provider nobody listens at is a refusal that names the host`, async () => {
    const closed = await startProvider(() => {});
    const closedUrl = closed.url;
    await closed.close();
    const { server } = await openSession(environmentOf(spec, SECRET, closedUrl));
    const folder = newVideoFolder();

    const result = await callTool(server, 'narrate', { provider: spec.id, voice: spec.voice, folder, text: SHORT_SCRIPT });

    assertPlainRefusal({ result, server, folder }, 'unreachable');
    assert.ok(refusalOf(result).message.includes(new URL(closedUrl).host));
  });

  test(`${spec.id}: a provider that never answers is a refusal once the request timeout passes`, async () => {
    const attempt = await narrateAgainst(spec, () => {}, {}, { ESTUDIO_REQUEST_TIMEOUT_MS: '200' });

    assertPlainRefusal(attempt, 'unreachable');
  });

  test(`${spec.id}: an answer without readable audio is a refusal`, async () => {
    const attempt = await narrateAgainst(spec, (request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ echo: request.headers[keyHeaderOf(request)] }));
    });

    assertPlainRefusal(attempt, 'unexpected');
  });

  test(`${spec.id}: with no key set the narration says so and calls nobody`, async () => {
    const provider = await providerVoicing(spec, GOOD_KEY);
    const { [spec.keyVariable]: _omitted, ...withoutKey } = environmentOf(spec, GOOD_KEY, provider.url);
    const { server } = await openSession(withoutKey);
    const folder = newVideoFolder();

    const result = await callTool(server, 'narrate', { provider: spec.id, voice: spec.voice, folder, text: SHORT_SCRIPT });

    assert.equal(result.isError, true);
    assert.equal(refusalOf(result).reason, 'missing');
    assert.equal(provider.requests.length, 0);
    assert.deepEqual(fs.readdirSync(folder), []);
  });

  test(`${spec.id}: a key the provider accepts is never in the result, the audio file or the timings`, async () => {
    const provider = await providerVoicing(spec, SECRET);
    const { server } = await openSession(environmentOf(spec, SECRET, provider.url));
    const folder = newVideoFolder();

    const result = await callTool(server, 'narrate', { provider: spec.id, voice: spec.voice, folder, text: LONG_SCRIPT });
    await server.stop();

    assert.notEqual(result.isError, true);
    assert.ok(!server.output().stdout.includes(SECRET));
    assert.equal(server.output().stderr, '');
    fs.readdirSync(folder).forEach((name) => assert.ok(!fs.readFileSync(path.join(folder, name)).includes(SECRET)));
  });
}

test('a failure after some parts were narrated writes nothing and reports what was already spent', async () => {
  let answered = 0;
  const [google] = VOICE_PROVIDERS;
  const provider = await startProvider((request, response, recorded) => {
    answered += 1;
    if (answered === 2) {
      response.writeHead(503).end();
      return;
    }
    google.answer(response, toneClip(), google.heard(recorded));
  });
  const { server } = await openSession(environmentOf(google, SECRET, provider.url));
  const folder = newVideoFolder();

  const result = await callTool(server, 'narrate', { provider: 'google-tts', voice: google.voice, folder, text: LONG_SCRIPT });

  assert.equal(result.isError, true);
  const { reason, details } = refusalOf(result);
  assert.equal(reason, 'unexpected');
  assert.equal(details.completedChunks, 1);
  assert.equal(details.totalChunks, 3);
  assert.equal(details.cost.usd, 0.14397);
  assert.deepEqual(fs.readdirSync(folder), []);
});

test('parts that come back at different sample rates are a refusal, not a file that plays at the wrong speed', async () => {
  let answered = 0;
  const [google] = VOICE_PROVIDERS;
  const provider = await startProvider((request, response) => {
    answered += 1;
    const rate = answered === 1 ? 24000 : 16000;
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ audioContent: wavAt(rate).toString('base64') }));
  });
  const { server } = await openSession(environmentOf(google, SECRET, provider.url));
  const folder = newVideoFolder();

  const result = await callTool(server, 'narrate', { provider: 'google-tts', voice: google.voice, folder, text: LONG_SCRIPT });

  assertPlainRefusal({ result, server, folder }, 'unexpected');
});

function wavAt(sampleRate) {
  return wavBytes(Int16Array.from({ length: 100 }, (_, index) => index), sampleRate);
}

test('Azure Speech without a region says so and calls nobody', async () => {
  const provider = await providerVoicing(AZURE, GOOD_KEY);
  const { server } = await openSession({ AZURE_SPEECH_KEY: GOOD_KEY });
  const folder = newVideoFolder();

  const result = await callTool(server, 'narrate', { provider: 'azure-speech', voice: AZURE.voice, folder, text: SHORT_SCRIPT });

  assert.equal(refusalOf(result).reason, 'missing');
  assert.match(refusalOf(result).message, /region/i);
  assert.equal(provider.requests.length, 0);
});

const REFUSED_REQUESTS = [
  ['an unknown provider', { provider: 'made-up' }],
  ['no voice', { voice: '  ' }],
  ['no text', { text: ' \n ' }],
  ['a relative folder', { folder: 'videos/um' }],
  ['a folder that does not exist', { folder: path.join(os.tmpdir(), 'estudio-no-such-folder-7f3a') }],
  ['a file name that climbs out of the folder', { fileName: '../escape.wav' }],
  ['a file name with a folder in it', { fileName: 'sub/trecho.wav' }],
  ['a file name that is not a WAV file', { fileName: 'trecho.mp3' }],
];

for (const [name, change] of REFUSED_REQUESTS) {
  test(`${name} is refused before anybody is called or anything is written`, async () => {
    const provider = await providerVoicing(GOOGLE, GOOD_KEY);
    const { server } = await openSession(environmentOf(GOOGLE, GOOD_KEY, provider.url));
    const folder = newVideoFolder();

    const result = await callTool(server, 'narrate', { provider: 'google-tts', voice: GOOGLE.voice, folder, text: SHORT_SCRIPT, ...change });

    assert.equal(result.isError, true);
    assert.equal(refusalOf(result).reason, 'invalid');
    assert.equal(provider.requests.length, 0);
    assert.deepEqual(fs.readdirSync(folder), []);
    assert.ok(!fs.existsSync(path.join(path.dirname(folder), 'escape.wav')));
  });
}

test('every provider is asked for 24 kHz mono 16-bit audio', async () => {
  const asked = {};
  for (const spec of VOICE_PROVIDERS) {
    const { provider } = await narrateWith(spec, { text: SHORT_SCRIPT });
    asked[spec.id] = provider.heardRequests[0].format;
  }

  assert.deepEqual(asked, {
    'google-tts': { audioEncoding: 'LINEAR16', sampleRateHertz: 24000 },
    'azure-speech': 'riff-24khz-16bit-mono-pcm',
    elevenlabs: 'pcm_24000',
    gemini: { type: 'audio', mime_type: 'audio/l16', sample_rate: 24000 },
  });
});

test('Azure Speech gets the text as SSML with the characters that mean markup escaped', async () => {
  const text = 'Tom & Jerry <3 "aspas" e \'apóstrofos\'.';

  const { provider } = await narrateWith(AZURE, { text });

  assert.match(provider.requests[0].body, /Tom &amp; Jerry &lt;3 &quot;aspas&quot; e &apos;apóstrofos&apos;\./);
  assert.deepEqual(provider.heardTexts, [text]);
});

test('Gemini takes the style as a direction for the voice, and the other providers never see it', async () => {
  const styled = await narrateWith(GEMINI, { text: SHORT_SCRIPT, style: 'calmo e firme, como num documentário' });
  const unstyled = await narrateWith(GEMINI, { text: SHORT_SCRIPT });
  const elevenlabs = await narrateWith(ELEVENLABS, { text: SHORT_SCRIPT, style: 'calmo e firme' });

  assert.equal(styled.provider.heardRequests[0].style, 'calmo e firme, como num documentário');
  assert.equal(unstyled.provider.heardRequests[0].style, undefined);
  assert.ok(!elevenlabs.provider.requests[0].body.includes('calmo'));
});

test('Google Text-to-Speech is asked for the locale the voice name carries', async () => {
  const { provider } = await narrateWith(GOOGLE, { text: SHORT_SCRIPT });

  assert.equal(provider.heardRequests[0].languageCode, 'pt-BR');
});

test('Gemini 3.8 Flash TTS costs twice as much from 2027-01-01, the day its price changes', async () => {
  const before = await narrateWith(GEMINI, { text: SHORT_SCRIPT }, { extraEnvironment: { ESTUDIO_TODAY: '2026-12-31' } });
  const after = await narrateWith(GEMINI, { text: SHORT_SCRIPT }, { extraEnvironment: { ESTUDIO_TODAY: '2027-01-01' } });

  assert.equal(narrationOf(before.result).cost.usd, 0.000225);
  assert.equal(narrationOf(after.result).cost.usd, 0.00045);
});

test('an Azure Speech HD voice is priced above a standard neural voice', async () => {
  const { result } = await narrateWith(AZURE, { text: SHORT_SCRIPT, voice: 'pt-BR-Thalita:DragonHDLatestNeural' });

  assert.equal(narrationOf(result).cost.usd, 0.000242);
});

const WAVE_READER = 'import sys, wave; w = wave.open(sys.argv[1]); print(w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes())';
const hasWaveReader = spawnSync('python3', ['-I', '-c', 'import wave']).status === 0;

test('the joined file opens in an independent WAV reader with the expected format and length', { skip: hasWaveReader ? false : 'python3 with its wave module is not installed' }, async () => {
  const { result } = await narrateWith(GOOGLE, { text: LONG_SCRIPT });

  const reader = spawnSync('python3', ['-I', '-c', WAVE_READER, narrationOf(result).path], { encoding: 'utf8' });

  assert.equal(reader.stdout.trim(), `1 2 ${SAMPLE_RATE} ${GOOGLE.chunkCount * CLIP_FRAMES}`);
});

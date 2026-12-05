import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { SPEECH_PROVIDERS } from '../plugin/estudio/scripts/lib/kit.mjs';
import { grillingStep } from './support/narrado.mjs';
import { callTool, openSession, startProvider } from './support/mcp-session.mjs';
import { environmentOf } from './support/service-access.mjs';
import { KOKORO_VOICE, installKokoroVoice } from './support/kokoro-voice.mjs';
import {
  CLIP_FRAMES, SAMPLE_RATE, VOICE_PROVIDERS, providerVoicing, readWavFile, toneClip,
} from './support/fake-voices.mjs';

const temporaryFolders = [];
after(() => {
  temporaryFolders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true }));
});

const KEY = 'sk-bake-off-NEVER-LEAK-0123456789';
const EXCERPT = 'Na madrugada de 3 de março de 1912, o Sr. Almeida chegou ao porto às 6h45, com 2.350 caixas de café e uma carta lacrada. A viagem de 1.200 km durou 9 dias. Ninguém no cais sabia o que a carta continha, nem por que o capitão se recusou a abrir o porão antes do meio-dia. Ainda hoje, o episódio divide os historiadores.';
const AZURE_HD_VOICE = 'pt-BR-Thalita:DragonHDLatestNeural';

const CANDIDATES = [
  { provider: 'azure-speech', voice: 'pt-BR-FranciscaNeural', fileName: '1-azure-speech-pt-BR-FranciscaNeural.wav', usd: 0.004755 },
  { provider: 'azure-speech', voice: AZURE_HD_VOICE, fileName: '2-azure-speech-pt-BR-Thalita-DragonHDLatestNeural.wav', usd: 0.006974 },
  { provider: 'google-tts', voice: 'pt-BR-Chirp3-HD-Aoede', fileName: '3-google-tts-pt-BR-Chirp3-HD-Aoede.wav', usd: 0.00951 },
  { provider: 'google-tts', voice: 'pt-BR-Chirp3-HD-Charon', fileName: '4-google-tts-pt-BR-Chirp3-HD-Charon.wav', usd: 0.00951 },
  { provider: 'gemini', voice: 'Kore', style: 'sóbrio, como num documentário', fileName: '5-gemini-Kore.wav', usd: 0.000225 },
  { provider: 'elevenlabs', voice: 'JBFqnCBsd6RMkjVDRZzb', fileName: '6-elevenlabs-JBFqnCBsd6RMkjVDRZzb.wav', usd: 0.02536 },
];

const specOf = (id) => VOICE_PROVIDERS.find((spec) => spec.id === id);
const outcomeOf = (result) => JSON.parse(result.content[0].text);

function newAuditionFolder() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-vozes-'));
  temporaryFolders.push(folder);
  return folder;
}

async function openBakeOff({ without = [], extraEnvironment = {} } = {}) {
  const providers = {};
  let environment = { ...extraEnvironment };
  for (const spec of VOICE_PROVIDERS.filter((candidate) => !without.includes(candidate.id))) {
    providers[spec.id] = await providerVoicing(spec, KEY);
    environment = { ...environment, ...environmentOf(spec, KEY, providers[spec.id].url) };
  }
  const { server } = await openSession(environment);
  return { providers, server, folder: newAuditionFolder() };
}

async function narrateEveryCandidate({ server, folder }, candidates = CANDIDATES) {
  const results = [];
  for (const { provider, voice, style, fileName } of candidates) {
    results.push(await callTool(server, 'narrate', { provider, voice, style, text: EXCERPT, folder, fileName }));
  }
  return results;
}

test('every candidate voice narrates the same excerpt into a file of its own in the audition folder', async () => {
  const session = await openBakeOff();

  const results = await narrateEveryCandidate(session);

  results.forEach((result) => assert.notEqual(result.isError, true));
  assert.deepEqual(results.map((result) => outcomeOf(result).path), CANDIDATES.map(({ fileName }) => path.join(session.folder, fileName)));
  assert.deepEqual(fs.readdirSync(session.folder).sort(), CANDIDATES.map(({ fileName }) => fileName).sort());
  for (const result of results) {
    const { path: audioFile, chunks } = outcomeOf(result);
    const audio = readWavFile(fs.readFileSync(audioFile));
    assert.deepEqual({ channels: audio.channels, sampleRate: audio.sampleRate, bitsPerSample: audio.bitsPerSample }, { channels: 1, sampleRate: SAMPLE_RATE, bitsPerSample: 16 });
    assert.equal(audio.samples.length, CLIP_FRAMES);
    assert.equal(chunks, 1);
  }
});

test('each provider hears the whole excerpt once per candidate voice of its own, and no other text', async () => {
  const session = await openBakeOff();

  await narrateEveryCandidate(session);

  for (const [id, provider] of Object.entries(session.providers)) {
    const voices = CANDIDATES.filter(({ provider: candidate }) => candidate === id).map(({ voice }) => voice);
    assert.deepEqual(provider.heardTexts, voices.map(() => EXCERPT), id);
    assert.deepEqual(provider.heardRequests.map(({ voice }) => voice), voices, id);
  }
});

test('each call reports what it cost at the list price of its voice, so the audition can name its total', async () => {
  const session = await openBakeOff();

  const results = await narrateEveryCandidate(session);

  assert.deepEqual(results.map((result) => outcomeOf(result).cost.usd), CANDIDATES.map(({ usd }) => usd));
});

test('a candidate whose service has no key is refused as missing, and the others are still narrated', async () => {
  const session = await openBakeOff({ without: ['elevenlabs'] });

  const results = await narrateEveryCandidate(session);

  const refused = results.filter((result) => result.isError);
  assert.equal(refused.length, 1);
  assert.equal(refused[0].structuredContent.reason, 'missing');
  assert.equal(results.at(-1), refused[0]);
  assert.deepEqual(fs.readdirSync(session.folder).sort(), CANDIDATES.slice(0, -1).map(({ fileName }) => fileName).sort());
});

test('a voice name the provider does not know is refused, and the voices after it are still narrated', async () => {
  const azure = specOf('azure-speech');
  const provider = await startProvider((request, response, recorded) => {
    const heard = azure.heard(recorded);
    if (heard.voice === 'pt-BR-NaoExisteNeural') {
      response.writeHead(400, { 'content-type': 'application/json' });
      response.end('{}');
      return;
    }
    azure.answer(response, toneClip(), heard);
  });
  const { server } = await openSession(environmentOf(azure, KEY, provider.url));
  const folder = newAuditionFolder();
  const candidates = [
    { provider: 'azure-speech', voice: 'pt-BR-FranciscaNeural', fileName: '1-francisca.wav' },
    { provider: 'azure-speech', voice: 'pt-BR-NaoExisteNeural', fileName: '2-nao-existe.wav' },
    { provider: 'azure-speech', voice: AZURE_HD_VOICE, fileName: '3-thalita.wav' },
  ];

  const results = await narrateEveryCandidate({ server, folder }, candidates);

  assert.deepEqual(results.map((result) => result.isError === true), [false, true, false]);
  assert.equal(results[1].structuredContent.reason, 'rejected');
  assert.ok(results[1].content[0].text.includes('voice name'));
  assert.deepEqual(fs.readdirSync(folder).sort(), ['1-francisca.wav', '3-thalita.wav']);
});

test('the providers a Kit can name are the providers the narration tool offers', async () => {
  const { server } = await openSession({});

  const { result } = await server.request('tools/list', {});

  const narration = result.tools.find((tool) => tool.name === 'narrate');
  assert.deepEqual([...narration.inputSchema.properties.provider.enum].sort(), [...SPEECH_PROVIDERS].sort());
});

test('no key reaches a result, an audition file or what the server prints', async () => {
  const session = await openBakeOff();

  const results = await narrateEveryCandidate(session);
  await session.server.stop();

  assert.ok(!JSON.stringify(results).includes(KEY));
  assert.ok(!session.server.output().stdout.includes(KEY));
  assert.equal(session.server.output().stderr, '');
  fs.readdirSync(session.folder).forEach((name) => assert.ok(!fs.readFileSync(path.join(session.folder, name)).includes(KEY)));
});

test('the narration call the Grilling shows for the audition uses the arguments the tool takes', async () => {
  const example = JSON.parse(/```json\n(\{.+\})\n```/.exec(grillingStep("The channel's voice (Narrado only)"))[1]);
  const { server } = await openSession({});

  const { result } = await server.request('tools/list', {});

  const { properties, required } = result.tools.find((tool) => tool.name === 'narrate').inputSchema;
  assert.deepEqual(Object.keys(example).filter((name) => !(name in properties)), []);
  assert.deepEqual(required.filter((name) => !(name in example)), []);
  assert.ok(properties.provider.enum.includes(example.provider));
});

const FREE_CANDIDATE = { provider: 'kokoro', voice: KOKORO_VOICE, fileName: `7-kokoro-${KOKORO_VOICE.replaceAll('_', '-')}.wav`, usd: 0 };

test('the free voice joins the audition beside the keyed voices, reads the same excerpt with its numbers in words and costs nothing', async () => {
  const installation = installKokoroVoice();
  const session = await openBakeOff({ extraEnvironment: installation.environment });

  const results = await narrateEveryCandidate(session, [...CANDIDATES, FREE_CANDIDATE]);

  results.forEach((result) => assert.notEqual(result.isError, true));
  assert.equal(outcomeOf(results.at(-1)).cost.usd, 0);
  assert.equal(outcomeOf(results.at(-1)).path, path.join(session.folder, FREE_CANDIDATE.fileName));
  const heard = installation.phonemizeRuns().map((run) => run.text).join(' ');
  assert.match(heard, /Sr\. Almeida chegou ao porto/);
  assert.doesNotMatch(heard, /1912|2\.350|1\.200/);
  assert.ok(fs.readdirSync(session.folder).includes(FREE_CANDIDATE.fileName));
});

test('an audition without the free voice installed refuses only that candidate, plainly, and the keyed ones still narrate', async () => {
  const installation = installKokoroVoice({ model: false });
  const session = await openBakeOff({ extraEnvironment: installation.environment });

  const results = await narrateEveryCandidate(session, [FREE_CANDIDATE, ...CANDIDATES.slice(0, 2)]);

  assert.deepEqual(results.map((result) => result.isError === true), [true, false, false]);
  assert.equal(results[0].structuredContent.reason, 'missing');
  assert.deepEqual(fs.readdirSync(session.folder).sort(), CANDIDATES.slice(0, 2).map(({ fileName }) => fileName).sort());
});

test('the Grilling offers the free voice the Preparação installs, and the installer step it names exists', () => {
  const step = grillingStep("The channel's voice (Narrado only)");
  const manifest = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'plugin', 'estudio', 'vendor.json'), 'utf8'));
  const { voice } = manifest.sources.find((source) => source.id === 'kokoro-voice');
  const named = /instalar\.sh" (\w+) "/.exec(step)[1];

  assert.ok(step.includes('`kokoro`'));
  assert.ok(step.includes(voice));
  assert.ok(!step.replace(/On a Mac it downloads about 115 MB more[^\n]*?plainer offline voice\./, '').includes('pt_BR-cadu-medium'));
  const usage = spawnSync('/bin/sh', [path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'plugin', 'estudio', 'scripts', 'instalar.sh'), 'sem-esse-passo', os.tmpdir()], { encoding: 'utf8' });
  assert.equal(usage.status, 2);
  assert.ok(usage.stderr.split('<')[1].split('>')[0].split('|').includes(named), `the installer's usage lists ${named}`);
});

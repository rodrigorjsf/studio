import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { transcribe } from '../plugin/estudio/scripts/lib/referencia.mjs';
import { BAKE_OFF_SCRIPT, wordErrorRate } from './support/bake-off-script.mjs';
import { callTool, openSession, serverFile } from './support/mcp-session.mjs';
import { readWavFile, scriptOf } from './support/fake-voices.mjs';
import {
  KOKORO_MODEL_TOKENS, KOKORO_SAMPLE_RATE, KOKORO_TONE_HERTZ, KOKORO_VOICE, STAND_IN_ESPEAK_DATA, STAND_IN_ESPEAK_LIBRARY, STATUS_NOTHING_TO_SAY,
  STATUS_SPOKEN, STATUS_TOO_MANY_PHONEMES, framesOf, installKokoroVoice,
} from './support/kokoro-voice.mjs';
import { PROJETO, VIDEO, pastaDoVideo, videoNarrando } from './support/narracao.mjs';
import { cleanup, run } from './support/narrado.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';
import { frequencyOf } from './support/tone.mjs';

export const resourceClasses = ['voz', 'fala-gpu', 'fala-cpu'];

const CHUNK_CHARACTERS = 400;
const SPEECH_BUFFER_BYTES = 64 * 1024 * 1024;
const PAUSE_SAMPLES = Math.round(0.35 * KOKORO_SAMPLE_RATE);
const SHORT_SCRIPT = 'Olá, mundo.';
const KEY = 'sk-kokoro-NEVER-LEAK-0123456789';
const PHONEMIZER_ARGUMENTS = ['-l', 'pt-br', '--tie', '^', '--with-stress', '--preserve-punctuation', '--language-switch', 'remove-flags'];
const pretendWindows = fileURLToPath(new URL('./support/pretend-windows.mjs', import.meta.url));

const narrationOf = (result) => JSON.parse(result.content[0].text);

async function narrateFree(installation, args = {}, extraEnvironment = {}, launch = []) {
  const { server } = await openSession({ ...installation.environment, ...extraEnvironment }, ...launch);
  const folder = newTemporaryFolder('estudio-video-');
  const result = await callTool(server, 'narrate', {
    provider: 'kokoro', voice: KOKORO_VOICE, text: SHORT_SCRIPT, folder, ...args,
  });
  return { result, folder, server };
}

test('the free voice narrates a short text into one 24 kHz mono file, with no key and no network', async () => {
  const installation = installKokoroVoice();

  const { result, folder } = await narrateFree(installation);

  const narration = narrationOf(result);
  assert.notEqual(result.isError, true);
  assert.equal(narration.path, path.join(folder, 'narracao.wav'));
  const audio = readWavFile(fs.readFileSync(narration.path));
  assert.deepEqual({ channels: audio.channels, sampleRate: audio.sampleRate, bitsPerSample: audio.bitsPerSample }, { channels: 1, sampleRate: KOKORO_SAMPLE_RATE, bitsPerSample: 16 });
  assert.ok(Math.abs(audio.samples.length - KOKORO_SAMPLE_RATE) <= 2, `${audio.samples.length} samples for one second`);
  assert.equal(narration.provider, 'kokoro');
  assert.equal(narration.voice, KOKORO_VOICE);
  assert.equal(narration.chunks, 1);
  assert.equal(narration.characters, SHORT_SCRIPT.length);
  assert.equal('timings' in narration, false);
  assert.deepEqual(fs.readdirSync(folder), ['narracao.wav']);
});

test('the call costs nothing and says why', async () => {
  const { result } = await narrateFree(installKokoroVoice());

  const { cost } = narrationOf(result);
  assert.equal(cost.usd, 0);
  assert.equal(cost.currency, 'USD');
  assert.match(cost.priceDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(cost.basis, /this computer/);
});

test('a long script is cut at sentence ends into chunks of at most 400 characters, each phonemized and spoken once', async () => {
  const installation = installKokoroVoice();
  const script = scriptOf(40);

  const { result } = await narrateFree(installation, { text: script });

  const narration = narrationOf(result);
  const phonemized = installation.phonemizeRuns().map((run) => run.text);
  assert.notEqual(result.isError, true);
  assert.ok(phonemized.length >= 5);
  assert.equal(narration.chunks, phonemized.length);
  assert.equal(installation.speechRuns().length, phonemized.length);
  phonemized.forEach((text) => assert.ok([...text].length <= CHUNK_CHARACTERS, `a chunk of ${[...text].length} characters`));
  phonemized.forEach((text) => assert.match(text, /^Frase \d{4} .*testes\.$/));
  assert.equal(phonemized.join(' '), script);
});

test('the chunks are joined with 0.35 s of silence and nothing else between them', async () => {
  const installation = installKokoroVoice();

  const { result } = await narrateFree(installation, { text: scriptOf(40) });

  const { chunks, path: audioFile, durationSeconds } = narrationOf(result);
  const audio = readWavFile(fs.readFileSync(audioFile));
  const expectedSamples = chunks * KOKORO_SAMPLE_RATE + (chunks - 1) * PAUSE_SAMPLES;
  assert.ok(Math.abs(audio.samples.length - expectedSamples) <= chunks * 2, `${audio.samples.length} samples for ${expectedSamples}`);
  assert.equal(durationSeconds, Math.round((audio.samples.length / KOKORO_SAMPLE_RATE) * 1000) / 1000);
  for (let gap = 1; gap < chunks; gap += 1) {
    const start = gap * KOKORO_SAMPLE_RATE + (gap - 1) * PAUSE_SAMPLES;
    const silence = audio.samples.subarray(start, start + PAUSE_SAMPLES);
    assert.ok(silence.every((sample) => sample === 0), `the ${gap}th gap holds a sound`);
    const speech = audio.samples.subarray(start + PAUSE_SAMPLES + KOKORO_SAMPLE_RATE / 4, start + PAUSE_SAMPLES + KOKORO_SAMPLE_RATE / 2);
    assert.ok(Math.abs(frequencyOf(speech, KOKORO_SAMPLE_RATE) - KOKORO_TONE_HERTZ) < 1);
  }
});

test('the model, the voice vector and one thread per physical core are passed to the one model load, whatever the logical processors', async () => {
  const installation = installKokoroVoice();

  await narrateFree(installation, { text: scriptOf(20) }, { ESTUDIO_PHYSICAL_CORES: '3', ESTUDIO_PROCESSADORES: '6' });

  const loads = installation.modelLoads();
  assert.equal(loads.length, 1);
  assert.deepEqual(loads[0].args, ['--modelo', installation.modelFile, '--vetor', installation.vectorFile, '--threads', '3']);
});

test('with no core count stated, the threads are the computer\'s cores, never fewer than one nor more than its logical processors', async () => {
  const installation = installKokoroVoice();

  await narrateFree(installation);

  const [load] = installation.modelLoads();
  const threads = Number(load.args[load.args.indexOf('--threads') + 1]);
  assert.ok(Number.isInteger(threads) && threads >= 1 && threads <= os.availableParallelism(), `${threads} threads`);
});

test('a script of many chunks loads the model once and asks for the espeak files once, and every chunk is spoken by that one process', async () => {
  const installation = installKokoroVoice();

  const { result } = await narrateFree(installation, { text: scriptOf(40) });

  const { chunks } = narrationOf(result);
  assert.ok(chunks >= 5);
  assert.equal(installation.modelLoads().length, 1);
  assert.equal(installation.pathRuns().length, 1);
  assert.equal(installation.phonemizeRuns().length, chunks);
  assert.equal(installation.speechRuns().length, chunks);
});

test('each narrate call loads the model for itself', async () => {
  const installation = installKokoroVoice();
  const { server } = await openSession(installation.environment);

  for (const text of [scriptOf(10), scriptOf(10)]) {
    const result = await callTool(server, 'narrate', {
      provider: 'kokoro', voice: KOKORO_VOICE, text, folder: newTemporaryFolder('estudio-video-'),
    });
    assert.notEqual(result.isError, true);
  }

  assert.equal(installation.modelLoads().length, 2);
  assert.equal(installation.pathRuns().length, 2);
});

test('the model process ends with the call, whether the call finished or failed', async () => {
  const finished = installKokoroVoice();
  const failing = installKokoroVoice();

  await narrateFree(finished, { text: scriptOf(10) });
  await narrateFree(failing, { text: scriptOf(10) }, { STAND_IN_PHONEMIZE_FAILS: 'Traceback' });

  assert.equal(finished.modelLoads().length, 1);
  assert.equal(finished.modelEnds().length, 1);
  assert.equal(failing.modelLoads().length, 1);
  assert.equal(failing.modelEnds().length, 1);
});

test('the phonemizer is the separate program, given the chunk on its input, the espeak files the Python found and UTF-8 mode', async () => {
  const installation = installKokoroVoice();

  await narrateFree(installation);

  const [run] = installation.phonemizeRuns();
  assert.equal(installation.phonemizeRuns().length, 1);
  assert.deepEqual(run.args, PHONEMIZER_ARGUMENTS);
  assert.equal(run.text, SHORT_SCRIPT);
  assert.equal(run.environment.PYTHONUTF8, '1');
  assert.equal(run.environment.PHONEMIZER_ESPEAK_LIBRARY, STAND_IN_ESPEAK_LIBRARY);
  assert.equal(run.environment.PHONEMIZER_ESPEAK_DATA_PATH, STAND_IN_ESPEAK_DATA);
});

test('on Windows the programs are the ones under Scripts, and the phonemizer runs in UTF-8 mode', async () => {
  const installation = installKokoroVoice({ windows: true });

  const { result } = await narrateFree(installation, {}, {}, [process.execPath, ['--import', pretendWindows, serverFile]]);

  assert.notEqual(result.isError, true, JSON.stringify(result));
  const [run] = installation.phonemizeRuns();
  assert.equal(run.environment.PYTHONUTF8, '1');
  assert.equal(installation.speechRuns().length, 1);
});

test('the phonemes reach the model with the 11 pairs mapped, and the brackets the phonemizer keeps turned back into parentheses', async () => {
  const installation = installKokoroVoice();
  const phonemes = 'a^ɪ a^ʊ d^z d^ʒ e^ɪ o^ʊ ə^ʊ s^s t^s t^ʃ ɔ^ɪ x^y z-z «oi»';

  await narrateFree(installation, {}, { STAND_IN_PHONEMES: phonemes });

  const [run] = installation.speechRuns();
  assert.equal(run.heard, 'I W ʣ ʤ A O Q S ʦ ʧ Y xy zz (oi)');
});

test('a chunk whose phonemes the model runner refuses as too many is split at sentence ends and spoken in pieces, with no word dropped', async () => {
  const installation = installKokoroVoice();
  const script = scriptOf(6);

  const { result } = await narrateFree(installation, { text: script }, { STAND_IN_PHONEMES_PER_CHARACTER: '2' });

  const { path: audioFile, chunks } = narrationOf(result);
  const [whole, ...pieces] = installation.phonemizeRuns().map((run) => run.text);
  const heard = installation.spokenRuns().map((run) => [...run.heard].filter((_, index) => index % 2 === 0).join(''));
  assert.notEqual(result.isError, true);
  assert.equal(chunks, 1);
  assert.equal(whole, script);
  assert.deepEqual(installation.speechRuns().map((run) => run.status), [4, 0, 0]);
  assert.equal(pieces.length, 2);
  assert.equal(pieces.join(' '), script);
  assert.deepEqual(heard, pieces);
  const audio = readWavFile(fs.readFileSync(audioFile));
  assert.ok(Math.abs(audio.samples.length - (2 * KOKORO_SAMPLE_RATE + PAUSE_SAMPLES)) <= 4, `${audio.samples.length} samples`);
});

test('parentheses are given to the phonemizer as brackets, and a paragraph break as a space', async () => {
  const installation = installKokoroVoice();

  await narrateFree(installation, { text: 'Veja (isto) agora.\n\nDepois,   outra   frase.' });

  const [run] = installation.phonemizeRuns();
  assert.equal(run.text, 'Veja «isto» agora. Depois, outra frase.');
});

test('no key reaches any program, a result or a file, even when keys are set', async () => {
  const installation = installKokoroVoice();

  const { result, folder, server } = await narrateFree(installation, { text: scriptOf(20) }, {
    GEMINI_API_KEY: KEY, GOOGLE_TTS_API_KEY: KEY, AZURE_SPEECH_KEY: KEY, ELEVENLABS_API_KEY: KEY,
  });
  await server.stop();

  assert.notEqual(result.isError, true);
  const records = installation.records();
  assert.ok(records.length >= 3);
  records.forEach((record) => assert.deepEqual(record.environment.names.filter((name) => /KEY/.test(name)), []));
  assert.ok(!JSON.stringify(result).includes(KEY));
  assert.ok(!fs.readFileSync(installation.log, 'utf8').includes(KEY));
  fs.readdirSync(folder).forEach((name) => assert.ok(!fs.readFileSync(path.join(folder, name)).includes(KEY)));
  assert.equal(server.output().stderr, '');
});

const MISSING_PARTS = [
  ['the Python', { python: false }],
  ['the phonemizer', { phonemize: false }],
  ['the model', { model: false }],
  ['the voice vector', { vector: false }],
];

for (const [part, installed] of MISSING_PARTS) {
  test(`with ${part} not installed the call is refused as missing, names the voz step, and nothing runs`, async () => {
    const installation = installKokoroVoice(installed);

    const { result, folder } = await narrateFree(installation);

    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.reason, 'missing');
    assert.match(result.content[0].text, /instalar/);
    assert.match(result.content[0].text, /\bvoz\b/);
    assert.deepEqual(fs.readdirSync(folder), []);
    assert.deepEqual(installation.records(), []);
  });
}

test('with no plugin data folder at all the call is refused as missing', async () => {
  const { server } = await openSession({});
  const folder = newTemporaryFolder('estudio-video-');

  const result = await callTool(server, 'narrate', { provider: 'kokoro', voice: KOKORO_VOICE, text: SHORT_SCRIPT, folder });

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.reason, 'missing');
  assert.match(result.content[0].text, /\bvoz\b/);
});

for (const voice of ['pf_dora', '../../etc/passwd', 'pm_alex/../x', 'PM_ALEX', 'pt_BR-cadu-medium']) {
  test(`the voice ${JSON.stringify(voice)} is refused as invalid, naming pm_alex, and no program runs`, async () => {
    const installation = installKokoroVoice();

    const { result, folder } = await narrateFree(installation, { voice });

    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.reason, 'invalid');
    assert.match(result.content[0].text, /pm_alex/);
    assert.deepEqual(installation.records(), []);
    assert.deepEqual(fs.readdirSync(folder), []);
  });
}

for (const [program, variable] of [['the phonemizer', 'STAND_IN_PHONEMIZE_FAILS'], ['the model runner', 'STAND_IN_PYTHON_FAILS']]) {
  test(`${program} that fails is refused with a plain message that holds nothing of its own output`, async () => {
    const installation = installKokoroVoice();

    const { result, folder } = await narrateFree(installation, {}, { [variable]: 'Traceback SECRET-TRACE' });

    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.reason, 'unexpected');
    assert.match(result.content[0].text, /\bvoz\b/);
    assert.ok(!JSON.stringify(result).includes('SECRET-TRACE'));
    assert.deepEqual(fs.readdirSync(folder), []);
  });
}

test('a text the phonemizer finds nothing to say in is refused and nothing is written', async () => {
  const installation = installKokoroVoice();

  const { result, folder } = await narrateFree(installation, {}, { STAND_IN_PHONEMES: ' ' });

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.reason, 'unexpected');
  assert.equal(installation.speechRuns().length, 0);
  assert.deepEqual(fs.readdirSync(folder), []);
});

test('a text the model runner finds no phoneme it knows in is refused as nothing to say, without sending her to the voz step', async () => {
  const installation = installKokoroVoice();

  const { result, folder } = await narrateFree(installation, {}, { STAND_IN_FRAME_STATUS: '3' });

  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /nothing to say/);
  assert.doesNotMatch(result.content[0].text, /\bvoz\b/);
  assert.deepEqual(fs.readdirSync(folder), []);
});

test('a text the model runner refuses as too many phonemes even one character at a time is refused, asking for a shorter text, without sending her to the voz step', async () => {
  const installation = installKokoroVoice();

  const { result, folder } = await narrateFree(installation, {}, { STAND_IN_PHONEMES: 'a'.repeat(KOKORO_MODEL_TOKENS + 1) });

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.reason, 'invalid');
  assert.match(result.content[0].text, /shorter/);
  assert.doesNotMatch(result.content[0].text, /\bvoz\b/);
  assert.equal(installation.spokenRuns().length, 0);
  assert.deepEqual(fs.readdirSync(folder), []);
});

const HANGING_PROGRAM = (answerPaths) => `#!${process.execPath}
${answerPaths ? 'if (process.argv[3] === \'caminhos-do-espeak\') { process.stdout.write(\'{"library":"a","data":"b"}\'); process.exit(0); }' : ''}
setTimeout(() => {}, 60000);
process.stdin.resume();
`;

for (const [program, name, answersPaths] of [['the phonemizer', 'phonemize', false], ['the model runner', 'python', true]]) {
  test(`${program} that does not answer in time is stopped and refused`, async () => {
    const installation = installKokoroVoice();
    fs.writeFileSync(installation.executable(name), HANGING_PROGRAM(answersPaths), { mode: 0o755 });

    const { result, folder } = await narrateFree(installation, {}, { ESTUDIO_REQUEST_TIMEOUT_MS: '400' });

    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.reason, 'unexpected');
    assert.match(result.content[0].text, /too long|did not answer/);
    assert.deepEqual(fs.readdirSync(folder), []);
  });
}

test('a later chunk that fails reports what the finished chunks used and writes nothing', async () => {
  const installation = installKokoroVoice();

  const { result, folder } = await narrateFree(installation, { text: scriptOf(40) }, { STAND_IN_PYTHON_DIES_AFTER: '1' });

  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.completedChunks, 1);
  assert.ok(result.structuredContent.totalChunks >= 2);
  assert.equal(result.structuredContent.cost.usd, 0);
  assert.deepEqual(fs.readdirSync(folder), []);
});

test('the narration tool offers the free voice beside the keyed ones', async () => {
  const { server } = await openSession({});

  const { result } = await server.request('tools/list', {});

  const narration = result.tools.find((tool) => tool.name === 'narrate');
  assert.ok(narration.inputSchema.properties.provider.enum.includes('kokoro'));
});

const dataFolder = process.env.ESTUDIO_DADOS ?? '';
const modelsFolder = process.env.ESTUDIO_MODELOS ?? '';
const realInstallation = path.join(dataFolder, 'runtime', 'python', process.platform === 'win32' ? 'Scripts' : 'bin');
const realFiles = [
  path.join(realInstallation, process.platform === 'win32' ? 'python.exe' : 'python'),
  path.join(realInstallation, process.platform === 'win32' ? 'phonemize.exe' : 'phonemize'),
  path.join(dataFolder, 'modelos', 'voz', 'kokoro', 'kokoro-v1.0.onnx'),
  path.join(dataFolder, 'modelos', 'voz', 'kokoro', `${KOKORO_VOICE}.npy`),
  path.join(modelsFolder, 'large-v3-turbo'),
];
const absentFile = dataFolder === '' || modelsFolder === '' ? null : realFiles.find((file) => !fs.existsSync(file));
const needsRealVoice = dataFolder === '' || modelsFolder === ''
  ? { skip: 'ESTUDIO_DADOS and ESTUDIO_MODELOS are not set (run through "node scripts/test-env.mjs run -- …" on a prepared test environment)' }
  : absentFile && { skip: `${absentFile} is absent: run the installer's voz step into the test environment` };

test('the installed free voice narrates the bake-off script with its digits, and the speech model hears it with a word error rate of at most 0.07', needsRealVoice ?? {}, async (t) => {
  const { server } = await openSession({ CLAUDE_PLUGIN_DATA: dataFolder, HOME: process.env.HOME ?? '' });
  const folder = newTemporaryFolder('estudio-video-');

  const result = await callTool(server, 'narrate', { provider: 'kokoro', voice: KOKORO_VOICE, text: BAKE_OFF_SCRIPT, folder });

  assert.notEqual(result.isError, true, JSON.stringify(result));
  const narration = narrationOf(result);
  assert.deepEqual(narration.numbersLeftAsDigits, []);
  const audio = readWavFile(fs.readFileSync(narration.path));
  assert.deepEqual({ channels: audio.channels, sampleRate: audio.sampleRate, bitsPerSample: audio.bitsPerSample }, { channels: 1, sampleRate: KOKORO_SAMPLE_RATE, bitsPerSample: 16 });
  assert.ok(narration.durationSeconds > 50 && narration.durationSeconds < 62, `${narration.durationSeconds} seconds`);
  assert.equal(narration.cost.usd, 0);
  const peak = audio.samples.reduce((largest, sample) => Math.max(largest, Math.abs(sample)), 0);
  assert.ok(peak > 5000 && peak < 32700, `a peak of ${peak}`);
  const heard = transcribe({
    python: realFiles[0], video: narration.path, folder: path.join(folder, 'transcricao'), modelos: modelsFolder, idioma: 'pt',
  });
  assert.ok(heard.words, JSON.stringify(heard));
  const rate = wordErrorRate(BAKE_OFF_SCRIPT, heard.words.map(({ w }) => w));
  t.diagnostic(`${narration.durationSeconds} s of speech in ${narration.chunks} chunks, word error rate ${rate.toFixed(3)}`);
  assert.ok(rate <= 0.07, `a word error rate of ${rate.toFixed(3)}`);
});

after(cleanup);

const WORDS_IN_BAKE_OFF_SCRIPT = BAKE_OFF_SCRIPT.match(/[\p{L}\p{N}]+/gu).length;
const FREE_VOICE = { provedor: 'kokoro', voz: KOKORO_VOICE, estilo: '' };

test('the bake-off script narrated stretch by stretch by the free voice is matched to the script and locked, every word timed', needsRealVoice ?? {}, async () => {
  const dir = videoNarrando({ roteiro: `# Titanic\n\n${BAKE_OFF_SCRIPT}\n`, voz: FREE_VOICE });
  const { server } = await openSession({ CLAUDE_PLUGIN_DATA: dataFolder, HOME: process.env.HOME ?? '' });
  const { trechos } = run('narracao', dir, PROJETO, VIDEO).out;

  for (const { arquivo, texto } of trechos) {
    const result = await callTool(server, 'narrate', {
      provider: 'kokoro', voice: KOKORO_VOICE, text: texto, folder: path.join(pastaDoVideo(dir), path.dirname(arquivo)), fileName: path.basename(arquivo),
    });
    assert.notEqual(result.isError, true, JSON.stringify(result));
  }
  assert.equal(run('montar-narracao', dir, PROJETO, VIDEO).out.assembled, true);
  const aligned = run('alinhar-narracao', dir, PROJETO, VIDEO, realFiles[0], modelsFolder).out;
  const locked = run('aprovar-narracao', dir, PROJETO, VIDEO).out;

  assert.deepEqual({ aligned: aligned.aligned, pronto: aligned.pronto, problemas: aligned.problemas }, { aligned: true, pronto: true, problemas: [] });
  assert.equal(aligned.palavras, WORDS_IN_BAKE_OFF_SCRIPT);
  assert.equal(aligned.palavrasEstimadas, 0);
  assert.equal(locked.approved, true, JSON.stringify(locked));
  assert.equal(locked.palavras, WORDS_IN_BAKE_OFF_SCRIPT);
  assert.equal(locked.palavrasEstimadas, 0);
});

const synthesizer = fileURLToPath(new URL('../plugin/estudio/scripts/sintetizar-kokoro.py', import.meta.url));

function speakPhonemeLines(lines, threads = os.availableParallelism()) {
  const run = spawnSync(realFiles[0], [
    synthesizer, 'falar', '--modelo', realFiles[2], '--vetor', realFiles[3], '--threads', String(threads),
  ], {
    input: lines.map((line) => `${line}\n`).join(''), env: { ...process.env, PYTHONUTF8: '1' }, maxBuffer: SPEECH_BUFFER_BYTES,
  });
  return { run, frames: framesOf(run.stdout) };
}

test('the installed model runner speaks 510 phonemes and refuses 511 instead of cutting the last one, and goes on speaking after the refusal', needsRealVoice ?? {}, () => {
  const { run, frames } = speakPhonemeLines(['a'.repeat(KOKORO_MODEL_TOKENS), 'a'.repeat(KOKORO_MODEL_TOKENS + 1), 'a'.repeat(KOKORO_MODEL_TOKENS)]);

  assert.equal(run.status, 0, run.stderr.toString());
  assert.deepEqual(frames.map((frame) => frame.status), [STATUS_SPOKEN, STATUS_TOO_MANY_PHONEMES, STATUS_SPOKEN]);
  assert.ok(frames[0].audio.length > 2 * KOKORO_SAMPLE_RATE);
  assert.equal(frames[1].audio.length, 0);
  assert.ok(frames[2].audio.length > 2 * KOKORO_SAMPLE_RATE);
});

test('the installed model runner answers a line it knows no phoneme of as nothing to say, and speaks the line after it', needsRealVoice ?? {}, () => {
  const { run, frames } = speakPhonemeLines(['\u0001\u0002', 'a']);

  assert.equal(run.status, 0, run.stderr.toString());
  assert.deepEqual(frames.map((frame) => frame.status), [STATUS_NOTHING_TO_SAY, STATUS_SPOKEN]);
  assert.equal(frames[0].audio.length, 0);
  assert.ok(frames[1].audio.length > 0);
});

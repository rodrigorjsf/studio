// The transcriber (ticket #9): plugin/estudio/scripts/transcrever.py, run by the Python the
// installer provisions (the one holding faster-whisper), on a synthetic clip ffmpeg makes during
// the test. Asserts only on the JSON it prints and the files it writes.
//
// The tools come from the computer check (verificar.sh --json), exactly as the Diretor gets
// them: point ESTUDIO_DADOS at a plugin data folder the installer filled. The transcriber never
// downloads: the real-model test also needs ESTUDIO_MODELOS, a folder that already holds the
// prepared speech model in the subfolder named by ESTUDIO_MODELO_TESTE (default "large-v3-turbo",
// the folder the Preparação fills). Without them that test is skipped with the reason. The
// "model not prepared" test needs only a Python: it exits before any model is loaded.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { transcribe } from '../plugin/estudio/scripts/lib/referencia.mjs';
import { PROJETO, VIDEO, narracaoFile, videoNarrando } from './support/narracao.mjs';
import { cleanup, run, runWithEnv } from './support/narrado.mjs';

export const resourceClasses = ['fala-gpu', 'fala-cpu'];

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pluginRoot = path.join(repoRoot, 'plugin', 'estudio');
const transcrever = path.join(pluginRoot, 'scripts', 'transcrever.py');

const check = spawnSync('/bin/sh', [path.join(pluginRoot, 'scripts', 'verificar.sh'), '--json', process.env.ESTUDIO_DADOS ?? '', '.'], { encoding: 'utf8' });
const { tools, speechGpu } = JSON.parse(check.stdout || '{"tools":{}}');
const needsPython = tools.python ? {} : { skip: 'no provisioned Python (set ESTUDIO_DADOS to an installed plugin data folder)' };
// Exit 3 is decided before faster-whisper is imported, so any Python 3 will do.
const anyPython = tools.python ?? spawnSync('/bin/sh', ['-c', 'command -v python3'], { encoding: 'utf8' }).stdout.trim();
const needsAnyPython = anyPython ? {} : { skip: 'no Python 3 on this computer' };
const MODEL = process.env.ESTUDIO_MODELO_TESTE ?? 'large-v3-turbo';
const ready = tools.python && tools.ffmpeg && process.env.ESTUDIO_MODELOS;
const needsModel = ready ? {} : { skip: 'set ESTUDIO_DADOS and ESTUDIO_MODELOS (a folder holding the prepared speech model) to run a real transcription' };

// "No network" is proved, not assumed: a sitecustomize.py on PYTHONPATH replaces every way Python
// opens a connection or resolves a name with one that records the attempt in a log and fails. It
// also leaves a "loaded" mark, so a guard Python never loaded cannot pass for "nothing was tried".
function networkGuard(name) {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  const log = path.join(dir, 'tentativas.log');
  fs.writeFileSync(path.join(dir, 'sitecustomize.py'), [
    'import os, socket',
    `LOG = ${JSON.stringify(log)}`,
    'open(LOG + ".loaded", "w").close()',
    'def blocked(*args, **kwargs):',
    '    with open(LOG, "a") as f:',
    '        f.write(repr(args[1:] if args and isinstance(args[0], socket.socket) else args) + "\\n")',
    '    raise OSError("network blocked by the test")',
    'socket.socket.connect = blocked',
    'socket.socket.connect_ex = blocked',
    'socket.getaddrinfo = blocked',
    'socket.create_connection = blocked',
    '',
  ].join('\n'));
  return {
    env: { ...process.env, PYTHONPATH: dir },
    loaded: () => fs.existsSync(`${log}.loaded`),
    attempts: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : ''),
  };
}

let root;
before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio transcrição '));
});
after(() => root && fs.rmSync(root, { recursive: true, force: true }));
after(cleanup);

test('the no-network guard catches a connection attempt', needsAnyPython, () => {
  const guard = networkGuard('guarda de rede');
  const r = spawnSync(anyPython, ['-c', "import socket; socket.create_connection(('127.0.0.1', 9))"], { encoding: 'utf8', env: guard.env });
  assert.notEqual(r.status, 0);
  assert.ok(guard.loaded(), 'Python loaded the guard');
  assert.match(guard.attempts(), /127\.0\.0\.1/);
});

test('a usage error names what is missing and loads no model', needsPython, () => {
  const r = spawnSync(tools.python, [transcrever, path.join(root, 'não existe.mp4'), path.join(root, 'saída'), '--modelos', path.join(root, 'modelos')], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /video not found/);
  assert.equal(fs.existsSync(path.join(root, 'saída')), false, 'nothing written');
});

test('an empty model folder stops with exit 3, names the Preparação and writes nothing', needsAnyPython, () => {
  const clip = path.join(root, 'Gravação.mp4');
  fs.writeFileSync(clip, 'not a real video: the model check comes first');
  const models = path.join(root, 'modelos vazios');
  fs.mkdirSync(path.join(models, 'large-v3-turbo'), { recursive: true });
  const out = path.join(root, 'saída do exit 3');
  const r = spawnSync(anyPython, [transcrever, clip, out, '--modelos', models], { encoding: 'utf8' });
  assert.equal(r.status, 3, r.stderr);
  assert.match(r.stderr, /Preparação/);
  assert.equal(r.stdout, '');
  assert.equal(fs.existsSync(out), false, 'nothing written');
  assert.deepEqual(fs.readdirSync(path.join(models, 'large-v3-turbo')), [], 'the model folder stays empty: nothing is downloaded');
});

test('a model folder missing its vocabulary is not prepared either', needsAnyPython, () => {
  const clip = path.join(root, 'Terceira gravação.mp4');
  fs.writeFileSync(clip, 'x');
  const models = path.join(root, 'modelos incompletos');
  fs.mkdirSync(path.join(models, 'large-v3-turbo'), { recursive: true });
  for (const name of ['model.bin', 'config.json', 'tokenizer.json']) fs.writeFileSync(path.join(models, 'large-v3-turbo', name), '{}');
  const r = spawnSync(anyPython, [transcrever, clip, path.join(root, 'saída 3'), '--modelos', models], { encoding: 'utf8' });
  assert.equal(r.status, 3, r.stderr);
  assert.equal(fs.existsSync(path.join(root, 'saída 3')), false);
});

test('a models folder that does not exist yet is also "model not prepared", and is not created', needsAnyPython, () => {
  const clip = path.join(root, 'Outra gravação.mp4');
  fs.writeFileSync(clip, 'x');
  const models = path.join(root, 'modelos inexistentes');
  const r = spawnSync(anyPython, [transcrever, clip, path.join(root, 'saída 2'), '--modelos', models], { encoding: 'utf8' });
  assert.equal(r.status, 3, r.stderr);
  assert.equal(fs.existsSync(models), false);
});

function speechEngineStandIn(name, { card, processors }) {
  const dir = path.join(root, name);
  const log = path.join(dir, 'construcoes.jsonl');
  fs.mkdirSync(path.join(dir, 'faster_whisper'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'sitecustomize.py'), ['import os', `os.cpu_count = lambda: ${processors}`, ''].join('\n'));
  fs.writeFileSync(path.join(dir, 'faster_whisper', '__init__.py'), [
    'import json',
    `LOG = ${JSON.stringify(log)}`,
    `CARD = ${card ? 'True' : 'False'}`,
    'class Word:',
    '    def __init__(self, word, start, end):',
    '        self.word, self.start, self.end = word, start, end',
    'class Segment:',
    '    start = 0.0',
    '    text = " olá mundo"',
    '    words = [Word(" olá", 0.1, 0.5), Word(" mundo", 0.6, 1.0)]',
    'class Info:',
    '    duration = 2.0',
    'class WhisperModel:',
    '    def __init__(self, folder, device, compute_type, **options):',
    '        with open(LOG, "a", encoding="utf-8") as log:',
    '            log.write(json.dumps({"device": device, "compute_type": compute_type, **options}) + "\\n")',
    '        if device == "cuda" and not CARD:',
    '            raise RuntimeError("no NVIDIA card here")',
    '    def transcribe(self, video, **options):',
    '        return iter([Segment()]), Info()',
    '',
  ].join('\n'));
  return {
    env: { ...process.env, PYTHONPATH: dir },
    constructions: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []),
  };
}

function preparedSpeechModel(name) {
  const models = path.join(root, name, 'modelos');
  const folder = path.join(models, 'large-v3-turbo');
  fs.mkdirSync(folder, { recursive: true });
  for (const file of ['model.bin', 'config.json', 'tokenizer.json', 'vocabulary.json']) fs.writeFileSync(path.join(folder, file), '{}');
  const clip = path.join(root, name, 'fala.mp4');
  fs.writeFileSync(clip, 'not a real video: the stand-in engine never reads it');
  return { models, clip, out: path.join(root, name, 'saída') };
}

for (const [processors, threads] of [[2, 4], [6, 4], [8, 4], [12, 6], [32, 16]]) {
  test(`on the processor of a computer with ${processors} logical threads the speech model gets ${threads}, and the summary says so`, needsAnyPython, () => {
    const engine = speechEngineStandIn(`motor sem placa ${processors}`, { card: false, processors });
    const { models, clip, out } = preparedSpeechModel(`modelo sem placa ${processors}`);
    const r = spawnSync(anyPython, [transcrever, clip, out, '--modelos', models], { encoding: 'utf8', env: engine.env });
    assert.equal(r.status, 0, r.stderr);
    const summary = JSON.parse(r.stdout);
    assert.equal(summary.dispositivo, 'cpu');
    assert.equal(summary.threads, threads);
    assert.equal(engine.constructions().find(({ device }) => device === 'cpu').cpu_threads, threads);
  });
}

test('on a computer with the card the speech model stays on cuda and no processor thread count is reported', needsAnyPython, () => {
  const engine = speechEngineStandIn('motor com placa', { card: true, processors: 6 });
  const { models, clip, out } = preparedSpeechModel('modelo com placa');
  const r = spawnSync(anyPython, [transcrever, clip, out, '--modelos', models], { encoding: 'utf8', env: engine.env });
  assert.equal(r.status, 0, r.stderr);
  const summary = JSON.parse(r.stdout);
  assert.equal(summary.dispositivo, 'cuda');
  assert.equal('threads' in summary, false);
  assert.deepEqual(engine.constructions().map(({ device }) => device), ['cuda']);
  assert.equal('cpu_threads' in engine.constructions()[0], false);
});
test('several files given with --outro-video are heard by one load of the speech model, each into its own folder', needsAnyPython, () => {
  const engine = speechEngineStandIn('motor para vários arquivos', { card: true, processors: 6 });
  const { models, clip, out } = preparedSpeechModel('modelo para vários arquivos');
  const second = path.join(root, 'modelo para vários arquivos', 'segunda fala.mp4');
  const third = path.join(root, 'modelo para vários arquivos', 'terceira fala.mp4');
  fs.writeFileSync(second, 'x');
  fs.writeFileSync(third, 'x');
  const outSecond = path.join(root, 'modelo para vários arquivos', 'saída da segunda');
  const outThird = path.join(root, 'modelo para vários arquivos', 'saída da terceira');

  const r = spawnSync(anyPython, [
    transcrever, clip, out, '--modelos', models, '--outro-video', second, outSecond, '--outro-video', third, outThird,
  ], { encoding: 'utf8', env: engine.env });

  assert.equal(r.status, 0, r.stderr);
  assert.equal(engine.constructions().length, 1);
  for (const folder of [out, outSecond, outThird]) {
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder, 'palavras.json'), 'utf8')), [
      { w: 'olá', s: 0.1, e: 0.5 }, { w: 'mundo', s: 0.6, e: 1 },
    ]);
    assert.match(fs.readFileSync(path.join(folder, 'transcript.md'), 'utf8'), /^<!-- large-v3-turbo \| cuda \| 2\.000s -->/);
  }
  const summaries = r.stdout.trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(summaries.map(({ saida }) => saida), [out, outSecond, outThird]);
  assert.equal(summaries.at(-1).dispositivo, 'cuda');
});

test('a file given with --outro-video that does not exist is a usage error before any model loads, and nothing is written', needsAnyPython, () => {
  const engine = speechEngineStandIn('motor com arquivo faltando', { card: true, processors: 6 });
  const { models, clip, out } = preparedSpeechModel('modelo com arquivo faltando');
  const outMissing = path.join(root, 'modelo com arquivo faltando', 'saída do que falta');

  const r = spawnSync(anyPython, [
    transcrever, clip, out, '--modelos', models, '--outro-video', path.join(root, 'não existe.mp4'), outMissing,
  ], { encoding: 'utf8', env: engine.env });

  assert.equal(r.status, 2);
  assert.match(r.stderr, /video not found/);
  assert.equal(engine.constructions().length, 0);
  assert.equal(fs.existsSync(out), false);
  assert.equal(fs.existsSync(outMissing), false);
});

test('with no network, a real transcription writes a word-timed palavras.json and a transcript', needsModel, () => {
  // 2 s of a tone over a still frame: no speech, so any word found must still be well formed.
  const clip = path.join(root, 'Minha gravação.mp4');
  const made = spawnSync(tools.ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=gray:s=320x240:r=25:d=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-shortest', '-pix_fmt', 'yuv420p', clip,
  ], { encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  const kit = path.join(root, 'kit.json');
  fs.writeFileSync(kit, JSON.stringify({ glossario: ['Estúdio', 'Remotion'] }));

  const guard = networkGuard('sem rede');
  const out = path.join(root, 'transcricao');
  const r = spawnSync(tools.python, [transcrever, clip, out, '--modelos', process.env.ESTUDIO_MODELOS, '--kit', kit,
    '--modelo', MODEL], { encoding: 'utf8', timeout: 600000, env: guard.env });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(guard.loaded(), 'the transcription ran under the no-network guard');
  assert.equal(guard.attempts(), '', 'the transcription tried to reach the network');
  const summary = JSON.parse(r.stdout);
  assert.ok(Math.abs(summary.duracao - 2) < 0.1, `duration of the clip (got ${summary.duracao})`);
  assert.equal(summary.dispositivo, summary.dispositivo === 'cuda' ? 'cuda' : 'cpu');
  assert.equal('threads' in summary, summary.dispositivo === 'cpu');

  const words = JSON.parse(fs.readFileSync(path.join(out, 'palavras.json'), 'utf8'));
  assert.ok(Array.isArray(words));
  assert.equal(words.length, summary.palavras);
  for (const word of words) {
    assert.equal(typeof word.w, 'string');
    assert.ok(word.s <= word.e && word.e <= summary.duracao + 0.5, JSON.stringify(word));
  }
  assert.match(fs.readFileSync(path.join(out, 'transcript.md'), 'utf8'), /^<!-- .+ \| (cuda|cpu) \| 2\.\d+s -->/);
});

const needsNvidiaReady = ready && speechGpu === 'ok' ? {} : { skip: 'needs ESTUDIO_DADOS and ESTUDIO_MODELOS on a computer with an NVIDIA card whose libraries the python step installed (speechGpu "ok")' };

test('on a computer with an NVIDIA card and its libraries installed, the speech model runs on the card', needsNvidiaReady, () => {
  const clip = path.join(root, 'Gravação na placa.mp4');
  const made = spawnSync(tools.ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=gray:s=320x240:r=25:d=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-shortest', '-pix_fmt', 'yuv420p', clip,
  ], { encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  const out = path.join(root, 'transcrição na placa');
  const r = spawnSync(tools.python, [transcrever, clip, out, '--modelos', process.env.ESTUDIO_MODELOS, '--modelo', MODEL], { encoding: 'utf8', timeout: 600000 });
  assert.equal(r.status, 0, r.stderr);
  const summary = JSON.parse(r.stdout);
  assert.equal(summary.dispositivo, 'cuda');
  assert.equal('threads' in summary, false);
  assert.match(fs.readFileSync(path.join(out, 'transcript.md'), 'utf8'), /^<!-- .+ \| cuda \| 2\.\d+s -->/);
});

const spikeFolder = path.join(repoRoot, 'raw', 'research', 'canal-dark', 'alignment-spike');
const spikeVoices = [
  { voice: 'pt-BR-AntonioNeural', median: 0.030, p90: 0.100 },
  { voice: 'pt-BR-FranciscaNeural', median: 0.025, p90: 0.095 },
  { voice: 'pt-BR-ThalitaMultilingualNeural', median: 0.034, p90: 0.095 },
];
const TAKE_TO_TAKE_SECONDS = 0.01;
const WHISPER_TIMESTAMP_STEP_SECONDS = 0.02;
const uv = process.env.ESTUDIO_DADOS ? path.join(process.env.ESTUDIO_DADOS, 'runtime', 'uv', 'uv') : null;
const spikeSource = createHash('sha256')
  .update(fs.readFileSync(path.join(spikeFolder, 'roteiro.txt'))).update(fs.readFileSync(path.join(spikeFolder, 'edge_gen.py')))
  .digest('hex').slice(0, 16);
const spikeTakeCache = process.env.ESTUDIO_DADOS ? path.join(process.env.ESTUDIO_DADOS, 'cache', 'spike-takes', spikeSource) : null;
const needsSpikeSynthesizer = ready && spikeTakeCache ? {} : { skip: 'set ESTUDIO_DADOS and ESTUDIO_MODELOS to a prepared test environment (it keeps the spike\'s takes)' };

const spikeTakes = new Map();

function synthesizeSpikeTake(voice, take, boundaries) {
  if (process.env.ESTUDIO_TESTE_REDE !== '1') return `no take by ${voice} is kept in ${spikeTakeCache}; set ESTUDIO_TESTE_REDE=1 once to have the live Edge voice read the spike's script`;
  if (!fs.existsSync(uv)) return `the test environment has no uv at ${uv} to fetch the spike's synthesizer`;
  const fresh = fs.mkdtempSync(path.join(root, 'take '));
  const synthesized = spawnSync(uv, [
    'run', '--quiet', '--no-project', '--python', tools.python, '--with', 'edge-tts',
    'python', path.join(spikeFolder, 'edge_gen.py'), voice, path.join(spikeFolder, 'roteiro.txt'), path.join(fresh, 'take.mp3'), path.join(fresh, 'boundaries.json'),
  ], { encoding: 'utf8', timeout: 300000 });
  if (synthesized.status !== 0) return `the spike's synthesizer is out of reach: ${synthesized.stderr.trim().split('\n').at(-1)}`;
  fs.mkdirSync(spikeTakeCache, { recursive: true });
  fs.renameSync(path.join(fresh, 'boundaries.json'), boundaries);
  fs.copyFileSync(path.join(fresh, 'take.mp3'), `${take}.partial`);
  fs.renameSync(`${take}.partial`, take);
  return null;
}

function spikeTake(voice) {
  if (!spikeTakes.has(voice)) {
    const take = path.join(spikeTakeCache, `${voice}.mp3`);
    const boundaries = path.join(spikeTakeCache, `${voice}.boundaries.json`);
    const missing = fs.existsSync(take) && fs.existsSync(boundaries) ? null : synthesizeSpikeTake(voice, take, boundaries);
    spikeTakes.set(voice, missing ? { unreachable: missing } : { take, boundaries });
  }
  return spikeTakes.get(voice);
}

function startErrors(wordsFile, boundaries) {
  const scored = spawnSync(tools.python, [
    path.join(spikeFolder, 'analyse.py'), path.join(spikeFolder, 'roteiro.txt'), wordsFile, '--ref', boundaries,
  ], { encoding: 'utf8' });
  assert.equal(scored.status, 0, scored.stderr);
  return JSON.parse(scored.stdout);
}

for (const { voice, median, p90 } of spikeVoices) {
  test(`on the processor, spike #58's reading by ${voice} keeps its word start errors within the spike's bounds`, needsSpikeSynthesizer, (t) => {
    const reading = spikeTake(voice);
    if (reading.unreachable) return t.skip(reading.unreachable);
    const out = path.join(root, `${voice} na CPU`);
    const heard = spawnSync(tools.python, [transcrever, reading.take, out, '--modelos', process.env.ESTUDIO_MODELOS], {
      encoding: 'utf8', timeout: 600000, env: { ...process.env, CUDA_VISIBLE_DEVICES: '-1' },
    });
    assert.equal(heard.status, 0, heard.stderr);
    const summary = JSON.parse(heard.stdout);
    assert.equal(summary.dispositivo, 'cpu');
    assert.ok(Number.isInteger(summary.threads) && summary.threads >= 4, `threads (got ${summary.threads})`);

    const errors = startErrors(path.join(out, 'palavras.json'), reading.boundaries);
    t.diagnostic(`median ${errors.median_s} s, p90 ${errors.p90_s} s`);
    assert.ok(errors.median_s <= median + TAKE_TO_TAKE_SECONDS, `median start error ${errors.median_s} s against the spike's ${median} s`);
    assert.ok(errors.p90_s <= p90 + TAKE_TO_TAKE_SECONDS, `p90 start error ${errors.p90_s} s against the spike's ${p90} s`);
  });
}

const wordsIn = (text) => text.split(/\s+/).filter((part) => /[\p{L}\p{N}]/u.test(part)).length;

function cutIntoStretches({ take, boundaries }, stretches, dir) {
  const spoken = JSON.parse(fs.readFileSync(boundaries, 'utf8'));
  const lastWordOfStretch = [];
  let counted = 0;
  let target = 0;
  for (const { texto } of stretches.slice(0, -1)) {
    target += wordsIn(texto);
    const last = spoken.findIndex(({ w }) => { counted += wordsIn(w); return counted >= target; });
    assert.equal(counted, target, `the synthesizer's words line up with the planned stretches at ${target} words`);
    lastWordOfStretch.push(last);
  }
  const starts = [0, ...lastWordOfStretch.map((last) => (spoken[last].e + spoken[last + 1].s) / 2)];
  stretches.forEach((_, index) => {
    const range = index + 1 < starts.length ? ['-ss', String(starts[index]), '-to', String(starts[index + 1])] : ['-ss', String(starts[index])];
    const cut = spawnSync(tools.ffmpeg, [
      '-hide_banner', '-loglevel', 'error', '-y', '-i', take, ...range, '-ar', '24000', '-ac', '1', '-sample_fmt', 's16',
      narracaoFile(dir, `trecho-${String(index + 1).padStart(3, '0')}.wav`),
    ], { encoding: 'utf8' });
    assert.equal(cut.status, 0, cut.stderr);
  });
}

function narrateAgainAlike(dir, id) {
  const stretch = narracaoFile(dir, `trecho-${String(id).padStart(3, '0')}.wav`);
  const again = `${stretch}.de novo.wav`;
  const made = spawnSync(tools.ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-y', '-i', stretch, '-af', 'volume=0.98', '-ar', '24000', '-ac', '1', '-sample_fmt', 's16', again,
  ], { encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  fs.renameSync(again, stretch);
}

function alignOnTheProcessor(dir) {
  const aligned = runWithEnv({ CUDA_VISIBLE_DEVICES: '-1' }, 'alinhar-narracao', dir, PROJETO, VIDEO, tools.python, process.env.ESTUDIO_MODELOS);
  assert.equal(aligned.out.aligned, true);
  assert.equal(aligned.out.pronto, true);
  return JSON.parse(fs.readFileSync(narracaoFile(dir, 'alinhamento.json'), 'utf8')).palavras;
}

function startErrorsOf(palavras, voice, reading, moment) {
  const timed = path.join(root, `${voice} ${moment}.json`);
  fs.writeFileSync(timed, JSON.stringify(palavras.filter(({ estimada }) => !estimada)));
  return startErrors(timed, reading.boundaries);
}

for (const { voice, median, p90 } of spikeVoices) {
  test(`spike #58's reading by ${voice}, cut into the stretches the studio plans, is first aligned with the whole track's timings, and after one stretch is narrated again keeps the spike's bounds or the whole track's`, needsSpikeSynthesizer, (t) => {
    const reading = spikeTake(voice);
    if (reading.unreachable) return t.skip(reading.unreachable);
    const dir = videoNarrando({ roteiro: `# Pompeia\n\n${fs.readFileSync(path.join(spikeFolder, 'roteiro.txt'), 'utf8').trim()}\n` });
    const { trechos: stretches } = run('narracao', dir, PROJETO, VIDEO).out;
    assert.ok(stretches.length >= 2, 'the script is long enough to be planned as several stretches');
    cutIntoStretches(reading, stretches, dir);
    assert.equal(run('montar-narracao', dir, PROJETO, VIDEO).out.assembled, true);

    const firstAligned = alignOnTheProcessor(dir);
    fs.rmSync(narracaoFile(dir, 'fala'), { recursive: true });
    assert.deepEqual(firstAligned, alignOnTheProcessor(dir), 'a first alignment is the whole track heard once');

    narrateAgainAlike(dir, 2);
    assert.equal(run('montar-narracao', dir, PROJETO, VIDEO).out.assembled, true);
    const fixed = startErrorsOf(alignOnTheProcessor(dir), voice, reading, 'after stretch 2 narrated again');
    fs.rmSync(narracaoFile(dir, 'fala'), { recursive: true });
    const whole = startErrorsOf(alignOnTheProcessor(dir), voice, reading, 'the same narration heard whole');
    t.diagnostic(`after stretch 2 narrated again: median ${fixed.median_s} s, p90 ${fixed.p90_s} s; the same narration heard whole: median ${whole.median_s} s, p90 ${whole.p90_s} s`);
    const bound = (spike, heardWhole) => Math.max(spike, heardWhole) + TAKE_TO_TAKE_SECONDS + WHISPER_TIMESTAMP_STEP_SECONDS;
    assert.ok(fixed.median_s <= bound(median, whole.median_s), `median start error ${fixed.median_s} s against the spike's ${median} s and the whole track's ${whole.median_s} s`);
    assert.ok(fixed.p90_s <= bound(p90, whole.p90_s), `p90 start error ${fixed.p90_s} s against the spike's ${p90} s and the whole track's ${whole.p90_s} s`);
  });
}

test('the studio hands on which device heard the speech, so the Narração alignment and the Prova can name it', () => {
  const python = path.join(root, 'python que ouve na placa');
  fs.writeFileSync(python, `#!/bin/sh
mkdir -p "$3"
echo '[{"w": "olá", "s": 0.1, "e": 0.5}]' > "$3/palavras.json"
echo '{"palavras": 1, "frases": 1, "duracao": 1.0, "modelo": "large-v3-turbo", "dispositivo": "cuda", "saida": "x"}'
`);
  fs.chmodSync(python, 0o755);
  const heard = transcribe({ python, video: path.join(root, 'qualquer.mp4'), folder: path.join(root, 'ouvido'), modelos: root, idioma: 'pt' });
  assert.deepEqual(heard, { words: [{ w: 'olá', s: 0.1, e: 0.5 }], dispositivo: 'cuda' });
});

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
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { transcribe } from '../plugin/estudio/scripts/lib/referencia.mjs';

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
  assert.equal(JSON.parse(r.stdout).dispositivo, 'cuda');
  assert.match(fs.readFileSync(path.join(out, 'transcript.md'), 'utf8'), /^<!-- .+ \| cuda \| 2\.\d+s -->/);
});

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

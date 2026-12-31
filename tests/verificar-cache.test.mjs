import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { countingStub, sandboxBin, tempRoot } from './support/stand-in-programs.mjs';
import {
  changeFile, countOf, estudioFolder, OLD_REMOTION, pluginRoot, preparedComputer, REMOTION_PIN, verificar,
} from './support/computer.mjs';
import { hasWindows, windows, windowsComputer } from './support/windows-computer.mjs';

const PROGRAMS_RUN_BY_A_FULL_CHECK = ['node', 'ffmpeg', 'ffprobe', 'python'];

test('a second check with nothing changed runs no program and gives the same answer', () => {
  const machine = preparedComputer();
  const first = machine.check();
  const runsAfterFirst = machine.runs();
  assert.deepEqual(first.missing, []);
  for (const program of PROGRAMS_RUN_BY_A_FULL_CHECK) assert.equal(countOf(runsAfterFirst, program), 1, program);

  assert.deepEqual(machine.check(), first);
  assert.deepEqual(machine.check(), first);
  assert.deepEqual(machine.runs(), runsAfterFirst);
});

test('the four Python probes are one Python process, and the graphics card is asked once', () => {
  const machine = preparedComputer({ card: true });

  const answer = machine.check();

  assert.equal(answer.speechGpu, 'ok');
  assert.deepEqual(answer.missing, []);
  assert.equal(countOf(machine.runs(), 'python'), 1);
  assert.equal(countOf(machine.runs(), 'nvidia-smi'), 1);
});

test('a changed executable makes the next check probe everything again', () => {
  const machine = preparedComputer({ card: true });
  machine.check();
  const before = machine.runs();

  changeFile(machine.programs.ffprobe);
  machine.check();

  const probed = machine.runs().slice(before.length);
  for (const program of [...PROGRAMS_RUN_BY_A_FULL_CHECK, 'nvidia-smi']) assert.equal(countOf(probed, program), 1, program);
  machine.check();
  assert.equal(machine.runs().length, before.length + probed.length, 'the check after the re-probe answers from the cache again');
});

test('a Python package replaced on disk makes the next check probe everything again', () => {
  const machine = preparedComputer();
  machine.check();
  const before = machine.runs();

  changeFile(machine.packageFiles[1]);
  machine.check();

  assert.equal(countOf(machine.runs().slice(before.length), 'python'), 1);
});

test('a tool that is missing is reported again at every check, and found at once when it appears', () => {
  const machine = preparedComputer();
  assert.deepEqual(machine.check().missing, []);
  const ffmpeg = fs.readFileSync(machine.programs.ffmpeg);
  fs.rmSync(machine.programs.ffmpeg);

  assert.deepEqual(machine.check().missing, ['ffmpeg']);
  const runsAfterTheFirstReport = machine.runs().length;
  assert.deepEqual(machine.check().missing, ['ffmpeg']);
  assert.ok(machine.runs().length > runsAfterTheFirstReport, 'the second report probed again');

  fs.writeFileSync(machine.programs.ffmpeg, ffmpeg, { mode: 0o755 });
  const found = machine.check();
  assert.deepEqual(found.missing, []);
  assert.equal(found.tools.ffmpeg, machine.programs.ffmpeg);
});

test('a speech model file removed after a check is reported missing by the next one', () => {
  const machine = preparedComputer();
  machine.check();

  fs.rmSync(path.join(machine.data, 'modelos', 'large-v3-turbo', 'model.bin'));

  assert.deepEqual(machine.check().missing, ['speech-model']);
});

test('the answer follows the Estúdio asked about, not the one asked about before', () => {
  const machine = preparedComputer();
  const plain = path.join(machine.root, 'Pasta qualquer');
  fs.mkdirSync(plain);
  const outdated = estudioFolder(tempRoot(), { remotion: { remotion: OLD_REMOTION, '@remotion/cli': REMOTION_PIN } });

  assert.equal(machine.check().remotion, 'ok');
  assert.equal(machine.check(plain).remotion, 'not-an-estudio');
  assert.equal(machine.check().remotion, 'ok');
  assert.deepEqual([machine.check(outdated).remotion, machine.check(outdated).missing], ['outdated', ['remotion']]);
  assert.equal(machine.check(plain).remotion, 'not-an-estudio');
});

test('an Estúdio created after a check is seen by the next one', () => {
  const machine = preparedComputer();
  const folder = path.join(machine.root, 'Futuro Estúdio');
  fs.mkdirSync(folder);
  assert.equal(machine.check(folder).remotion, 'not-an-estudio');

  fs.writeFileSync(path.join(folder, 'estudio.json'), '{"schemaVersion": 1}\n');

  assert.equal(machine.check(folder).remotion, 'missing');
});

test('an NVIDIA card that appears after a check is seen by the next one', () => {
  const machine = preparedComputer({ packages: ['fasterWhisper', 'vosk', 'faceRuntime'] });
  assert.equal(machine.check().speechGpu, 'none');

  countingStub(path.join(machine.bin, 'nvidia-smi'), machine.log, 'echo "GPU 0: NVIDIA GeForce RTX 3060"');

  const answer = machine.check();
  assert.equal(answer.speechGpu, 'missing');
  assert.deepEqual(answer.missing, ['speech-gpu']);
});

test('yt-dlp is never started by the check and never reported missing, and its path is still answered', () => {
  const machine = preparedComputer();

  const answer = machine.check();

  assert.equal(countOf(machine.runs(), 'yt-dlp'), 0);
  assert.equal(answer.tools.ytdlp, machine.programs.ytdlp);
  fs.rmSync(machine.programs.ytdlp);
  const without = machine.check();
  assert.equal(without.tools.ytdlp, null);
  assert.deepEqual(without.missing, []);
});

test('the answer keeps its shape from the first check to the cached ones', () => {
  const machine = preparedComputer();

  const first = machine.check();
  const cached = machine.check();

  assert.deepEqual(Object.keys(first), ['os', 'missing', 'tools', 'remotion', 'remotionOnComputer', 'speechGpu']);
  assert.deepEqual(Object.keys(first.tools), ['node', 'ffmpeg', 'ffprobe', 'python', 'ytdlp']);
  assert.deepEqual(cached, first);
});

test('the session-start line is silent while nothing is missing, cached or not, and names what is missing otherwise', () => {
  const machine = preparedComputer();

  assert.equal(machine.hookLine(), '');
  assert.equal(machine.hookLine(), '');
  fs.rmSync(machine.programs.ffprobe);
  assert.match(machine.hookLine(), /missing ffprobe\./);
  assert.doesNotMatch(machine.hookLine(), /yt-dlp/);
});

test('a cache that cannot be read is ignored and replaced', () => {
  const machine = preparedComputer();
  const first = machine.check();
  fs.writeFileSync(machine.cache, 'not a cache\n');

  assert.deepEqual(machine.check(), first);
  const runs = machine.runs().length;
  assert.deepEqual(machine.check(), first);
  assert.equal(machine.runs().length, runs, 'the replacement answers from the cache');
});

test('without a stat program the check still answers in full every time', () => {
  const machine = preparedComputer();
  const root = tempRoot();
  const bareBin = sandboxBin(root);
  const env = { ...machine.env, PATH: bareBin };
  const check = () => spawnSync('/bin/sh', [verificar, '--json', machine.data, machine.estudio], { encoding: 'utf8', env });

  const first = check();
  const second = check();

  assert.equal(second.stdout, first.stdout);
  assert.equal(JSON.parse(first.stdout).missing.length, 0);
  assert.equal(countOf(machine.runs(), 'python'), 2);
  assert.equal(fs.existsSync(machine.cache), false);
});

test('a plugin data folder that cannot hold a cache never makes the check fail', () => {
  const machine = preparedComputer();
  fs.writeFileSync(path.join(machine.data, 'cache'), 'a file where the cache folder should be\n');

  const answer = machine.check();

  assert.deepEqual(answer.missing, []);
  assert.equal(answer.tools.node, machine.programs.node);
});

const READY_STEPS = ['node', 'ffmpeg', 'python', 'ytdlp', 'remotion'];
const FAILING_STEPS = ['modelo', 'vosk', 'rosto', 'voz', 'tudo'];

for (const [step, code] of [...READY_STEPS.map((name) => [name, 0]), ...FAILING_STEPS.map((name) => [name, 1])]) {
  test(`the ${step} step clears the cache when it ends with exit ${code}`, () => {
    const machine = preparedComputer();
    machine.check();
    assert.equal(fs.existsSync(machine.cache), true);

    const result = machine.install(step);

    assert.equal(result.status, code, result.stdout + result.stderr);
    assert.equal(fs.existsSync(machine.cache), false);
  });
}

test('a step that the Estúdio refuses clears the cache too', () => {
  const machine = preparedComputer();
  const plain = path.join(machine.root, 'Pasta qualquer');
  fs.mkdirSync(plain);
  machine.check();

  const result = machine.install('remotion', plain);

  assert.equal(result.status, 2);
  assert.equal(fs.existsSync(machine.cache), false);
});

test('a tool swapped under the cache without a change of size or date is seen once a Preparação step has run', () => {
  const machine = preparedComputer();
  machine.check();
  const stat = fs.statSync(machine.programs.ffprobe);
  fs.writeFileSync(machine.programs.ffprobe, `#!/bin/sh\nexit 9${' '.repeat(stat.size - '#!/bin/sh\nexit 9\n'.length)}\n`, { mode: 0o755 });
  fs.utimesSync(machine.programs.ffprobe, stat.atime, stat.mtime);
  assert.equal(fs.statSync(machine.programs.ffprobe).size, stat.size);
  assert.deepEqual(machine.check().missing, [], 'the stale cache still vouches for it');

  machine.install('node');

  assert.deepEqual(machine.check().missing, ['ffprobe']);
});

const windowsReady = hasWindows ? {} : { skip: 'powershell.exe not available' };

test('on Windows a second check with nothing changed answers from the cache, and a changed program makes the next check probe everything again', windowsReady, () => {
  const computer = windowsComputer();
  const first = computer.check();
  assert.deepEqual(first.missing, []);
  assert.equal(first.tools.python, windows(computer.programs.python));

  computer.setPythonReport({ vosk: false });
  assert.deepEqual(computer.check(), first, 'the probe would now say Vosk is missing, so a probe did not run');

  fs.chmodSync(computer.programs.ffprobe, 0o666);
  fs.appendFileSync(computer.programs.ffprobe, 'changed');
  assert.deepEqual(computer.check().missing, ['vosk'], 'the changed program made it probe again');
});

test('on Windows a tool that is missing is reported again at every check, and yt-dlp is neither run nor reported', windowsReady, () => {
  const computer = windowsComputer();
  const ffmpeg = fs.readFileSync(computer.programs.ffmpeg);
  const found = computer.check();
  assert.deepEqual(found.missing, [], 'yt-dlp here exits with an error whenever it is run');
  assert.equal(found.tools.ytdlp, windows(computer.programs.ytdlp));

  fs.rmSync(computer.programs.ffmpeg);
  assert.deepEqual(computer.check().missing, ['ffmpeg']);
  assert.deepEqual(computer.check().missing, ['ffmpeg']);
  fs.writeFileSync(computer.programs.ffmpeg, ffmpeg);
  assert.deepEqual(computer.check().missing, []);
  fs.rmSync(computer.programs.ytdlp);
  const without = computer.check();
  assert.equal(without.tools.ytdlp, null);
  assert.deepEqual(without.missing, []);
});

test('on Windows the session-start line is silent while nothing is missing, and never names yt-dlp', windowsReady, () => {
  const computer = windowsComputer();

  assert.equal(computer.hookLine(), '');
  assert.equal(computer.hookLine(), '');
  fs.rmSync(computer.programs.ffprobe);
  assert.match(computer.hookLine(), /missing ffprobe\./);
});

for (const [step, code] of [['node', 0], ['remotion', 2]]) {
  test(`on Windows the ${step} step clears the cache when it ends with exit ${code}`, windowsReady, () => {
    const computer = windowsComputer();
    const folder = path.join(computer.root, 'Pasta qualquer');
    fs.mkdirSync(folder);
    computer.check();
    assert.equal(fs.existsSync(computer.cache), true);

    const result = computer.install(step, folder);

    assert.equal(result.status, code, result.stdout + result.stderr);
    assert.equal(fs.existsSync(computer.cache), false);
  });
}

test('on Windows a step that fails clears the cache when it ends', windowsReady, () => {
  const computer = windowsComputer();
  const upstream = path.join(computer.root, 'espelho');
  fs.mkdirSync(upstream);
  fs.writeFileSync(path.join(upstream, 'model.bin'), 'bytes');
  const manifest = path.join(computer.root, 'manifesto.json');
  const url = encodeURI(`file:///${windows(path.join(upstream, 'model.bin')).replaceAll('\\', '/')}`);
  fs.writeFileSync(manifest, JSON.stringify({ sources: [{ id: 'speech-model', files: [{ name: 'config.json', sha256: '0'.repeat(64), url }] }] }));
  fs.rmSync(path.join(computer.data, 'modelos', 'large-v3-turbo', 'config.json'));
  fs.mkdirSync(path.dirname(computer.cache), { recursive: true });
  fs.writeFileSync(computer.cache, 'a cache from before\n');

  const result = computer.install('modelo', computer.estudio, `$env:ESTUDIO_MODEL_MANIFEST = '${windows(manifest)}';`);

  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.equal(fs.existsSync(computer.cache), false);
});

const python3 = spawnSync('/bin/sh', ['-c', 'command -v python3'], { encoding: 'utf8' }).stdout.trim();
const needsPython = python3 ? {} : { skip: 'no Python 3 on this computer' };

test('the Python probe answers one JSON and reports a package that prints while it loads', needsPython, () => {
  const root = tempRoot();
  const packages = path.join(root, 'site');
  for (const name of ['faster_whisper', 'vosk']) fs.mkdirSync(path.join(packages, name), { recursive: true });
  fs.writeFileSync(path.join(packages, 'faster_whisper', '__init__.py'), '');
  fs.writeFileSync(path.join(packages, 'vosk', '__init__.py'), 'import os, sys\nprint("vosk says hello")\nos.write(1, b"so does its native library\\n")\n');

  const probe = spawnSync(python3, [path.join(pluginRoot, 'scripts', 'verificar-python.py')], { encoding: 'utf8', env: { ...process.env, PYTHONPATH: packages } });

  assert.equal(probe.status, 0, probe.stderr);
  const answer = JSON.parse(probe.stdout);
  assert.deepEqual([answer.fasterWhisper, answer.vosk, answer.nvidiaLibraries], [true, true, false]);
  assert.deepEqual(answer.files, [path.join(packages, 'faster_whisper', '__init__.py'), path.join(packages, 'vosk', '__init__.py')]);
});

test('the Python probe reports the runtime of the face detector only when onnxruntime and numpy are both installed', needsPython, () => {
  const root = tempRoot();
  const packages = path.join(root, 'site');
  for (const name of ['faster_whisper', 'onnxruntime']) {
    fs.mkdirSync(path.join(packages, name), { recursive: true });
    fs.writeFileSync(path.join(packages, name, '__init__.py'), '');
  }
  const probe = () => JSON.parse(spawnSync(python3, [path.join(pluginRoot, 'scripts', 'verificar-python.py')], { encoding: 'utf8', env: { ...process.env, PYTHONPATH: packages } }).stdout);

  assert.equal(probe().faceRuntime, false, 'numpy is missing');

  fs.mkdirSync(path.join(packages, 'numpy'));
  fs.writeFileSync(path.join(packages, 'numpy', '__init__.py'), '');
  const answer = probe();

  assert.equal(answer.faceRuntime, true);
  assert.deepEqual(answer.files, ['faster_whisper', 'onnxruntime', 'numpy'].map((name) => path.join(packages, name, '__init__.py')));
});

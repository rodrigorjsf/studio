// Preparing the Criadora's computer (ticket #4): the session-start check and the no-admin
// installer. Drives plugin/estudio/scripts/verificar.sh, instalar.sh and the hook command
// registered in plugin/estudio/hooks/hooks.json as processes, with a sandboxed PATH and a
// temporary plugin data folder, and asserts only on their output, exit code and the files
// they leave behind.
//
// The speech model step (ticket #32) is driven with a manifest override
// (ESTUDIO_MODEL_MANIFEST) whose files are small fixtures served through file:// URLs, so no
// network is needed. The real download (about 2 GB) runs only with ESTUDIO_TESTE_REDE=1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { transcribeIndependently } from '../plugin/estudio/scripts/lib/referencia.mjs';
import { curlConfigRoutingEveryDownloadTo, opensslAvailable, selfSignedCertificate, serverThatDropsTheFirstDownload } from './support/dropping-server.mjs';
import { assetOf } from './support/release-assets.mjs';
import { asInstalled } from './support/mcp-session.mjs';
import { estudioFolder, filesOf, OLD_REMOTION, REMOTION_PIN, TYPESCRIPT_PIN } from './support/computer.mjs';
import {
  hasWindows, linux as wslPath, pluginMirror, windows as winPath, windowsComputer, windowsPythonStandIn,
} from './support/windows-computer.mjs';
import { pythonMarker, pythonStandIn, pythonStandInScript, sandboxBin, stub, tempRoot, tempRoots } from './support/stand-in-programs.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pluginRoot = path.join(repoRoot, 'plugin', 'estudio');
const verificar = path.join(pluginRoot, 'scripts', 'verificar.sh');
const instalar = path.join(pluginRoot, 'scripts', 'instalar.sh');
const SH = '/bin/sh';

// Words the Criadora must never read: she does not know what a terminal or a package
// manager is, and nothing she is told may send her to one.
const JARGON = /\b(brew|homebrew|winget|terminal|sudo|admin)\b/i;

// The layout the installer leaves in the plugin data folder, with stand-in programs.
function portableRuntimes(data) {
  stub(path.join(data, 'runtime', 'node', 'bin', 'node'), 'echo v22.23.3');
  stub(path.join(data, 'runtime', 'ffmpeg', 'ffmpeg'), 'echo "ffmpeg version 9.0"');
  stub(path.join(data, 'runtime', 'ffmpeg', 'ffprobe'), 'echo "ffprobe version 9.0"');
  pythonStandIn(path.join(data, 'runtime', 'python', 'bin', 'python'), { installed: ['fasterWhisper', 'vosk', 'nvidia', 'faceRuntime'] });
  stub(path.join(data, 'runtime', 'python', 'bin', 'yt-dlp'), 'echo 2026.11.23');
}

// The speech model: the file names the repo's manifest promises, the folder the Preparação
// fills, and a fixture manifest pointing at local copies (file:// URLs) with real sha256 values.
const MODEL_FOLDER = ['modelos', 'large-v3-turbo'];
const manifestFiles = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'vendor.json'), 'utf8'))
  .sources.find((source) => source.id === 'speech-model').files;
const MODEL_FILES = manifestFiles.map((file) => file.name);
const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

const LISTENER_FOLDER = ['modelos', 'vosk-model-small-pt-0.3'];
const LISTENER_PARTIAL_FOLDER = ['partial', 'local-listener'];
const LISTENER_FILES = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'vendor.json'), 'utf8'))
  .sources.find((source) => source.id === 'local-listener').files.map((file) => file.name);
const onDisk = (names) => names.map((name) => path.join(...name.split('/')));
const listenerContent = (name) => `listener bytes of ${name}\n`;

const FACE_FOLDER = ['modelos', 'rosto'];
const FACE_PARTIAL_FOLDER = ['partial', 'face-detector'];
const FACE_FILES = filesOf('face-detector');
const faceDetectorContent = (name) => `face detector bytes of ${name}\n`;

const DEPTH_FOLDER = ['modelos', 'profundidade'];
const DEPTH_FILES = filesOf('photo-depth');
const depthContent = (name) => `depth model bytes of ${name}\n`;

const fileUrl = (file) => pathToFileURL(file).href;

function mirrorFixture(root, { folder, names, contentOf, wrongSha, urlOf }) {
  const upstream = path.join(root, folder);
  fs.mkdirSync(upstream);
  const files = names.map((name) => {
    fs.writeFileSync(path.join(upstream, assetOf(name)), contentOf(name));
    return {
      name,
      sha256: wrongSha.includes(name) ? sha256('something else') : sha256(contentOf(name)),
      url: urlOf(path.join(upstream, assetOf(name))),
    };
  });
  return { upstream, files };
}

function faceDetectorFixture(root, { wrongSha = [], urlOf = fileUrl } = {}) {
  return mirrorFixture(root, { folder: 'face detector fixtures', names: FACE_FILES, contentOf: faceDetectorContent, wrongSha, urlOf });
}

function depthFixture(root, { wrongSha = [], urlOf = fileUrl } = {}) {
  return mirrorFixture(root, { folder: 'depth fixtures', names: DEPTH_FILES, contentOf: depthContent, wrongSha, urlOf });
}

function listenerFixture(root, { wrongSha = [], urlOf = fileUrl } = {}) {
  return mirrorFixture(root, { folder: 'listener fixtures', names: LISTENER_FILES, contentOf: listenerContent, wrongSha, urlOf });
}

function modelFixture(root, { wrongSha = [], wrongListenerSha = [], wrongFaceSha = [], wrongDepthSha = [] } = {}) {
  const upstream = path.join(root, 'mirror fixtures');
  fs.mkdirSync(upstream);
  const files = MODEL_FILES.map((name) => {
    const content = `fixture bytes of ${name}\n`;
    fs.writeFileSync(path.join(upstream, name), content);
    return { name, sha256: wrongSha.includes(name) ? sha256('something else') : sha256(content), url: pathToFileURL(path.join(upstream, name)).href };
  });
  const listener = listenerFixture(root, { wrongSha: wrongListenerSha });
  const faceDetector = faceDetectorFixture(root, { wrongSha: wrongFaceSha });
  const depth = depthFixture(root, { wrongSha: wrongDepthSha });
  const manifest = path.join(root, 'manifesto-teste.json');
  fs.writeFileSync(manifest, JSON.stringify({
    sources: [
      { id: 'speech-model', mode: 'mirrored', files },
      { id: 'local-listener', mode: 'mirrored', files: listener.files },
      { id: 'face-detector', mode: 'mirrored', files: faceDetector.files },
      { id: 'photo-depth', mode: 'fetched', files: depth.files },
    ],
  }, null, 2));
  return { manifest, upstream, files, listener, faceDetector };
}

function preparedFaceDetector(data) {
  const folder = path.join(data, ...FACE_FOLDER);
  fs.mkdirSync(folder, { recursive: true });
  for (const name of FACE_FILES) fs.writeFileSync(path.join(folder, name), faceDetectorContent(name));
  return folder;
}

function preparedListener(data) {
  const folder = path.join(data, ...LISTENER_FOLDER);
  for (const name of LISTENER_FILES) {
    fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    fs.writeFileSync(path.join(folder, name), listenerContent(name));
  }
  return folder;
}

// A model folder holding the fixture files, as a finished Preparação leaves it.
function preparedModel(data, upstream) {
  const folder = path.join(data, ...MODEL_FOLDER);
  fs.mkdirSync(folder, { recursive: true });
  for (const name of MODEL_FILES) fs.copyFileSync(path.join(upstream, name), path.join(folder, name));
  return folder;
}

function withProgram(bin, name) {
  fs.symlinkSync(spawnSync('/bin/sh', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim(), path.join(bin, name));
}

function withCurl(bin) {
  withProgram(bin, 'curl');
}

const OLD_TYPESCRIPT = '5.9.3';

function listFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { recursive: true }).map(String).sort();
}

function run(script, args, env) {
  const r = spawnSync(SH, [script, ...args], { encoding: 'utf8', env });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

// A fresh machine: sandboxed PATH, an empty plugin data folder, an Estúdio without
// its Remotion dependencies.
function freshMachine() {
  const root = tempRoot();
  const bin = sandboxBin(root);
  const data = path.join(root, 'plugin data');
  const estudio = estudioFolder(root);
  const env = { PATH: bin, HOME: path.join(root, 'home') };
  fs.mkdirSync(env.HOME);
  return { root, bin, data, estudio, env };
}

const json = (r) => JSON.parse(r.out);

test('on a fresh computer the check reports every missing tool and installs nothing', () => {
  const m = freshMachine();
  const r = run(verificar, ['--json', m.data, m.estudio], m.env);
  assert.equal(r.code, 0, r.err);
  const out = json(r);
  assert.deepEqual(out.missing, ['node', 'ffmpeg', 'ffprobe', 'python', 'speech-model', 'vosk', 'face-detector', 'remotion']);
  assert.deepEqual(out.tools, { node: null, ffmpeg: null, ffprobe: null, python: null, ytdlp: null });
  assert.equal(out.remotion, 'missing');
  assert.deepEqual(listFiles(m.data), []);
  assert.deepEqual(listFiles(m.estudio), ['estudio.json']);
  assert.deepEqual(listFiles(m.env.HOME), []);
});

test('portable runtimes in the plugin data folder count as installed, and nothing is reported missing', () => {
  const m = freshMachine();
  portableRuntimes(m.data);
  preparedModel(m.data, modelFixture(m.root).upstream);
  preparedListener(m.data);
  preparedFaceDetector(m.data);
  const estudio = estudioFolder(tempRoot(), { remotion: true });
  const out = json(run(verificar, ['--json', m.data, estudio], m.env));
  assert.deepEqual(out.missing, []);
  assert.equal(out.tools.node, path.join(m.data, 'runtime', 'node', 'bin', 'node'));
  assert.equal(out.tools.ffmpeg, path.join(m.data, 'runtime', 'ffmpeg', 'ffmpeg'));
  assert.equal(out.tools.ffprobe, path.join(m.data, 'runtime', 'ffmpeg', 'ffprobe'));
  assert.equal(out.tools.python, path.join(m.data, 'runtime', 'python', 'bin', 'python'));
  assert.equal(out.tools.ytdlp, path.join(m.data, 'runtime', 'python', 'bin', 'yt-dlp'));
  assert.equal(out.remotion, 'ok');
});

test('tools already on the computer are used, and a Python without faster-whisper is still missing', () => {
  const m = freshMachine();
  stub(path.join(m.bin, 'node'), 'echo v22.0.0');
  stub(path.join(m.bin, 'ffmpeg'), 'echo ffmpeg');
  stub(path.join(m.bin, 'ffprobe'), 'echo ffprobe');
  pythonStandIn(path.join(m.bin, 'python3'));
  const out = json(run(verificar, ['--json', m.data, m.estudio], m.env));
  assert.deepEqual(out.missing, ['node', 'python', 'speech-model', 'vosk', 'face-detector', 'remotion'], 'the local services server needs the portable Node');
  assert.equal(out.tools.node, path.join(m.bin, 'node'));
  assert.equal(out.tools.python, null);
});

test('a Node of the computer\'s own does not stop the node step from fetching the portable Node the local services server runs on', () => {
  const m = freshMachine(); // no curl on PATH: the download is attempted and fails
  stub(path.join(m.bin, 'node'), 'echo v22.0.0');
  const r = run(instalar, ['node', m.data, m.estudio], m.env);
  assert.doesNotMatch(r.out, /Node: já estava pronto/);
  assert.match(r.out, /baixando/);
});

test('a yt-dlp already on the computer is used', () => {
  const m = freshMachine();
  stub(path.join(m.bin, 'yt-dlp'), 'echo 2026.11.23');
  const out = json(run(verificar, ['--json', m.data, m.estudio], m.env));
  assert.equal(out.tools.ytdlp, path.join(m.bin, 'yt-dlp'));
  assert.equal(out.missing.includes('yt-dlp'), false);
});

test('a folder that is not an Estúdio yet does not report the Remotion dependencies as missing', () => {
  const m = freshMachine();
  portableRuntimes(m.data);
  preparedModel(m.data, modelFixture(m.root).upstream);
  preparedListener(m.data);
  preparedFaceDetector(m.data);
  const plain = path.join(m.root, 'Pasta qualquer');
  fs.mkdirSync(plain);
  const out = json(run(verificar, ['--json', m.data, plain], m.env));
  assert.deepEqual(out.missing, []);
  assert.equal(out.remotion, 'not-an-estudio');
});

test('the check reports the speech model as missing when any of its files is absent, and never fetches it', () => {
  const m = freshMachine();
  portableRuntimes(m.data);
  preparedListener(m.data);
  preparedFaceDetector(m.data);
  const estudio = estudioFolder(tempRoot(), { remotion: true });
  const check = () => json(run(verificar, ['--json', m.data, estudio], m.env));
  assert.deepEqual(check().missing, ['speech-model'], 'no model folder at all');

  const folder = preparedModel(m.data, modelFixture(m.root).upstream);
  assert.deepEqual(check().missing, []);
  for (const name of MODEL_FILES) {
    fs.renameSync(path.join(folder, name), path.join(folder, `${name}.parked`));
    assert.deepEqual(check().missing, ['speech-model'], `${name} absent`);
    fs.renameSync(path.join(folder, `${name}.parked`), path.join(folder, name));
  }
  assert.deepEqual(check().missing, []);
});

// The command exactly as hooks/hooks.json registers it, with the plugin root substituted
// the way Claude Code does, run by bash as Claude Code runs hooks on Mac and Linux.
function hookCommand(data) {
  const hooks = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'hooks', 'hooks.json'), 'utf8'));
  const [entry] = hooks.hooks.SessionStart;
  const [hook] = entry.hooks;
  assert.equal(hook.type, 'command');
  return asInstalled(hook.command, data);
}

// The data folder reaches the hook only through inline substitution: CLAUDE_PLUGIN_DATA is
// deliberately absent from the environment here.
function runHook(data, env, cwd) {
  const r = spawnSync('/bin/bash', ['-c', hookCommand(data)], { encoding: 'utf8', env, cwd });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

test('the session-start hook reports what is missing, in words the model can act on, and never installs', () => {
  const m = freshMachine();
  const r = runHook(m.data, { ...m.env, CLAUDE_PROJECT_DIR: m.estudio }, m.root);
  assert.equal(r.code, 0, r.err);
  for (const tool of ['node', 'ffmpeg', 'ffprobe', 'python', 'speech-model', 'vosk', 'face-detector', 'remotion']) assert.match(r.out, new RegExp(tool));
  assert.doesNotMatch(r.out, /yt-dlp/);
  assert.match(r.out, /nothing was installed/i);
  assert.doesNotMatch(r.out, JARGON);
  assert.deepEqual(listFiles(m.data), []);
  assert.deepEqual(listFiles(m.estudio), ['estudio.json']);
});

test('the session-start hook stays silent when nothing is missing', () => {
  const m = freshMachine();
  portableRuntimes(m.data);
  preparedModel(m.data, modelFixture(m.root).upstream);
  preparedListener(m.data);
  preparedFaceDetector(m.data);
  const estudio = estudioFolder(tempRoot(), { remotion: true });
  const r = runHook(m.data, { ...m.env, CLAUDE_PROJECT_DIR: estudio }, m.root);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, '');
});

function preparedMachine() {
  const m = freshMachine();
  portableRuntimes(m.data);
  preparedModel(m.data, modelFixture(m.root).upstream);
  preparedListener(m.data);
  preparedFaceDetector(m.data);
  return m;
}

test('the check reports Remotion as ok when both packages are at the template pin, and missing when they are absent', () => {
  const m = preparedMachine();
  const current = json(run(verificar, ['--json', m.data, estudioFolder(tempRoot(), { remotion: true })], m.env));
  assert.equal(current.remotion, 'ok');
  assert.deepEqual(current.missing, []);
  const absent = json(run(verificar, ['--json', m.data, estudioFolder(tempRoot())], m.env));
  assert.equal(absent.remotion, 'missing');
  assert.deepEqual(absent.missing, ['remotion']);
});

test('the check reports Remotion as outdated, and lists it in missing, when an installed Remotion package is not the template pin', () => {
  const m = preparedMachine();
  const cases = {
    'remotion older': { remotion: OLD_REMOTION, '@remotion/cli': REMOTION_PIN },
    'cli older': { remotion: REMOTION_PIN, '@remotion/cli': OLD_REMOTION },
    'both older': { remotion: OLD_REMOTION, '@remotion/cli': OLD_REMOTION },
    'both newer': { remotion: '4.9.0', '@remotion/cli': '4.9.0' },
  };
  for (const [name, versions] of Object.entries(cases)) {
    const out = json(run(verificar, ['--json', m.data, estudioFolder(tempRoot(), { remotion: versions })], m.env));
    assert.equal(out.remotion, 'outdated', name);
    assert.deepEqual(out.missing, ['remotion'], name);
  }
});

test('the check reports Remotion as outdated, and lists it in missing, when only the TypeScript of the Estúdio is not the template pin', () => {
  const m = preparedMachine();
  for (const typescript of [OLD_TYPESCRIPT, '8.0.0']) {
    const estudio = estudioFolder(tempRoot(), { remotion: { remotion: REMOTION_PIN, '@remotion/cli': REMOTION_PIN, typescript } });
    const out = json(run(verificar, ['--json', m.data, estudio], m.env));
    assert.equal(out.remotion, 'outdated', typescript);
    assert.deepEqual(out.missing, ['remotion'], typescript);
  }
});

test('the check reports Remotion as missing when the Estúdio has no TypeScript installed', () => {
  const m = preparedMachine();
  const estudio = estudioFolder(tempRoot(), { remotion: true });
  fs.rmSync(path.join(estudio, 'node_modules', 'typescript'), { recursive: true });
  const out = json(run(verificar, ['--json', m.data, estudio], m.env));
  assert.equal(out.remotion, 'missing');
  assert.deepEqual(out.missing, ['remotion']);
});

test('the check reads the installed Remotion version from a one-line package.json, and a package without a readable version is outdated', () => {
  const m = preparedMachine();
  const oneLine = (version) => {
    const estudio = estudioFolder(tempRoot(), { remotion: true });
    for (const pkg of ['remotion', '@remotion/cli']) fs.writeFileSync(path.join(estudio, 'node_modules', pkg, 'package.json'), `{"version":"${version}"}\n`);
    return json(run(verificar, ['--json', m.data, estudio], m.env)).remotion;
  };
  assert.equal(oneLine(OLD_REMOTION), 'outdated');
  assert.equal(oneLine(REMOTION_PIN), 'ok');
  const unreadable = estudioFolder(tempRoot(), { remotion: true });
  fs.writeFileSync(path.join(unreadable, 'node_modules', 'remotion', 'package.json'), '{}');
  assert.equal(json(run(verificar, ['--json', m.data, unreadable], m.env)).remotion, 'outdated');
});

test('the session-start hook names Remotion when it is outdated, and installs nothing', () => {
  const m = preparedMachine();
  const estudio = estudioFolder(tempRoot(), { remotion: { remotion: OLD_REMOTION, '@remotion/cli': OLD_REMOTION } });
  const before = listFiles(estudio);
  const r = runHook(m.data, { ...m.env, CLAUDE_PROJECT_DIR: estudio }, m.root);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /missing remotion/);
  assert.deepEqual(listFiles(estudio), before);
});

test('re-running the installer on a prepared computer downloads nothing and says so in plain Portuguese', () => {
  const m = freshMachine(); // no curl on PATH: any download attempt would fail
  portableRuntimes(m.data);
  const fixture = modelFixture(m.root);
  preparedModel(m.data, fixture.upstream);
  preparedListener(m.data);
  preparedFaceDetector(m.data);
  const estudio = estudioFolder(tempRoot(), { remotion: true });
  const before = listFiles(m.data);
  const r = run(instalar, ['tudo', m.data, estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: fixture.manifest });
  assert.equal(r.code, 0, `${r.out}${r.err}`);
  assert.match(r.out, /já estava pronto/);
  assert.match(r.out, /Computador preparado/);
  assert.doesNotMatch(r.out + r.err, JARGON);
  assert.doesNotMatch(r.out, /Voz offline/);
  assert.deepEqual(listFiles(m.data), before);
});

test('the modelo step downloads each file into the models folder, says so plainly, and leaves nothing else behind', () => {
  const m = freshMachine();
  withCurl(m.bin);
  const fixture = modelFixture(m.root);
  const r = run(instalar, ['modelo', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: fixture.manifest });
  assert.equal(r.code, 0, `${r.out}${r.err}`);
  assert.match(r.out, /Modelo de fala.*baixando/);
  for (let i = 1; i <= MODEL_FILES.length; i += 1) assert.match(r.out, new RegExp(`\\(${i} de ${MODEL_FILES.length}\\)`), 'a progress line per file');
  assert.match(r.out, /Modelo de fala: pronto\./);
  assert.doesNotMatch(r.out + r.err, JARGON);
  assert.deepEqual(listFiles(path.join(m.data, 'modelos')), [...MODEL_FILES.map((name) => path.join('large-v3-turbo', name)), 'large-v3-turbo'].sort());
  assert.equal(fs.readFileSync(path.join(m.data, ...MODEL_FOLDER, 'config.json'), 'utf8'), fs.readFileSync(path.join(fixture.upstream, 'config.json'), 'utf8'));
  assert.equal(fs.existsSync(path.join(m.data, 'tmp')), false, 'partial downloads are removed');
  assert.deepEqual(json(run(verificar, ['--json', m.data, m.estudio], m.env)).missing.includes('speech-model'), false);
});

test('a downloaded file with the wrong sha256 is deleted and reported, and the step fails', () => {
  const m = freshMachine();
  withCurl(m.bin);
  const fixture = modelFixture(m.root, { wrongSha: ['tokenizer.json'] });
  const r = run(instalar, ['modelo', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: fixture.manifest });
  assert.equal(r.code, 1, `${r.out}${r.err}`);
  assert.match(r.out + r.err, /tokenizer\.json.*corrompido.*apagado/);
  assert.doesNotMatch(r.out + r.err, JARGON);
  const folder = path.join(m.data, ...MODEL_FOLDER);
  assert.equal(fs.existsSync(path.join(folder, 'tokenizer.json')), false, 'the bad file is not kept');
  assert.equal(fs.existsSync(path.join(m.data, 'tmp')), false);
  assert.deepEqual(json(run(verificar, ['--json', m.data, m.estudio], m.env)).missing.includes('speech-model'), true);
});

test('a corrupted file already in the models folder is replaced on the next run, and only that file is fetched', () => {
  const m = freshMachine();
  withCurl(m.bin);
  const fixture = modelFixture(m.root);
  const folder = preparedModel(m.data, fixture.upstream);
  fs.writeFileSync(path.join(folder, 'model.bin'), 'half of a file');
  const untouched = fs.statSync(path.join(folder, 'config.json')).mtimeMs;
  const r = run(instalar, ['modelo', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: fixture.manifest });
  assert.equal(r.code, 0, `${r.out}${r.err}`);
  assert.match(r.out, /\(1 de 1\)/);
  assert.equal(fs.readFileSync(path.join(folder, 'model.bin'), 'utf8'), fs.readFileSync(path.join(fixture.upstream, 'model.bin'), 'utf8'));
  assert.equal(fs.statSync(path.join(folder, 'config.json')).mtimeMs, untouched);
});

test('re-running the modelo step on a prepared model downloads nothing', () => {
  const m = freshMachine(); // no curl on PATH: any download attempt would fail
  const fixture = modelFixture(m.root);
  const folder = preparedModel(m.data, fixture.upstream);
  const before = listFiles(m.data);
  const r = run(instalar, ['modelo', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: fixture.manifest });
  assert.equal(r.code, 0, `${r.out}${r.err}`);
  assert.match(r.out, /Modelo de fala: já estava pronto/);
  assert.doesNotMatch(r.out, /baixando/);
  assert.deepEqual(listFiles(m.data), before);
  assert.ok(fs.existsSync(path.join(folder, 'model.bin')));
});

// Where an interrupted model download waits for the next run (outside the models folder, which
// only ever holds verified files).
const PARTIAL_FOLDER = ['partial', 'speech-model'];

// A stand-in curl for the model step: honours -o and -w, writes the fixture file named by the
// URL's last segment, and can pause halfway (a slow link) or stop halfway (a dropped connection).
function slowCurl(bin, upstream, { pauseSeconds = 0, dropAfterHalf = false } = {}) {
  stub(path.join(bin, 'curl'), `out=; url=
while [ $# -gt 0 ]; do
  case "$1" in -o) out=$2; shift ;; -w) shift ;; -*) ;; *) url=$1 ;; esac
  shift
done
source="${upstream}/\${url##*/}"
half=$(( $(/bin/cat "$source" | /usr/bin/wc -c) / 2 ))
/usr/bin/head -c "$half" "$source" >> "$out"
${dropAfterHalf ? 'exit 18' : ''}
/bin/sleep ${pauseSeconds}
/usr/bin/tail -c +"$(( half + 1 ))" "$source" >> "$out"
printf 200`);
}

test('a model download interrupted halfway keeps what arrived, and the next run continues from there', () => {
  const m = freshMachine();
  const fixture = modelFixture(m.root);
  slowCurl(m.bin, fixture.upstream, { dropAfterHalf: true });
  const first = run(instalar, ['modelo', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: fixture.manifest });
  assert.equal(first.code, 1, `${first.out}${first.err}`);
  assert.match(first.out + first.err, /Não consegui/);
  assert.equal(fs.existsSync(path.join(m.data, ...MODEL_FOLDER, 'model.bin')), false, 'no unverified file in the models folder');
  const kept = path.join(m.data, ...PARTIAL_FOLDER, 'model.bin');
  assert.ok(fs.existsSync(kept) && fs.statSync(kept).size > 0, 'the bytes already downloaded are kept');

  // The kept bytes are replaced by a marker of the same length: only a download that continues
  // after them (instead of starting again from zero) produces the file the manifest expects.
  const upstreamBytes = fs.readFileSync(path.join(fixture.upstream, 'model.bin'));
  const marker = Buffer.alloc(fs.statSync(kept).size, 'R');
  fs.writeFileSync(kept, marker);
  const resumed = Buffer.concat([marker, upstreamBytes.subarray(marker.length)]);
  const manifest = JSON.parse(fs.readFileSync(fixture.manifest, 'utf8'));
  manifest.sources[0].files.find((f) => f.name === 'model.bin').sha256 = sha256(resumed);
  fs.writeFileSync(fixture.manifest, JSON.stringify(manifest));
  fs.rmSync(path.join(m.bin, 'curl'));
  withCurl(m.bin);

  const second = run(instalar, ['modelo', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: fixture.manifest });
  assert.equal(second.code, 0, `${second.out}${second.err}`);
  assert.match(second.out, /continuando model\.bin de onde parou/);
  assert.deepEqual(fs.readFileSync(path.join(m.data, ...MODEL_FOLDER, 'model.bin')), resumed);
  assert.equal(fs.existsSync(path.join(m.data, 'partial')), false, 'nothing is left waiting once the model is ready');
});

test('a kept partial download that does not add up to the expected file is deleted and reported, and the next run starts it again', () => {
  const m = freshMachine();
  withCurl(m.bin);
  const fixture = modelFixture(m.root);
  const kept = path.join(m.data, ...PARTIAL_FOLDER, 'model.bin');
  fs.mkdirSync(path.dirname(kept), { recursive: true });
  fs.writeFileSync(kept, 'garbage!');
  const env = { ...m.env, ESTUDIO_MODEL_MANIFEST: fixture.manifest };
  const bad = run(instalar, ['modelo', m.data, m.estudio], env);
  assert.equal(bad.code, 1, `${bad.out}${bad.err}`);
  assert.match(bad.out + bad.err, /model\.bin.*corrompido.*apagado/);
  assert.equal(fs.existsSync(kept), false);
  const again = run(instalar, ['modelo', m.data, m.estudio], env);
  assert.equal(again.code, 0, `${again.out}${again.err}`);
  assert.equal(fs.readFileSync(path.join(m.data, ...MODEL_FOLDER, 'model.bin'), 'utf8'), fs.readFileSync(path.join(fixture.upstream, 'model.bin'), 'utf8'));
});

test('while a model file downloads, a plain progress line keeps coming so the Criadora knows it has not frozen', () => {
  const m = freshMachine();
  const fixture = modelFixture(m.root);
  slowCurl(m.bin, fixture.upstream, { pauseSeconds: 3 });
  const r = run(instalar, ['modelo', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: fixture.manifest, ESTUDIO_PROGRESS_SECONDS: '1' });
  assert.equal(r.code, 0, `${r.out}${r.err}`);
  assert.match(r.out, /model\.bin: \d+ MB baixados até agora/);
  assert.doesNotMatch(r.out + r.err, JARGON);
  assert.match(r.out, /Modelo de fala: pronto\./);
});

test('stopping the Preparação in the middle of a model download also stops the download, so the next run continues a file nobody else is writing', () => {
  const m = freshMachine();
  const fixture = modelFixture(m.root);
  slowCurl(m.bin, fixture.upstream, { pauseSeconds: 3 });
  const kept = path.join(m.data, ...PARTIAL_FOLDER, 'model.bin');
  // Stop the installer 1 s in (curl has written half and is pausing), then look at the kept file
  // right away and again after curl's pause would have ended.
  const script = `"$0" "$1" modelo "$2" "$3" & pid=$!
/bin/sleep 1; kill -TERM "$pid"; wait "$pid"
/usr/bin/wc -c < "$4"; /bin/sleep 3; /usr/bin/wc -c < "$4"`;
  const r = spawnSync(SH, ['-c', script, SH, instalar, m.data, m.estudio, kept], { encoding: 'utf8', env: { ...m.env, ESTUDIO_MODEL_MANIFEST: fixture.manifest } });
  const [right, later] = r.stdout.trim().split('\n').slice(-2).map(Number);
  assert.ok(right > 0, `${r.stdout}${r.stderr}`);
  assert.equal(later, right, 'nothing keeps writing into the kept file after the Preparação stopped');
});

test('a model download that cannot start leaves nothing waiting for a next run', () => {
  const m = freshMachine(); // no curl on PATH
  const r = run(instalar, ['modelo', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: modelFixture(m.root).manifest });
  assert.equal(r.code, 1);
  assert.equal(fs.existsSync(path.join(m.data, 'partial')), false);
});

test('a model download that cannot start fails plainly and leaves no model behind', () => {
  const m = freshMachine(); // no curl on PATH
  const r = run(instalar, ['modelo', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: modelFixture(m.root).manifest });
  assert.equal(r.code, 1);
  assert.match(r.out + r.err, /Não consegui/);
  assert.equal(fs.existsSync(path.join(m.data, ...MODEL_FOLDER, 'model.bin')), false);
});

test('a download that fails stops with a plain message and leaves nothing half-installed', () => {
  const m = freshMachine(); // no curl on PATH
  const r = run(instalar, ['node', m.data, m.estudio], m.env);
  assert.notEqual(r.code, 0);
  assert.match(r.out + r.err, /Não consegui/);
  assert.doesNotMatch(r.out + r.err, JARGON);
  assert.equal(fs.existsSync(path.join(m.data, 'runtime', 'node')), false);
  assert.equal(json(run(verificar, ['--json', m.data, m.estudio], m.env)).tools.node, null);
});

function privateUv(data, { failPip = false } = {}) {
  const log = path.join(data, '..', 'uv.log');
  stub(path.join(data, 'runtime', 'uv', 'uv'), `
echo "$1 UV_CACHE_DIR=$UV_CACHE_DIR $*" >> "${log}"
case "$1" in
  --version) echo uv 0.12 ;;
  venv)
    for folder; do :; done
    mkdir -p "$folder/bin"
    printf '#!/bin/sh\\nexit 0\\n' > "$folder/bin/python"
    chmod +x "$folder/bin/python" ;;
  pip)
    ${failPip ? 'exit 1' : `printf '#!/bin/sh\\necho 2026.11.23\\n' > "${path.join(data, 'runtime', 'python', 'bin', 'yt-dlp')}"
    chmod +x "${path.join(data, 'runtime', 'python', 'bin', 'yt-dlp')}"`} ;;
esac`);
  return () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : []);
}

test('the ytdlp step installs a pinned yt-dlp into the private Python, keeps uv inside the plugin data folder, and a re-run is a no-op', () => {
  const m = freshMachine();
  portableRuntimes(m.data);
  fs.rmSync(path.join(m.data, 'runtime', 'python', 'bin', 'yt-dlp'));
  const uvCalls = privateUv(m.data);
  const first = run(instalar, ['ytdlp', m.data, m.estudio], m.env);
  assert.equal(first.code, 0, first.out + first.err);
  assert.match(first.out, /yt-dlp: pronto\./);
  assert.doesNotMatch(first.out, JARGON);
  const install = uvCalls().find((call) => call.startsWith('pip '));
  assert.match(install, /yt-dlp\[default\]==\d{4}\.\d{2}\.\d{2}/);
  assert.ok(install.includes(`UV_CACHE_DIR=${path.join(m.data, 'cache', 'uv')}`));
  assert.equal(uvCalls().some((call) => call.startsWith('venv ')), false, 'the private Python it found is reused');
  assert.equal(json(run(verificar, ['--json', m.data, m.estudio], m.env)).tools.ytdlp, path.join(m.data, 'runtime', 'python', 'bin', 'yt-dlp'));

  const callsBefore = uvCalls().length;
  const again = run(instalar, ['ytdlp', m.data, m.estudio], m.env);
  assert.equal(again.code, 0, again.out + again.err);
  assert.match(again.out, /yt-dlp: já estava pronto\./);
  assert.equal(uvCalls().length, callsBefore);
});

test('the ytdlp step creates the private Python when the computer has none, and says plainly when it cannot install', () => {
  const m = freshMachine();
  const uvCalls = privateUv(m.data);
  const ready = run(instalar, ['ytdlp', m.data, m.estudio], m.env);
  assert.equal(ready.code, 0, ready.out + ready.err);
  assert.ok(uvCalls().some((call) => call.startsWith('venv ')));
  assert.ok(fs.existsSync(path.join(m.data, 'runtime', 'python', 'bin', 'yt-dlp')));

  const broken = freshMachine();
  portableRuntimes(broken.data);
  fs.rmSync(path.join(broken.data, 'runtime', 'python', 'bin', 'yt-dlp'));
  privateUv(broken.data, { failPip: true });
  const failed = run(instalar, ['ytdlp', broken.data, broken.estudio], broken.env);
  assert.equal(failed.code, 1);
  assert.match(failed.out, /Não consegui baixar o yt-dlp/);
  assert.doesNotMatch(failed.out, JARGON);
  assert.equal(fs.existsSync(path.join(broken.data, 'runtime', 'python', 'bin', 'yt-dlp')), false);
});

function nvidiaCard(bin, { opens = true } = {}) {
  stub(path.join(bin, 'nvidia-smi'), opens ? 'echo "GPU 0: NVIDIA GeForce RTX 3060"' : 'exit 9');
}

function privatePythonWithFasterWhisper(data) {
  const python = path.join(data, 'runtime', 'python', 'bin', 'python');
  pythonStandIn(python, { installed: ['fasterWhisper', 'vosk', 'faceRuntime'] });
  return pythonMarker(python, 'nvidia');
}

function uvThatInstallsNvidiaLibraries(data, libraries, { failPip = false } = {}) {
  const log = path.join(data, '..', 'uv.log');
  stub(path.join(data, 'runtime', 'uv', 'uv'), `
echo "$1 UV_CACHE_DIR=$UV_CACHE_DIR $*" >> "${log}"
case "$1" in
  --version) echo uv 0.12 ;;
  pip) ${failPip ? 'exit 1' : `: > "${libraries}"`} ;;
esac`);
  return () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : []);
}

test('on a computer with an NVIDIA card the check asks for the graphics-card libraries of the speech model, and names the state', () => {
  const m = freshMachine();
  portableRuntimes(m.data);
  privatePythonWithFasterWhisper(m.data);
  preparedModel(m.data, modelFixture(m.root).upstream);
  preparedListener(m.data);
  preparedFaceDetector(m.data);
  const estudio = estudioFolder(tempRoot(), { remotion: true });
  const withoutCard = json(run(verificar, ['--json', m.data, estudio], m.env));
  assert.deepEqual({ missing: withoutCard.missing, speechGpu: withoutCard.speechGpu }, { missing: [], speechGpu: 'none' });

  nvidiaCard(m.bin);
  const withCard = json(run(verificar, ['--json', m.data, estudio], m.env));
  assert.deepEqual({ missing: withCard.missing, speechGpu: withCard.speechGpu }, { missing: ['speech-gpu'], speechGpu: 'missing' });

  nvidiaCard(m.bin, { opens: false });
  assert.equal(json(run(verificar, ['--json', m.data, estudio], m.env)).speechGpu, 'none', 'a card nvidia-smi cannot open counts as no card');
});

test('the python step on a computer with an NVIDIA card installs the pinned CUDA libraries into the private Python once, and the check then finds nothing missing', () => {
  const m = freshMachine();
  portableRuntimes(m.data);
  const libraries = privatePythonWithFasterWhisper(m.data);
  nvidiaCard(m.bin);
  const uvCalls = uvThatInstallsNvidiaLibraries(m.data, libraries);
  const first = run(instalar, ['python', m.data, m.estudio], m.env);
  assert.equal(first.code, 0, first.out + first.err);
  assert.match(first.out, /Placa de vídeo NVIDIA encontrada: .*1,3 GB/);
  assert.match(first.out, /Transcrição na placa de vídeo NVIDIA: pronta\./);
  assert.doesNotMatch(first.out + first.err, JARGON);
  const install = uvCalls().find((call) => call.startsWith('pip '));
  assert.match(install, /nvidia-cublas-cu12==12\.9\.2\.10 nvidia-cudnn-cu12==9\.28\.1\.4 nvidia-cuda-nvrtc-cu12==12\.9\.86$/);
  assert.ok(install.includes(`--python ${path.join(m.data, 'runtime', 'python', 'bin', 'python')}`));
  assert.ok(install.includes(`UV_CACHE_DIR=${path.join(m.data, 'cache', 'uv')}`));
  assert.equal(json(run(verificar, ['--json', m.data, m.estudio], m.env)).speechGpu, 'ok');

  const callsBefore = uvCalls().length;
  const again = run(instalar, ['python', m.data, m.estudio], m.env);
  assert.equal(again.code, 0, again.out + again.err);
  assert.match(again.out, /Transcrição na placa de vídeo NVIDIA: já estava pronta\./);
  assert.equal(uvCalls().length, callsBefore);
});

test('a computer without an NVIDIA card never downloads the CUDA libraries', () => {
  const m = freshMachine();
  portableRuntimes(m.data);
  const libraries = privatePythonWithFasterWhisper(m.data);
  const uvCalls = uvThatInstallsNvidiaLibraries(m.data, libraries);
  const r = run(instalar, ['python', m.data, m.estudio], m.env);
  assert.equal(r.code, 0, r.out + r.err);
  assert.doesNotMatch(r.out, /placa de vídeo/i);
  assert.deepEqual(uvCalls(), []);
});

test('when the CUDA libraries cannot be installed the python step still succeeds, and says the transcription stays on the processor', () => {
  const m = freshMachine();
  portableRuntimes(m.data);
  const libraries = privatePythonWithFasterWhisper(m.data);
  nvidiaCard(m.bin);
  uvThatInstallsNvidiaLibraries(m.data, libraries, { failPip: true });
  const r = run(instalar, ['python', m.data, m.estudio], m.env);
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /Não consegui baixar as bibliotecas da placa de vídeo\. A transcrição continua funcionando, só que mais devagar, no processador\./);
  assert.doesNotMatch(r.out + r.err, JARGON);
});

const vendorSources = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'vendor.json'), 'utf8')).sources;
const PIPER_VOICE_FILES = ['pt_BR-cadu-medium.onnx', 'pt_BR-cadu-medium.onnx.json', 'MODEL_CARD'];
const PIPER_VOICE_FOLDER = ['modelos', 'voz', 'pt_BR-cadu-medium'];
const RETIRED_PIPER_PARTIAL_FOLDER = ['partial', 'local-voice'];

function writeRetiredPiperVoice(data) {
  const voice = path.join(data, ...PIPER_VOICE_FOLDER);
  fs.mkdirSync(voice, { recursive: true });
  for (const name of PIPER_VOICE_FILES) fs.writeFileSync(path.join(voice, name), `piper bytes of ${name}\n`);
  const partial = path.join(data, ...RETIRED_PIPER_PARTIAL_FOLDER);
  fs.mkdirSync(partial, { recursive: true });
  fs.writeFileSync(path.join(partial, PIPER_VOICE_FILES[0]), 'cut halfway');
  return { voice, partial };
}

const KOKORO_FILES = vendorSources.find((source) => source.id === 'kokoro-voice').files.map((file) => file.name);
const KOKORO_MODEL = 'kokoro-v1.0.onnx';
const KOKORO_VECTOR = 'pm_alex.npy';
const KOKORO_FOLDER = ['modelos', 'voz', 'kokoro'];
const KOKORO_PARTIAL_FOLDER = ['partial', 'kokoro-voice'];

function voiceFixture(root, { wrongSha = [] } = {}) {
  const model = modelFixture(root);
  const upstream = path.join(root, 'voice fixtures');
  fs.mkdirSync(upstream);
  const mirrored = (names) => names.map((name) => {
    const content = `voice bytes of ${name}\n`;
    fs.writeFileSync(path.join(upstream, name), content);
    return { name, sha256: wrongSha.includes(name) ? sha256('something else') : sha256(content), url: pathToFileURL(path.join(upstream, name)).href };
  });
  const kokoroFiles = mirrored(KOKORO_FILES);
  const piperFiles = mirrored(PIPER_VOICE_FILES);
  const manifest = path.join(root, 'manifesto-voz.json');
  fs.writeFileSync(manifest, JSON.stringify({
    sources: [
      { id: 'kokoro-voice', mode: 'mirrored', files: kokoroFiles },
      { id: 'local-voice', mode: 'mirrored', files: piperFiles },
      { id: 'speech-model', mode: 'mirrored', files: model.files },
    ],
  }, null, 2));
  return { manifest, upstream, kokoroFiles, piperFiles, model };
}

const PYTHON_THAT_TRACKS_VOICE_PACKAGES = `here=$(dirname "$0")
case "$1" in
  -c)
    case "$2" in
      *importlib.metadata*)
        shift 2
        for requirement; do
          name=\${requirement%%==*}
          wanted=\${requirement#"$name"}
          wanted=\${wanted#==}
          [ -f "$here/installed/$name" ] || exit 1
          [ -z "$wanted" ] || [ "$(cat "$here/installed/$name")" = "$wanted" ] || exit 1
        done ;;
    esac ;;
esac
exit 0`;

function pythonThatTracksVoicePackages(data) {
  stub(path.join(data, 'runtime', 'python', 'bin', 'python'), PYTHON_THAT_TRACKS_VOICE_PACKAGES);
}

function uvThatInstallsVoices(data, { failOn = null } = {}) {
  const log = path.join(data, '..', 'uv.log');
  const python = path.join(data, '..', 'python-that-tracks-voice-packages');
  stub(python, PYTHON_THAT_TRACKS_VOICE_PACKAGES);
  stub(path.join(data, 'runtime', 'uv', 'uv'), `
echo "$1 UV_CACHE_DIR=$UV_CACHE_DIR $*" >> "${log}"
echo "[uv] $*"
case "$1" in
  --version) echo uv 0.12 ;;
  venv)
    for folder; do :; done
    mkdir -p "$folder/bin"
    cat "${python}" > "$folder/bin/python"
    chmod +x "$folder/bin/python" ;;
  pip)
    ${failOn ? `case "$*" in *${failOn}*) exit 1 ;; esac` : ''}
    for argument; do
      case "$argument" in */python) bin=$(dirname "$argument") ;; esac
    done
    mkdir -p "$bin/installed"
    if [ "$2" = uninstall ]; then
      for argument; do
        case "$argument" in
          pip|uninstall|--quiet|--python|*/python) ;;
          piper-tts) rm -f "$bin/installed/piper-tts" "$bin/piper" ;;
          *) rm -f "$bin/installed/$argument" ;;
        esac
      done
      exit 0
    fi
    for argument; do
      case "$argument" in
        pip|install|--quiet|--python|*/python) ;;
        *==*) printf '%s' "\${argument#*==}" > "$bin/installed/\${argument%%==*}" ;;
        *) printf resolved > "$bin/installed/$argument" ;;
      esac
    done
    case "$*" in *phonemizer*) printf '#!/bin/sh\\nexit 0\\n' > "$bin/phonemize"; chmod +x "$bin/phonemize" ;; esac
    case "$*" in *piper-tts==*) printf '#!/bin/sh\\nexit 0\\n' > "$bin/piper"; chmod +x "$bin/piper" ;; esac ;;
esac`);
  return () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : []);
}

function voiceMachine({ wrongSha = [], withPython = true, uvOptions } = {}) {
  const m = freshMachine();
  withCurl(m.bin);
  if (withPython) {
    portableRuntimes(m.data);
    pythonThatTracksVoicePackages(m.data);
  }
  const fixture = voiceFixture(m.root, { wrongSha });
  const uvCalls = uvThatInstallsVoices(m.data, uvOptions);
  const env = { ...m.env, ESTUDIO_MODEL_MANIFEST: fixture.manifest };
  return { ...m, fixture, uvCalls, env, install: () => run(instalar, ['voz', m.data, m.estudio], env) };
}

const kokoroInstallOf = (calls) => calls.find((call) => call.startsWith('pip ') && call.includes('phonemizer'));
const callsOnPiper = (calls) => calls.filter((call) => call.includes('piper-tts'));
const megabytesIn = (text) => [...text.matchAll(/cerca de (\d+) MB/g)].map((match) => Number(match[1]));

test('the voz step installs the pinned Kokoro runtime into the private Python, then the model and the pm_alex vector checked against their sha256, and nothing of Piper, and a re-run is a no-op', () => {
  const m = voiceMachine();

  const first = m.install();

  assert.equal(first.code, 0, first.out + first.err);
  assert.match(first.out, /Voz offline gratuita \(Kokoro\), o programa: pronto\./);
  assert.match(first.out, /Voz offline gratuita \(Kokoro\): pronto\./);
  assert.doesNotMatch(first.out, JARGON);
  const kokoroInstall = kokoroInstallOf(m.uvCalls());
  assert.match(kokoroInstall, /onnxruntime==\d+\.\d+\.\d+ numpy phonemizer==3\.6\.0 espeakng-loader==\d+\.\d+\.\d+$/);
  assert.ok(kokoroInstall.includes(`UV_CACHE_DIR=${path.join(m.data, 'cache', 'uv')}`));
  assert.deepEqual(callsOnPiper(m.uvCalls()), []);
  assert.ok(fs.existsSync(path.join(m.data, 'runtime', 'python', 'bin', 'phonemize')));
  assert.equal(fs.existsSync(path.join(m.data, 'runtime', 'python', 'bin', 'piper')), false);
  assert.deepEqual(listFiles(path.join(m.data, ...KOKORO_FOLDER)), [...KOKORO_FILES].sort());
  assert.deepEqual(listFiles(path.join(m.data, 'modelos', 'voz')), ['kokoro', ...KOKORO_FILES.map((name) => path.join('kokoro', name))].sort());
  for (const name of KOKORO_FILES) {
    assert.equal(fs.readFileSync(path.join(m.data, ...KOKORO_FOLDER, name), 'utf8'), fs.readFileSync(path.join(m.fixture.upstream, name), 'utf8'));
  }
  assert.equal(fs.existsSync(path.join(m.data, 'modelos', 'large-v3-turbo')), false, 'the speech model is not part of this step');
  assert.equal(fs.existsSync(path.join(m.data, 'partial')), false);
  assert.equal(fs.existsSync(path.join(m.data, 'tmp')), false);

  const callsBefore = m.uvCalls().length;
  const filesBefore = listFiles(m.data);
  const again = m.install();
  assert.equal(again.code, 0, again.out + again.err);
  assert.match(again.out, /Voz offline gratuita \(Kokoro\), o programa: já estava pronto\./);
  assert.match(again.out, /Voz offline gratuita \(Kokoro\): já estava pronto\./);
  assert.doesNotMatch(again.out, /baixando|removida/);
  assert.equal(m.uvCalls().length, callsBefore);
  assert.deepEqual(listFiles(m.data), filesBefore);
});

test('the voz step tells the Criadora the whole download size before the first download, counting only what is still missing', () => {
  const m = voiceMachine();

  const first = m.install();

  assert.equal(first.code, 0, first.out + first.err);
  const announcement = /Voz offline: baixando cerca de (\d+) MB ao todo/.exec(first.out);
  assert.ok(announcement, first.out);
  assert.ok(announcement.index < first.out.indexOf('[uv]'), 'announced before the runtime download starts');
  assert.ok(announcement.index < first.out.indexOf('baixando kokoro-v1.0.onnx'), 'announced before the model download starts');
  const parts = megabytesIn(first.out.slice(announcement.index + announcement[0].length));
  assert.equal(Number(announcement[1]), parts.reduce((sum, megabytes) => sum + megabytes, 0), 'the total is the sum of the parts');
  assert.ok(Number(announcement[1]) >= 326, 'the model alone is 326 MB');

  fs.rmSync(path.join(m.data, ...KOKORO_FOLDER, KOKORO_MODEL));
  const modelOnly = m.install();
  assert.equal(modelOnly.code, 0, modelOnly.out + modelOnly.err);
  const [total] = megabytesIn(modelOnly.out.split('\n').find((line) => line.includes('ao todo')));
  assert.deepEqual(megabytesIn(modelOnly.out).slice(1), [total], 'the one missing file is the whole announced download');
  assert.ok(modelOnly.out.indexOf('ao todo') < modelOnly.out.indexOf('baixando kokoro-v1.0.onnx'));
});

test('on a Mac the voz step pins onnxruntime to 1.23.2, the newest version with a Mac wheel, and not to the version Linux and Windows pin', () => {
  const m = voiceMachine();
  const realUname = fs.realpathSync(path.join(m.bin, 'uname'));
  fs.rmSync(path.join(m.bin, 'uname'));
  stub(path.join(m.bin, 'uname'), `case "$1" in -s) echo Darwin ;; *) exec "${realUname}" "$@" ;; esac`);

  const r = m.install();

  assert.equal(r.code, 0, r.out + r.err);
  assert.match(kokoroInstallOf(m.uvCalls()), / onnxruntime==1\.23\.2 numpy phonemizer==3\.6\.0 espeakng-loader==\d+\.\d+\.\d+$/);
});

function onAMac(m) {
  const realUname = fs.realpathSync(path.join(m.bin, 'uname'));
  fs.rmSync(path.join(m.bin, 'uname'));
  stub(path.join(m.bin, 'uname'), `case "$1" in -s) echo Darwin ;; *) exec "${realUname}" "$@" ;; esac`);
  return m;
}

test('on a Mac, which keeps Piper until the free voice is proven there, the voz step installs Piper beside Kokoro, and a re-run keeps both and downloads nothing', () => {
  const m = onAMac(voiceMachine());

  const first = m.install();

  assert.equal(first.code, 0, first.out + first.err);
  assert.deepEqual(callsOnPiper(m.uvCalls()).map((call) => call.split(' ').at(-1)), ['piper-tts==1.8.0']);
  assert.ok(fs.existsSync(path.join(m.data, 'runtime', 'python', 'bin', 'piper')));
  assert.deepEqual(listFiles(path.join(m.data, ...PIPER_VOICE_FOLDER)), [...PIPER_VOICE_FILES].sort());
  assert.deepEqual(listFiles(path.join(m.data, ...KOKORO_FOLDER)), [...KOKORO_FILES].sort());
  assert.doesNotMatch(first.out, /removida/);
  const [announced] = megabytesIn(first.out.split('\n').find((line) => line.includes('ao todo')));
  assert.equal(announced, megabytesIn(first.out.slice(first.out.indexOf('ao todo'))).reduce((sum, megabytes) => sum + megabytes, 0));

  const callsBefore = m.uvCalls().length;
  const filesBefore = listFiles(m.data);
  const again = m.install();
  assert.equal(again.code, 0, again.out + again.err);
  assert.doesNotMatch(again.out, /baixando|removida/);
  assert.equal(m.uvCalls().length, callsBefore);
  assert.deepEqual(listFiles(m.data), filesBefore);
});

test('on a Mac a Piper an earlier Preparação left stays where it is', () => {
  const m = onAMac(voiceMachine());
  assert.equal(m.install().code, 0);
  const voice = listFiles(path.join(m.data, ...PIPER_VOICE_FOLDER));

  const r = m.install();

  assert.equal(r.code, 0, r.out + r.err);
  assert.doesNotMatch(r.out, /removida/);
  assert.ok(fs.existsSync(path.join(m.data, 'runtime', 'python', 'bin', 'piper')));
  assert.deepEqual(listFiles(path.join(m.data, ...PIPER_VOICE_FOLDER)), voice);
});

test('an onnxruntime that an older Piper install left at another version is replaced by the pinned one, and nothing else is fetched again', () => {
  const m = voiceMachine();
  assert.equal(m.install().code, 0);
  const onnxruntime = path.join(m.data, 'runtime', 'python', 'bin', 'installed', 'onnxruntime');
  const pinned = fs.readFileSync(onnxruntime, 'utf8');
  fs.writeFileSync(onnxruntime, '1.23.2');
  const callsBefore = m.uvCalls().length;

  const r = m.install();

  assert.equal(r.code, 0, r.out + r.err);
  assert.equal(m.uvCalls().slice(callsBefore).filter((call) => call.startsWith('pip ')).length, 1);
  assert.match(kokoroInstallOf(m.uvCalls().slice(callsBefore)), new RegExp(`onnxruntime==${pinned.replaceAll('.', '\\.')}`));
  assert.equal(fs.readFileSync(onnxruntime, 'utf8'), pinned);
  assert.match(r.out, /Voz offline gratuita \(Kokoro\): já estava pronto\./);
});

test('the modelo step downloads only the speech model and the voz step only the voices, though one manifest lists all of them', () => {
  const m = voiceMachine();

  const model = run(instalar, ['modelo', m.data, m.estudio], m.env);
  assert.equal(model.code, 0, model.out + model.err);
  assert.deepEqual(listFiles(path.join(m.data, 'modelos')), [...MODEL_FILES.map((name) => path.join('large-v3-turbo', name)), 'large-v3-turbo'].sort());

  const voice = m.install();
  assert.equal(voice.code, 0, voice.out + voice.err);
  assert.deepEqual(listFiles(path.join(m.data, 'modelos', 'large-v3-turbo')), [...MODEL_FILES].sort());
  assert.deepEqual(listFiles(path.join(m.data, ...KOKORO_FOLDER)), [...KOKORO_FILES].sort());
  assert.equal(fs.existsSync(path.join(m.data, ...PIPER_VOICE_FOLDER)), false);
});

for (const [what, wrongName] of [
  ['a Kokoro model', KOKORO_MODEL],
  ['a pm_alex vector', KOKORO_VECTOR],
]) {
  test(`${what} with the wrong sha256 is deleted and reported, and the voz step fails`, () => {
    const m = voiceMachine({ wrongSha: [wrongName] });

    const r = m.install();

    assert.equal(r.code, 1, r.out + r.err);
    assert.match(r.out + r.err, new RegExp(`${wrongName.replaceAll('.', '\\.')}.*corrompido.*apagado`));
    assert.doesNotMatch(r.out + r.err, JARGON);
    assert.equal(fs.existsSync(path.join(m.data, ...KOKORO_FOLDER, wrongName)), false);
    assert.equal(fs.existsSync(path.join(m.data, 'tmp')), false);
    assert.equal(fs.existsSync(path.join(m.data, ...KOKORO_PARTIAL_FOLDER, wrongName)), false, 'the corrupt download is not kept for the next run');
  });
}

test('a download of the Kokoro model cut halfway is continued by the next run', () => {
  const m = voiceMachine();
  const whole = fs.readFileSync(path.join(m.fixture.upstream, KOKORO_MODEL));
  fs.mkdirSync(path.join(m.data, ...KOKORO_PARTIAL_FOLDER), { recursive: true });
  fs.writeFileSync(path.join(m.data, ...KOKORO_PARTIAL_FOLDER, KOKORO_MODEL), whole.subarray(0, 5));

  const r = m.install();

  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /continuando kokoro-v1\.0\.onnx de onde parou/);
  assert.deepEqual(fs.readFileSync(path.join(m.data, ...KOKORO_FOLDER, KOKORO_MODEL)), whole);
  assert.equal(fs.existsSync(path.join(m.data, 'partial')), false);
});

function piperLeftByAnEarlierPreparacao(data) {
  const bin = path.join(data, 'runtime', 'python', 'bin');
  stub(path.join(bin, 'piper'), 'exit 0');
  fs.mkdirSync(path.join(bin, 'installed'), { recursive: true });
  fs.writeFileSync(path.join(bin, 'installed', 'piper-tts'), '1.8.0');
  return { program: path.join(bin, 'piper'), package: path.join(bin, 'installed', 'piper-tts'), ...writeRetiredPiperVoice(data) };
}

test('a re-run of the voz step on a data folder holding Piper removes its program, its voice and its download cut halfway, keeps the Kokoro voice, and the run after that changes nothing', () => {
  const m = voiceMachine();
  assert.equal(m.install().code, 0);
  const piper = piperLeftByAnEarlierPreparacao(m.data);
  const kokoroBefore = listFiles(path.join(m.data, ...KOKORO_FOLDER));
  const callsBefore = m.uvCalls().length;

  const removing = m.install();

  assert.equal(removing.code, 0, removing.out + removing.err);
  assert.match(removing.out, /Voz offline antiga \(Piper\): removida\./);
  assert.doesNotMatch(removing.out + removing.err, JARGON);
  assert.doesNotMatch(removing.out, /baixando/);
  const uninstalls = m.uvCalls().slice(callsBefore).filter((call) => call.startsWith('pip '));
  assert.equal(uninstalls.length, 1);
  assert.match(uninstalls[0], /^pip .* pip uninstall .* piper-tts$/);
  for (const gone of [piper.program, piper.package, piper.voice, piper.partial, path.join(m.data, 'partial')]) assert.equal(fs.existsSync(gone), false, gone);
  assert.deepEqual(listFiles(path.join(m.data, ...KOKORO_FOLDER)), kokoroBefore);
  assert.deepEqual(listFiles(path.join(m.data, 'modelos', 'voz')), ['kokoro', ...KOKORO_FILES.map((name) => path.join('kokoro', name))].sort());
  assert.ok(fs.existsSync(path.join(m.data, 'runtime', 'python', 'bin', 'phonemize')));

  const callsAfter = m.uvCalls().length;
  const filesAfter = listFiles(m.data);
  const again = m.install();
  assert.equal(again.code, 0, again.out + again.err);
  assert.doesNotMatch(again.out, /removida|baixando/);
  assert.equal(m.uvCalls().length, callsAfter);
  assert.deepEqual(listFiles(m.data), filesAfter);
});

test('the voz step on a data folder that holds only Piper installs the Kokoro voice first and removes Piper last', () => {
  const m = voiceMachine();
  const piper = piperLeftByAnEarlierPreparacao(m.data);

  const r = m.install();

  assert.equal(r.code, 0, r.out + r.err);
  assert.ok(r.out.indexOf('Voz offline gratuita (Kokoro): pronto.') < r.out.indexOf('Voz offline antiga (Piper): removida.'));
  assert.equal(fs.existsSync(piper.program), false);
  assert.equal(fs.existsSync(piper.voice), false);
  assert.deepEqual(listFiles(path.join(m.data, ...KOKORO_FOLDER)), [...KOKORO_FILES].sort());
});

test('Piper stays where it is while the Kokoro runtime cannot be installed, so a failed voz step takes nothing away', () => {
  const m = voiceMachine({ uvOptions: { failOn: 'phonemizer' } });
  const piper = piperLeftByAnEarlierPreparacao(m.data);

  const r = m.install();

  assert.equal(r.code, 1);
  assert.match(r.out, /Não consegui baixar o programa da voz offline gratuita/);
  for (const kept of [piper.program, piper.package, piper.voice, piper.partial]) assert.equal(fs.existsSync(kept), true, kept);
});

test('the voz step says plainly when Piper cannot be removed, and leaves its voice files where they are', () => {
  const m = voiceMachine({ uvOptions: { failOn: 'uninstall' } });
  const piper = piperLeftByAnEarlierPreparacao(m.data);

  const r = m.install();

  assert.equal(r.code, 1);
  assert.match(r.out, /Não consegui remover a voz offline antiga/);
  assert.doesNotMatch(r.out, JARGON);
  assert.equal(fs.existsSync(piper.voice), true);
  assert.equal(fs.existsSync(path.join(m.data, 'tmp')), false);
});

test('the voz step creates the private Python when the computer has none, and says plainly when the runtime cannot be installed', () => {
  const fresh = voiceMachine({ withPython: false });
  const ready = fresh.install();
  assert.equal(ready.code, 0, ready.out + ready.err);
  assert.ok(fresh.uvCalls().some((call) => call.startsWith('venv ')));
  assert.ok(fs.existsSync(path.join(fresh.data, 'runtime', 'python', 'bin', 'phonemize')));

  const broken = voiceMachine({ uvOptions: { failOn: 'phonemizer' } });
  const failed = broken.install();
  assert.equal(failed.code, 1);
  assert.match(failed.out, /Não consegui baixar o programa da voz offline gratuita/);
  assert.doesNotMatch(failed.out, JARGON);
  assert.equal(fs.existsSync(path.join(broken.data, ...KOKORO_FOLDER)), false, 'no voice file is fetched without a runtime to use it');
});

const retryNetwork = opensslAvailable() ? {} : { skip: 'openssl is not available to give the stand-in server a certificate' };

const spawnCollected = (command, args, options) => new Promise((resolve) => {
  const child = spawn(command, args, options);
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (part) => { stdout += part; });
  child.stderr.setEncoding('utf8').on('data', (part) => { stderr += part; });
  child.on('close', (status) => resolve({ status, stdout, stderr }));
});

async function runAsync(script, args, env) {
  const { status, stdout, stderr } = await spawnCollected(SH, [script, ...args], { env });
  return { code: status, out: stdout, err: stderr };
}

function nodeTarball(root) {
  const folder = path.join(root, 'node-v22.23.3-linux-x64');
  stub(path.join(folder, 'bin', 'node'), 'echo v22.23.3');
  fs.writeFileSync(path.join(folder, 'padding.bin'), crypto.randomBytes(100_000));
  const tarball = path.join(root, 'node.tar.gz');
  assert.equal(spawnSync('tar', ['-czf', tarball, '-C', root, 'node-v22.23.3-linux-x64']).status, 0);
  return fs.readFileSync(tarball);
}

function releaseManifest(root, contents, urlOf) {
  const manifest = path.join(root, 'manifesto-rede.json');
  const files = Object.entries(contents).map(([name, content]) => ({ name, sha256: sha256(content), url: urlOf(name) }));
  fs.writeFileSync(manifest, JSON.stringify({ sources: [{ id: 'speech-model', mode: 'mirrored', files }] }, null, 2));
  return manifest;
}

const randomContents = (names) => Object.fromEntries(names.map((name) => [name, crypto.randomBytes(100_000)]));

test('the shell installer retries a curl download when the server resets the HTTP/2 stream, which curl reports as exit 92 and --retry alone does not retry', retryNetwork, async () => {
  const m = freshMachine();
  withCurl(m.bin);
  withProgram(m.bin, 'gzip');
  const server = await serverThatDropsTheFirstDownload({ files: { '*': nodeTarball(m.root) }, protocol: 'h2', certificate: selfSignedCertificate(m.root) });
  fs.writeFileSync(path.join(m.env.HOME, '.curlrc'), curlConfigRoutingEveryDownloadTo(server.port));
  try {
    const r = await runAsync(instalar, ['node', m.data, m.estudio], m.env);

    assert.equal(r.code, 0, r.out + r.err);
    assert.match(r.out, /Node: pronto\./);
    assert.ok(server.requests.length >= 2, 'the dropped first attempt was followed by another');
  } finally {
    await server.close();
  }
});

test('the shell installer retries a Release file download that the server resets halfway, and the file still matches its sha256', retryNetwork, async () => {
  const m = freshMachine();
  withCurl(m.bin);
  const contents = randomContents(MODEL_FILES);
  const manifest = releaseManifest(m.root, contents, (name) => `https://github.com/rodrigorjsf/studio/releases/download/modelo-teste/${name}`);
  const server = await serverThatDropsTheFirstDownload({ files: contents, protocol: 'h2', certificate: selfSignedCertificate(m.root) });
  fs.writeFileSync(path.join(m.env.HOME, '.curlrc'), curlConfigRoutingEveryDownloadTo(server.port));
  try {
    const r = await runAsync(instalar, ['modelo', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: manifest });

    assert.equal(r.code, 0, r.out + r.err);
    assert.match(r.out, /Modelo de fala: pronto\./);
    for (const name of MODEL_FILES) assert.deepEqual(fs.readFileSync(path.join(m.data, ...MODEL_FOLDER, name)), contents[name], name);
    assert.equal(server.requests.filter((request) => request.name === MODEL_FILES[0]).length, 2, 'the first file was asked for twice');
    assert.equal(fs.existsSync(path.join(m.data, 'partial')), false);
  } finally {
    await server.close();
  }
});

test('the check does not ask for the offline voice, which only a channel without keys needs', () => {
  const m = freshMachine();
  portableRuntimes(m.data);
  preparedModel(m.data, modelFixture(m.root).upstream);
  preparedListener(m.data);
  preparedFaceDetector(m.data);
  const estudio = estudioFolder(tempRoot(), { remotion: true });

  const out = json(run(verificar, ['--json', m.data, estudio], m.env));

  assert.deepEqual(out.missing, []);
});

const PYTHON_THAT_TRACKS_PACKAGES = pythonStandInScript();

function pythonThatTracksPackages(data, { fasterWhisper = true, vosk = false, faceRuntime = true } = {}) {
  pythonStandIn(path.join(data, 'runtime', 'python', 'bin', 'python'), { installed: [...(fasterWhisper ? ['fasterWhisper'] : []), ...(vosk ? ['vosk'] : []), ...(faceRuntime ? ['faceRuntime'] : [])] });
}

function uvThatInstallsPackages(data, { failOn = null } = {}) {
  const log = path.join(data, '..', 'uv.log');
  const python = path.join(data, '..', 'python-that-tracks-packages');
  stub(python, PYTHON_THAT_TRACKS_PACKAGES);
  stub(path.join(data, 'runtime', 'uv', 'uv'), `
echo "$1 UV_CACHE_DIR=$UV_CACHE_DIR $*" >> "${log}"
case "$1" in
  --version) echo uv 0.12 ;;
  venv)
    for folder; do :; done
    mkdir -p "$folder/bin"
    cat "${python}" > "$folder/bin/python"
    chmod +x "$folder/bin/python" ;;
  pip)
    ${failOn ? `case "$*" in *${failOn}*) exit 1 ;; esac` : ''}
    for argument; do
      case "$argument" in */python) bin=$(dirname "$argument") ;; esac
    done
    case "$*" in *faster-whisper*) : > "$bin/faster-whisper-installed" ;; esac
    case "$*" in *vosk==*) : > "$bin/vosk-installed" ;; esac
    case "$*" in *onnxruntime==*) : > "$bin/face-runtime-installed" ;; esac ;;
esac`);
  return () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : []);
}

test('the vosk step installs a pinned second listener into the private Python, then its model files checked against their sha256, and a re-run is a no-op', () => {
  const m = freshMachine();
  withCurl(m.bin);
  portableRuntimes(m.data);
  pythonThatTracksPackages(m.data);
  const uvCalls = uvThatInstallsPackages(m.data);
  const fixture = modelFixture(m.root);
  const env = { ...m.env, ESTUDIO_MODEL_MANIFEST: fixture.manifest };

  const first = run(instalar, ['vosk', m.data, m.estudio], env);

  assert.equal(first.code, 0, first.out + first.err);
  assert.match(first.out, /Segundo ouvinte \(Vosk\), o programa: pronto\./);
  assert.match(first.out, /Modelo do segundo ouvinte: pronto\./);
  assert.doesNotMatch(first.out, JARGON);
  const install = uvCalls().find((call) => call.startsWith('pip '));
  assert.match(install, /vosk==\d+\.\d+\.\d+/);
  assert.ok(install.includes(`UV_CACHE_DIR=${path.join(m.data, 'cache', 'uv')}`));
  assert.deepEqual(listFiles(path.join(m.data, ...LISTENER_FOLDER)), [...onDisk(LISTENER_FILES), 'ivector'].sort());
  for (const name of ['final.mdl', 'ivector/final.ie']) {
    assert.equal(fs.readFileSync(path.join(m.data, ...LISTENER_FOLDER, ...name.split('/')), 'utf8'), listenerContent(name));
  }
  assert.equal(fs.existsSync(path.join(m.data, 'modelos', 'large-v3-turbo')), false, 'the speech model is not part of this step');
  assert.equal(fs.existsSync(path.join(m.data, 'partial')), false);
  assert.equal(fs.existsSync(path.join(m.data, 'tmp')), false);
  assert.equal(json(run(verificar, ['--json', m.data, m.estudio], m.env)).missing.includes('vosk'), false);

  const callsBefore = uvCalls().length;
  const filesBefore = listFiles(m.data);
  const again = run(instalar, ['vosk', m.data, m.estudio], env);
  assert.equal(again.code, 0, again.out + again.err);
  assert.match(again.out, /Segundo ouvinte \(Vosk\), o programa: já estava pronto\./);
  assert.match(again.out, /Modelo do segundo ouvinte: já estava pronto\./);
  assert.doesNotMatch(again.out, /baixando/);
  assert.equal(uvCalls().length, callsBefore);
  assert.deepEqual(listFiles(m.data), filesBefore);
});

test('the vosk step on a computer without the private Python makes it with faster-whisper first, so one Python holds both listeners', () => {
  const m = freshMachine();
  withCurl(m.bin);
  const uvCalls = uvThatInstallsPackages(m.data);

  const r = run(instalar, ['vosk', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: modelFixture(m.root).manifest });

  assert.equal(r.code, 0, r.out + r.err);
  assert.equal(uvCalls().filter((call) => call.startsWith('venv ')).length, 1);
  const installs = uvCalls().filter((call) => call.startsWith('pip '));
  assert.equal(installs.length, 2);
  assert.match(installs[0], /faster-whisper==/);
  assert.match(installs[1], /vosk==/);
  assert.equal(json(run(verificar, ['--json', m.data, m.estudio], m.env)).missing.includes('vosk'), false);
});

test('a model file with the wrong sha256 is deleted and reported, and the vosk step fails', () => {
  const m = freshMachine();
  withCurl(m.bin);
  portableRuntimes(m.data);
  pythonThatTracksPackages(m.data);
  uvThatInstallsPackages(m.data);
  const fixture = modelFixture(m.root, { wrongListenerSha: ['ivector/final.ie'] });

  const r = run(instalar, ['vosk', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: fixture.manifest });

  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.out + r.err, /ivector\/final\.ie.*corrompido.*apagado/);
  assert.doesNotMatch(r.out + r.err, JARGON);
  assert.equal(fs.existsSync(path.join(m.data, ...LISTENER_FOLDER, 'ivector', 'final.ie')), false);
  assert.equal(fs.existsSync(path.join(m.data, 'tmp')), false);
  assert.equal(json(run(verificar, ['--json', m.data, m.estudio], m.env)).missing.includes('vosk'), true);
});

test('a model file in a folder of the model, cut halfway, is continued by the next run', () => {
  const m = freshMachine();
  withCurl(m.bin);
  portableRuntimes(m.data);
  pythonThatTracksPackages(m.data);
  uvThatInstallsPackages(m.data);
  const fixture = modelFixture(m.root);
  const name = 'ivector/final.ie';
  const whole = fs.readFileSync(path.join(fixture.listener.upstream, assetOf(name)));
  fs.mkdirSync(path.join(m.data, ...LISTENER_PARTIAL_FOLDER), { recursive: true });
  fs.writeFileSync(path.join(m.data, ...LISTENER_PARTIAL_FOLDER, assetOf(name)), whole.subarray(0, 5));

  const r = run(instalar, ['vosk', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: fixture.manifest });

  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /continuando ivector\/final\.ie de onde parou/);
  assert.deepEqual(fs.readFileSync(path.join(m.data, ...LISTENER_FOLDER, 'ivector', 'final.ie')), whole);
  assert.equal(fs.existsSync(path.join(m.data, 'partial')), false);
});

test('the vosk step says plainly when the package cannot be installed, and fetches no model file without it', () => {
  const m = freshMachine();
  withCurl(m.bin);
  portableRuntimes(m.data);
  pythonThatTracksPackages(m.data);
  uvThatInstallsPackages(m.data, { failOn: 'vosk' });

  const r = run(instalar, ['vosk', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: modelFixture(m.root).manifest });

  assert.equal(r.code, 1);
  assert.match(r.out, /Não consegui baixar o programa do segundo ouvinte/);
  assert.doesNotMatch(r.out, JARGON);
  assert.equal(fs.existsSync(path.join(m.data, ...LISTENER_FOLDER)), false);
  assert.equal(json(run(verificar, ['--json', m.data, m.estudio], m.env)).missing.includes('vosk'), true);
});

test('the check lists vosk in missing when the package or any model file is absent, and not when both are there', () => {
  const m = freshMachine();
  portableRuntimes(m.data);
  preparedModel(m.data, modelFixture(m.root).upstream);
  preparedFaceDetector(m.data);
  const estudio = estudioFolder(tempRoot(), { remotion: true });
  const check = () => json(run(verificar, ['--json', m.data, estudio], m.env)).missing;
  assert.deepEqual(check(), ['vosk'], 'no model folder at all');

  const folder = preparedListener(m.data);
  assert.deepEqual(check(), []);
  for (const name of LISTENER_FILES) {
    const file = path.join(folder, ...name.split('/'));
    fs.renameSync(file, `${file}.parked`);
    assert.deepEqual(check(), ['vosk'], `${name} absent`);
    fs.renameSync(`${file}.parked`, file);
  }

  pythonThatTracksPackages(m.data, { fasterWhisper: true, vosk: false });
  assert.deepEqual(check(), ['vosk'], 'the model is there but the package is not');
  pythonThatTracksPackages(m.data, { fasterWhisper: true, vosk: true });
  assert.deepEqual(check(), []);
});

test('the rosto step installs the runtime of the face detector into the private Python, then the model and its licence checked against their sha256, and a re-run is a no-op', () => {
  const m = freshMachine();
  withCurl(m.bin);
  portableRuntimes(m.data);
  pythonThatTracksPackages(m.data, { faceRuntime: false });
  const uvCalls = uvThatInstallsPackages(m.data);
  const fixture = modelFixture(m.root);
  const env = { ...m.env, ESTUDIO_MODEL_MANIFEST: fixture.manifest };

  const first = run(instalar, ['rosto', m.data, m.estudio], env);

  assert.equal(first.code, 0, first.out + first.err);
  assert.match(first.out, /Detector de rosto, o programa: pronto\./);
  assert.match(first.out, /Modelo do detector de rosto: pronto\./);
  assert.doesNotMatch(first.out + first.err, JARGON);
  const install = uvCalls().find((call) => call.startsWith('pip '));
  assert.match(install, /onnxruntime==\d+\.\d+\.\d+/);
  assert.match(install, / numpy( |$)/);
  assert.ok(install.includes(`UV_CACHE_DIR=${path.join(m.data, 'cache', 'uv')}`));
  assert.deepEqual(listFiles(path.join(m.data, ...FACE_FOLDER)), [...FACE_FILES].sort());
  for (const name of FACE_FILES) assert.equal(fs.readFileSync(path.join(m.data, ...FACE_FOLDER, name), 'utf8'), faceDetectorContent(name));
  assert.equal(fs.existsSync(path.join(m.data, 'modelos', 'large-v3-turbo')), false, 'the speech model is not part of this step');
  assert.equal(fs.existsSync(path.join(m.data, 'partial')), false);
  assert.equal(fs.existsSync(path.join(m.data, 'tmp')), false);
  assert.equal(json(run(verificar, ['--json', m.data, m.estudio], m.env)).missing.includes('face-detector'), false);

  const callsBefore = uvCalls().length;
  const filesBefore = listFiles(m.data);
  const again = run(instalar, ['rosto', m.data, m.estudio], env);
  assert.equal(again.code, 0, again.out + again.err);
  assert.match(again.out, /Detector de rosto, o programa: já estava pronto\./);
  assert.match(again.out, /Modelo do detector de rosto: já estava pronto\./);
  assert.doesNotMatch(again.out, /baixando/);
  assert.equal(uvCalls().length, callsBefore);
  assert.deepEqual(listFiles(m.data), filesBefore);
});

test('the rosto step on a computer without the private Python makes it with faster-whisper first, so one Python holds every package', () => {
  const m = freshMachine();
  withCurl(m.bin);
  const uvCalls = uvThatInstallsPackages(m.data);

  const r = run(instalar, ['rosto', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: modelFixture(m.root).manifest });

  assert.equal(r.code, 0, r.out + r.err);
  assert.equal(uvCalls().filter((call) => call.startsWith('venv ')).length, 1);
  const installs = uvCalls().filter((call) => call.startsWith('pip '));
  assert.equal(installs.length, 2);
  assert.match(installs[0], /faster-whisper==/);
  assert.match(installs[1], /onnxruntime==/);
  assert.equal(json(run(verificar, ['--json', m.data, m.estudio], m.env)).missing.includes('face-detector'), false);
});

test('a face detector file with the wrong sha256 is deleted and reported, and the rosto step fails', () => {
  const m = freshMachine();
  withCurl(m.bin);
  portableRuntimes(m.data);
  pythonThatTracksPackages(m.data);
  uvThatInstallsPackages(m.data);
  const fixture = modelFixture(m.root, { wrongFaceSha: ['LICENSE'] });

  const r = run(instalar, ['rosto', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: fixture.manifest });

  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.out + r.err, /LICENSE.*corrompido.*apagado/);
  assert.doesNotMatch(r.out + r.err, JARGON);
  assert.equal(fs.existsSync(path.join(m.data, ...FACE_FOLDER, 'LICENSE')), false);
  assert.equal(fs.existsSync(path.join(m.data, 'tmp')), false);
  assert.equal(json(run(verificar, ['--json', m.data, m.estudio], m.env)).missing.includes('face-detector'), true);
});

test('a face detector file cut halfway is continued by the next run', () => {
  const m = freshMachine();
  withCurl(m.bin);
  portableRuntimes(m.data);
  pythonThatTracksPackages(m.data);
  uvThatInstallsPackages(m.data);
  const fixture = modelFixture(m.root);
  const model = FACE_FILES[0];
  const whole = fs.readFileSync(path.join(fixture.faceDetector.upstream, model));
  fs.mkdirSync(path.join(m.data, ...FACE_PARTIAL_FOLDER), { recursive: true });
  fs.writeFileSync(path.join(m.data, ...FACE_PARTIAL_FOLDER, model), whole.subarray(0, 5));

  const r = run(instalar, ['rosto', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: fixture.manifest });

  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, new RegExp(`continuando ${model.replaceAll('.', '\\.')} de onde parou`));
  assert.deepEqual(fs.readFileSync(path.join(m.data, ...FACE_FOLDER, model)), whole);
  assert.equal(fs.existsSync(path.join(m.data, 'partial')), false);
});

test('the rosto step says plainly when the runtime cannot be installed, and fetches no model file without it', () => {
  const m = freshMachine();
  withCurl(m.bin);
  portableRuntimes(m.data);
  pythonThatTracksPackages(m.data, { faceRuntime: false });
  uvThatInstallsPackages(m.data, { failOn: 'onnxruntime' });

  const r = run(instalar, ['rosto', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: modelFixture(m.root).manifest });

  assert.equal(r.code, 1);
  assert.match(r.out, /Não consegui baixar o programa do detector de rosto/);
  assert.doesNotMatch(r.out, JARGON);
  assert.equal(fs.existsSync(path.join(m.data, ...FACE_FOLDER)), false);
  assert.equal(json(run(verificar, ['--json', m.data, m.estudio], m.env)).missing.includes('face-detector'), true);
});

test('the profundidade step prepares the runtime the face detector shares and the depth model, only when asked, and a re-run is a no-op', () => {
  const m = freshMachine();
  withCurl(m.bin);
  portableRuntimes(m.data);
  pythonThatTracksPackages(m.data, { faceRuntime: false });
  const uvCalls = uvThatInstallsPackages(m.data);
  const env = { ...m.env, ESTUDIO_MODEL_MANIFEST: modelFixture(m.root).manifest };
  const missingBefore = json(run(verificar, ['--json', m.data, m.estudio], m.env)).missing;

  const first = run(instalar, ['profundidade', m.data, m.estudio], env);

  assert.equal(first.code, 0, first.out + first.err);
  assert.match(first.out, /Profundidade das fotos: pronto\./);
  assert.doesNotMatch(first.out + first.err, JARGON);
  assert.match(uvCalls().find((call) => call.startsWith('pip ')), /onnxruntime==\d+\.\d+\.\d+ numpy/);
  assert.deepEqual(listFiles(path.join(m.data, ...DEPTH_FOLDER)), DEPTH_FILES);
  for (const name of DEPTH_FILES) assert.equal(fs.readFileSync(path.join(m.data, ...DEPTH_FOLDER, name), 'utf8'), depthContent(name));
  assert.equal(missingBefore.some((name) => /depth|profundidade/.test(name)), false, 'the check never asks for it by itself');

  const callsBefore = uvCalls().length;
  const again = run(instalar, ['profundidade', m.data, m.estudio], env);
  assert.equal(again.code, 0, again.out + again.err);
  assert.match(again.out, /Profundidade das fotos: já estava pronto\./);
  assert.equal(uvCalls().length, callsBefore);
});

test('a depth model with the wrong sha256 is deleted and reported, and the profundidade step fails', () => {
  const m = freshMachine();
  withCurl(m.bin);
  portableRuntimes(m.data);
  pythonThatTracksPackages(m.data);
  uvThatInstallsPackages(m.data);

  const r = run(instalar, ['profundidade', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: modelFixture(m.root, { wrongDepthSha: DEPTH_FILES }).manifest });

  assert.equal(r.code, 1, r.out + r.err);
  assert.match(r.out + r.err, /model-small\.onnx.*corrompido.*apagado/);
  assert.equal(fs.existsSync(path.join(m.data, ...DEPTH_FOLDER, DEPTH_FILES[0])), false);
});

test('the check lists face-detector in missing when the runtime or any file of the model is absent, and not when both are there', () => {
  const m = freshMachine();
  portableRuntimes(m.data);
  preparedModel(m.data, modelFixture(m.root).upstream);
  preparedListener(m.data);
  const estudio = estudioFolder(tempRoot(), { remotion: true });
  const check = () => json(run(verificar, ['--json', m.data, estudio], m.env)).missing;
  assert.deepEqual(check(), ['face-detector'], 'no model folder at all');

  const folder = preparedFaceDetector(m.data);
  assert.deepEqual(check(), []);
  for (const name of FACE_FILES) {
    const file = path.join(folder, name);
    fs.renameSync(file, `${file}.parked`);
    assert.deepEqual(check(), ['face-detector'], `${name} absent`);
    fs.renameSync(`${file}.parked`, file);
  }

  pythonThatTracksPackages(m.data, { fasterWhisper: true, vosk: true, faceRuntime: false });
  assert.deepEqual(check(), ['face-detector'], 'the model is there but the runtime is not');
  pythonThatTracksPackages(m.data, { fasterWhisper: true, vosk: true, faceRuntime: true });
  assert.deepEqual(check(), []);
});

test('the tudo step installs the face detector after the second listener, Remotion beside them, and the check then finds nothing missing', () => {
  const m = freshMachine();
  withCurl(m.bin);
  portableRuntimes(m.data);
  pythonThatTracksPackages(m.data, { vosk: true, faceRuntime: false });
  uvThatInstallsPackages(m.data);
  const fixture = modelFixture(m.root);
  preparedModel(m.data, fixture.upstream);
  preparedListener(m.data);
  const estudio = estudioFolder(tempRoot(), { remotion: true });

  const r = run(instalar, ['tudo', m.data, estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: fixture.manifest });

  assert.equal(r.code, 0, r.out + r.err);
  const order = ['Segundo ouvinte (Vosk), o programa', 'Detector de rosto, o programa: pronto.', 'Modelo do detector de rosto: pronto.'];
  const positions = order.map((fragment) => r.out.indexOf(fragment));
  assert.ok(positions.every((position) => position >= 0), `every line is there: ${positions}`);
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, 'in that order');
  assert.ok(r.out.includes('Remotion: já estava pronto.'));
  assert.equal(r.out.trimEnd().split('\n').at(-1), 'Computador preparado para editar vídeos.');
  assert.deepEqual(json(run(verificar, ['--json', m.data, estudio], m.env)).missing, []);
});

const needsPython = spawnSync('/bin/sh', ['-c', 'command -v python3']).status === 0 ? {} : { skip: 'no Python 3 on this computer' };

const VOSK_STAND_IN = `import json
import os

LISTED = ${JSON.stringify(LISTENER_FILES)}


def SetLogLevel(level):
    pass


class Model:
    def __init__(self, folder):
        absent = [name for name in LISTED if not os.path.isfile(os.path.join(folder, name))]
        if absent:
            raise SystemExit("model files absent: " + ", ".join(absent))


class KaldiRecognizer:
    def __init__(self, model, rate):
        pass

    def SetWords(self, enabled):
        pass

    def AcceptWaveform(self, chunk):
        return False

    def Result(self):
        return "{}"

    def FinalResult(self):
        return json.dumps({"result": [{"word": "olá", "start": 0.1, "end": 0.4}]})
`;

function silentWav(seconds = 1, rate = 16000) {
  const samples = Buffer.alloc(rate * 2 * seconds);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + samples.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(samples.length, 40);
  return Buffer.concat([header, samples]);
}

test('the model the vosk step lays down is the one the second listener finds, so the Prova sync check stops answering speech-model-missing', needsPython, () => {
  const m = freshMachine();
  withCurl(m.bin);
  portableRuntimes(m.data);
  pythonThatTracksPackages(m.data);
  uvThatInstallsPackages(m.data);
  const modules = path.join(m.root, 'stand-in modules');
  fs.mkdirSync(modules);
  fs.writeFileSync(path.join(modules, 'vosk.py'), VOSK_STAND_IN);
  const anyPython = spawnSync('/bin/sh', ['-c', 'command -v python3'], { encoding: 'utf8' }).stdout.trim();
  const python = path.join(m.root, 'python-with-vosk');
  stub(python, `PYTHONPATH="${modules}" exec "${anyPython}" "$@"`);
  const audio = path.join(m.root, 'tom.wav');
  fs.writeFileSync(audio, silentWav());
  const listen = () => transcribeIndependently({ python, video: audio, folder: path.join(m.root, 'saida'), modelos: path.join(m.data, 'modelos'), idioma: 'pt' });

  assert.equal(listen().reason, 'speech-model-missing');
  const installed = run(instalar, ['vosk', m.data, m.estudio], { ...m.env, ESTUDIO_MODEL_MANIFEST: modelFixture(m.root).manifest });
  assert.equal(installed.code, 0, installed.out + installed.err);

  const heard = listen();
  assert.equal(heard.reason, undefined, heard.message);
  assert.deepEqual(heard.words, [{ w: 'olá', s: 0.1, e: 0.4 }]);
});

const NPM_STUB = `
const fs = require('node:fs');
const path = require('node:path');
const manifest = JSON.parse(fs.readFileSync('package.json', 'utf8').replace(/^\\uFEFF/, ''));
const { dependencies, devDependencies } = manifest;
const log = process.env.NPM_STUB_LOG;
const earlierCalls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\\n').length : 0;
fs.appendFileSync(log, JSON.stringify({
  args: process.argv.slice(2),
  dependencies,
  devDependencies,
  at: Date.now(),
  fetchRetries: process.env.npm_config_fetch_retries,
  fetchTimeout: process.env.npm_config_fetch_timeout,
}) + '\\n');
if (earlierCalls < Number(process.env.NPM_STUB_FAILURES ?? 0)) {
  process.stderr.write('npm error code ETIMEDOUT\\nnpm error errno ETIMEDOUT\\n');
  process.exit(1);
}
for (const [name, version] of Object.entries({ ...devDependencies, ...dependencies })) {
  fs.mkdirSync(path.join('node_modules', name), { recursive: true });
  fs.writeFileSync(path.join('node_modules', name, 'package.json'), JSON.stringify({ name, version }));
}
`;

const loggedNpmCalls = (log) => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []);

function withNpmStandIn(m) {
  const nodeHome = path.join(m.data, 'runtime', 'node');
  const node = path.join(nodeHome, 'bin', 'node');
  fs.mkdirSync(path.dirname(node), { recursive: true });
  fs.rmSync(node, { force: true });
  fs.symlinkSync(process.execPath, node);
  const npmCli = path.join(nodeHome, 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js');
  fs.mkdirSync(path.dirname(npmCli), { recursive: true });
  fs.writeFileSync(npmCli, NPM_STUB);
  const npmLog = path.join(m.root, 'npm-calls.jsonl');
  return { ...m, calls: () => loggedNpmCalls(npmLog), env: { ...m.env, NPM_STUB_LOG: npmLog } };
}

const remotionInstaller = () => withNpmStandIn(freshMachine());

function estudioWithManifest(root, manifestText, { remotion } = {}) {
  const dir = estudioFolder(root, { remotion });
  fs.writeFileSync(path.join(dir, 'package.json'), manifestText);
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src', 'index.ts'), 'export const sceneOfHers = 1;\n');
  fs.mkdirSync(path.join(dir, 'projetos', 'Meu Vídeo'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'projetos', 'Meu Vídeo', 'video.md'), 'her words\n');
  return dir;
}

function filesOutsideNodeModules(dir) {
  const files = {};
  for (const name of listFiles(dir)) {
    if (name.split(path.sep)[0] === 'node_modules' || fs.statSync(path.join(dir, name)).isDirectory()) continue;
    files[name] = fs.readFileSync(path.join(dir, name), 'utf8');
  }
  return files;
}

const OLD_ESTUDIO_MANIFEST = `{
  "name": "meu-estudio",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "remotion": "remotion studio src/index.ts"
  },
  "dependencies": {
    "@remotion/cli": "${OLD_REMOTION}",
    "@remotion/media": "${OLD_REMOTION}",
    "lodash": "4.17.21",
    "react": "19.2.4",
    "remotion": "${OLD_REMOTION}"
  },
  "devDependencies": {
    "@remotion/eslint-plugin": "${OLD_REMOTION}",
    "typescript": "5.9.3"
  },
  "customKey": { "kept": [1, 2, 3] }
}
`;

const withTemplatePin = (text) => text
  .replaceAll(`"${OLD_REMOTION}"`, `"${REMOTION_PIN}"`)
  .replaceAll(`"typescript": "${OLD_TYPESCRIPT}"`, `"typescript": "${TYPESCRIPT_PIN}"`);

test('the remotion step on an outdated Estúdio sets every Remotion dependency to the template pin, changes nothing else, then installs', () => {
  const m = remotionInstaller();
  const estudio = estudioWithManifest(tempRoot(), OLD_ESTUDIO_MANIFEST, { remotion: { remotion: OLD_REMOTION, '@remotion/cli': OLD_REMOTION } });
  const before = filesOutsideNodeModules(estudio);
  const r = run(instalar, ['remotion', m.data, estudio], m.env);
  assert.equal(r.code, 0, `${r.out}${r.err}`);
  assert.match(r.out, /versões antigas[\s\S]*agora são as do plugin[\s\S]*TypeScript[\s\S]*agora é a do plugin[\s\S]*Remotion: pronto\./);
  assert.doesNotMatch(r.out + r.err, JARGON);

  const after = filesOutsideNodeModules(estudio);
  assert.equal(after['package.json'], withTemplatePin(OLD_ESTUDIO_MANIFEST));
  assert.deepEqual({ ...after, 'package.json': null }, { ...before, 'package.json': null });
  const [call, ...others] = m.calls();
  assert.equal(others.length, 0);
  assert.equal(call.args[0], 'install');
  assert.deepEqual(
    Object.entries(call.dependencies).filter(([name]) => name === 'remotion' || name.startsWith('@remotion/')).map(([, version]) => version),
    [REMOTION_PIN, REMOTION_PIN, REMOTION_PIN],
    'the pins were rewritten before npm ran',
  );
  assert.equal(call.devDependencies.typescript, TYPESCRIPT_PIN, 'the TypeScript pin was rewritten before npm ran');
  assert.equal(json(run(verificar, ['--json', m.data, estudio], m.env)).remotion, 'ok');
});

test('the remotion step on an Estúdio whose Remotion is current and whose TypeScript is 5.9 aligns only the TypeScript pin, then installs', () => {
  const m = remotionInstaller();
  const original = withTemplatePin(OLD_ESTUDIO_MANIFEST).replace(`"typescript": "${TYPESCRIPT_PIN}"`, `"typescript": "${OLD_TYPESCRIPT}"`);
  const estudio = estudioWithManifest(tempRoot(), original, { remotion: { remotion: REMOTION_PIN, '@remotion/cli': REMOTION_PIN, typescript: OLD_TYPESCRIPT } });
  assert.equal(json(run(verificar, ['--json', m.data, estudio], m.env)).remotion, 'outdated');
  const before = filesOutsideNodeModules(estudio);
  const r = run(instalar, ['remotion', m.data, estudio], m.env);
  assert.equal(r.code, 0, `${r.out}${r.err}`);
  assert.match(r.out, /TypeScript[\s\S]*agora é a do plugin[\s\S]*Remotion: pronto\./);
  assert.doesNotMatch(r.out, /versões do Remotion/);
  assert.doesNotMatch(r.out + r.err, JARGON);

  const after = filesOutsideNodeModules(estudio);
  assert.equal(after['package.json'], withTemplatePin(OLD_ESTUDIO_MANIFEST));
  assert.deepEqual({ ...after, 'package.json': null }, { ...before, 'package.json': null });
  const [call, ...others] = m.calls();
  assert.equal(others.length, 0);
  assert.equal(call.args[0], 'install');
  assert.equal(call.devDependencies.typescript, TYPESCRIPT_PIN);
  assert.equal(json(run(verificar, ['--json', m.data, estudio], m.env)).remotion, 'ok');
});

test('the remotion step keeps a package.json byte for byte apart from the version strings, whatever its line endings, indentation and byte order mark', () => {
  const variants = {
    'CRLF': (text) => text.replaceAll('\n', '\r\n'),
    'tabs': (text) => text.replaceAll('  ', '\t'),
    'byte order mark': (text) => `﻿${text}`,
    'no final newline': (text) => text.trimEnd(),
  };
  for (const [name, variant] of Object.entries(variants)) {
    const m = remotionInstaller();
    const original = variant(OLD_ESTUDIO_MANIFEST);
    const estudio = estudioWithManifest(tempRoot(), original, { remotion: { remotion: OLD_REMOTION, '@remotion/cli': OLD_REMOTION } });
    const r = run(instalar, ['remotion', m.data, estudio], m.env);
    assert.equal(r.code, 0, `${name}: ${r.out}${r.err}`);
    assert.equal(fs.readFileSync(path.join(estudio, 'package.json'), 'utf8'), withTemplatePin(original), name);
  }
});

test('the remotion step on an Estúdio whose packages are not installed also aligns the pins first, so the install ends on the template version', () => {
  const m = remotionInstaller();
  const estudio = estudioWithManifest(tempRoot(), OLD_ESTUDIO_MANIFEST);
  const r = run(instalar, ['remotion', m.data, estudio], m.env);
  assert.equal(r.code, 0, `${r.out}${r.err}`);
  assert.match(r.out, /agora são as do plugin/);
  assert.equal(fs.readFileSync(path.join(estudio, 'package.json'), 'utf8'), withTemplatePin(OLD_ESTUDIO_MANIFEST));
  assert.equal(json(run(verificar, ['--json', m.data, estudio], m.env)).remotion, 'ok');
});

test('the remotion step on an Estúdio already at the template pin downloads nothing and touches no file', () => {
  const m = remotionInstaller();
  const current = withTemplatePin(OLD_ESTUDIO_MANIFEST);
  const estudio = estudioWithManifest(tempRoot(), current, { remotion: true });
  const before = filesOutsideNodeModules(estudio);
  const r = run(instalar, ['remotion', m.data, estudio], m.env);
  assert.equal(r.code, 0, `${r.out}${r.err}`);
  assert.match(r.out, /Remotion: já estava pronto/);
  assert.doesNotMatch(r.out, /agora são as do plugin/);
  assert.deepEqual(m.calls(), []);
  assert.deepEqual(filesOutsideNodeModules(estudio), before);
});

test('the remotion step stops, plainly and without touching the file, when the Estúdio package.json cannot be read', () => {
  const m = remotionInstaller();
  const estudio = estudioWithManifest(tempRoot(), '{ not json', { remotion: { remotion: OLD_REMOTION, '@remotion/cli': OLD_REMOTION } });
  const r = run(instalar, ['remotion', m.data, estudio], m.env);
  assert.equal(r.code, 1, `${r.out}${r.err}`);
  assert.match(r.out, /Não consegui/);
  assert.doesNotMatch(r.out + r.err, JARGON);
  assert.equal(fs.readFileSync(path.join(estudio, 'package.json'), 'utf8'), '{ not json');
  assert.deepEqual(m.calls(), []);
});

const NPM_DEFAULT_FETCH_RETRIES = 2;
const NPM_DEFAULT_FETCH_TIMEOUT_MS = 300_000;
const ATTEMPTS_AT_MOST = 3;
const PAUSE_SHORTFALL_TOLERANCE_MS = 100;
const REMOTION_DOWNLOAD_FAILED = 'Não consegui baixar o Remotion. Confira a internet e tente de novo: o que já estava pronto continua pronto.';

function assertMorePatientThanNpmDefaults(calls) {
  for (const call of calls) {
    assert.ok(Number(call.fetchRetries) > NPM_DEFAULT_FETCH_RETRIES, `fetch retries ${call.fetchRetries}`);
    assert.ok(Number(call.fetchTimeout) > NPM_DEFAULT_FETCH_TIMEOUT_MS, `fetch timeout ${call.fetchTimeout}`);
  }
}

function assertPausedBetween(calls, pauseSeconds) {
  assert.equal(calls.length, ATTEMPTS_AT_MOST);
  for (let i = 1; i < calls.length; i += 1) {
    const gap = calls[i].at - calls[i - 1].at;
    assert.ok(gap >= pauseSeconds * 1000 - PAUSE_SHORTFALL_TOLERANCE_MS, `attempt ${i + 1} came ${gap} ms after the one before`);
  }
}

function computerReadyExceptRemotion() {
  const m = freshMachine();
  portableRuntimes(m.data);
  const fixture = modelFixture(m.root);
  preparedModel(m.data, fixture.upstream);
  preparedListener(m.data);
  preparedFaceDetector(m.data);
  return { ...withNpmStandIn(m), manifest: fixture.manifest };
}

function installRemotionWhileTheRegistryTimesOut(step, { timeouts, pauseSeconds = 0 }) {
  const m = step === 'tudo' ? computerReadyExceptRemotion() : remotionInstaller();
  const estudio = estudioWithManifest(tempRoot(), OLD_ESTUDIO_MANIFEST);
  const environment = { ...m.env, NPM_STUB_FAILURES: String(timeouts), ESTUDIO_NPM_PAUSE_SECONDS: String(pauseSeconds) };
  if (m.manifest) environment.ESTUDIO_MODEL_MANIFEST = m.manifest;
  return { m, estudio, r: run(instalar, [step, m.data, estudio], environment) };
}

for (const step of ['remotion', 'tudo']) {
  test(`the ${step} step installs Remotion on the second try when the registry times out on the first, and tells her it is trying again`, () => {
    const { m, estudio, r } = installRemotionWhileTheRegistryTimesOut(step, { timeouts: 1 });
    assert.equal(r.code, 0, `${r.out}${r.err}`);
    assert.ok(r.out.includes('Remotion: pronto.'), r.out);
    assert.match(r.out, /Remotion: a internet falhou; esperando um pouco para tentar de novo \(tentativa 2 de 3\)/);
    assert.equal(r.out.includes(REMOTION_DOWNLOAD_FAILED), false);
    assert.doesNotMatch(r.out + r.err.replace(/npm error [^\n]*\n/g, ''), JARGON);
    if (step === 'tudo') assert.equal(r.out.trimEnd().split('\n').at(-1), 'Computador preparado para editar vídeos.');
    assert.equal(m.calls().length, 2);
    assert.equal(json(run(verificar, ['--json', m.data, estudio], m.env)).remotion, 'ok');
  });

  test(`the ${step} step runs every npm install with more patience for the registry than npm has by default`, () => {
    const { m, r } = installRemotionWhileTheRegistryTimesOut(step, { timeouts: 1 });
    assert.equal(r.code, 0, `${r.out}${r.err}`);
    const calls = m.calls();
    assert.equal(calls.length, 2);
    assertMorePatientThanNpmDefaults(calls);
  });

  test(`the ${step} step gives up after ${ATTEMPTS_AT_MOST} npm installs when the registry keeps timing out, with the same failure message`, () => {
    const { m, r } = installRemotionWhileTheRegistryTimesOut(step, { timeouts: 99 });
    assert.equal(r.code, 1, `${r.out}${r.err}`);
    assert.ok(r.out.includes(REMOTION_DOWNLOAD_FAILED), r.out);
    assert.equal(r.out.includes('Remotion: pronto.'), false);
    assert.equal(r.out.includes('Computador preparado'), false);
    assert.equal(m.calls().length, ATTEMPTS_AT_MOST);
  });
}

test('the remotion step waits between npm installs, as long as ESTUDIO_NPM_PAUSE_SECONDS says', () => {
  const { m, r } = installRemotionWhileTheRegistryTimesOut('remotion', { timeouts: 99, pauseSeconds: 1 });
  assert.equal(r.code, 1, `${r.out}${r.err}`);
  assertPausedBetween(m.calls(), 1);
});

test('the Diretor names the outdated Remotion state and routes it to the remotion step, announced in one sentence before it runs', () => {
  const skill = fs.readFileSync(path.join(pluginRoot, 'skills', 'estudio', 'SKILL.md'), 'utf8').replaceAll('\r\n', '\n');
  const preparation = skill.slice(skill.indexOf('### Then, check the computer'), skill.indexOf('### Then, read the Estúdio'));
  assert.match(preparation, /`outdated`/);
  assert.match(preparation, /`outdated`[^\n]*`remotion` step|`remotion` step[^\n]*`outdated`/);
  assert.match(preparation, /`outdated`[^\n]*TypeScript/, 'an Estúdio that differs only in TypeScript is told what is being updated');
  assert.match(preparation, /Posso atualizar o Remotion e o TypeScript do seu Estúdio\?/);
  assert.match(preparation, /one (short )?sentence/i);
});

test('an unknown step is a usage error', () => {
  const m = freshMachine();
  const r = run(instalar, ['tudo-errado', m.data, m.estudio], m.env);
  assert.equal(r.code, 2);
});

// ---- the real download: hundreds of MB, minutes; opt-in ----
const network = process.env.ESTUDIO_TESTE_REDE === '1' ? {} : { skip: 'set ESTUDIO_TESTE_REDE=1 to download the real runtimes' };

test('a real install puts everything in the plugin data folder, the check then finds nothing missing, and a re-run is a no-op', network, () => {
  const root = tempRoot();
  const data = path.join(root, 'plugin data');
  const home = path.join(root, 'home');
  fs.mkdirSync(home);
  const estudio = estudioFolder(root);
  fs.copyFileSync(path.join(pluginRoot, 'template', 'package.json'), path.join(estudio, 'package.json'));
  // The real system PATH minus anything that already provides node, python or ffmpeg.
  const bin = sandboxBin(root);
  fs.symlinkSync(spawnSync('/bin/sh', ['-c', 'command -v curl'], { encoding: 'utf8' }).stdout.trim(), path.join(bin, 'curl'));
  for (const name of ['gzip', 'xz', 'find', 'grep', 'basename', 'env', 'readlink', 'cp', 'ln']) {
    const real = spawnSync('/bin/sh', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim();
    if (real && !fs.existsSync(path.join(bin, name))) fs.symlinkSync(real, path.join(bin, name));
  }
  const env = { PATH: bin, HOME: home };

  const first = spawnSync(SH, [instalar, 'tudo', data, estudio], { encoding: 'utf8', env, timeout: 1_800_000 });
  assert.equal(first.status, 0, `${first.stdout}${first.stderr}`);
  assert.doesNotMatch(first.stdout, JARGON);

  const check = json(run(verificar, ['--json', data, estudio], env));
  assert.deepEqual(check.missing, []);
  for (const tool of ['node', 'ffmpeg', 'ffprobe', 'python', 'ytdlp']) assert.ok(check.tools[tool].startsWith(data), tool);
  assert.deepEqual(listFiles(home), [], 'nothing may be written outside the plugin data folder');

  const again = run(instalar, ['tudo', data, estudio], env);
  assert.equal(again.code, 0, again.out + again.err);
  assert.equal((again.out.match(/já estava pronto/g) ?? []).length, 10);
});

// The Windows twins (instalar.ps1, verificar.ps1), driven through WSL interop with a
// PATH reduced to Windows itself, so a Node already on the machine is not reused.
const windowsNetwork = !network.skip && hasWindows ? {} : { skip: 'needs ESTUDIO_TESTE_REDE=1 and powershell.exe (WSL)' };

const windowsPowerShell = (command, timeout = 300_000) => spawnSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8', timeout });

test('on Windows a real install fills the plugin data folder, the check finds nothing missing, and a re-run is a no-op', windowsNetwork, () => {
  const ps = (command) => windowsPowerShell(command, 1_800_000);
  const winTemp = ps('[IO.Path]::GetTempPath()').stdout.trim();
  const root = `${winTemp}estúdio teste ${process.pid}`;
  tempRoots.push(wslPath(root));
  const estudio = `${root}\\Meu Estúdio`;
  const data = `${root}\\dados do plugin`;
  fs.mkdirSync(wslPath(estudio), { recursive: true });
  fs.writeFileSync(path.join(wslPath(estudio), 'estudio.json'), '{"schemaVersion": 1}\n');
  fs.copyFileSync(path.join(pluginRoot, 'template', 'package.json'), path.join(wslPath(estudio), 'package.json'));
  const script = (name) => spawnSync('wslpath', ['-w', path.join(pluginRoot, 'scripts', name)], { encoding: 'utf8' }).stdout.trim();
  const bare = "$env:Path = \"$env:SystemRoot\\System32;$env:SystemRoot;$env:SystemRoot\\System32\\WindowsPowerShell\\v1.0\"";
  const install = () => ps(`${bare}; powershell -NoProfile -ExecutionPolicy Bypass -File '${script('instalar.ps1')}' -Step tudo -DataDir '${data}' -Estudio '${estudio}'; exit $LASTEXITCODE`);

  const first = install();
  assert.equal(first.status, 0, `${first.stdout}${first.stderr}`);
  assert.doesNotMatch(first.stdout, JARGON);
  const check = JSON.parse(ps(`${bare}; powershell -NoProfile -ExecutionPolicy Bypass -File '${script('verificar.ps1')}' -Json -DataDir '${data}' -Estudio '${estudio}'`).stdout);
  assert.deepEqual(check.missing, []);
  for (const tool of ['node', 'ffmpeg', 'ffprobe', 'python', 'ytdlp']) assert.ok(check.tools[tool].startsWith(data), tool);

  const again = install();
  assert.equal(again.status, 0, again.stdout + again.stderr);
  assert.equal((again.stdout.match(/já estava pronto/g) ?? []).length, 10);
});

test('on Windows the modelo step fills the models folder from local fixtures, the check agrees, a wrong sha256 is deleted, a re-run downloads nothing and a file cut halfway is continued', hasWindows ? {} : { skip: 'powershell.exe not available' }, () => {
  const winTemp = windowsPowerShell('[IO.Path]::GetTempPath()').stdout.trim();
  const root = `${winTemp}estúdio modelo ${process.pid}`;
  const rootWsl = wslPath(root);
  fs.mkdirSync(rootWsl, { recursive: true });
  tempRoots.push(rootWsl);
  const winUrl = (linuxPath) => encodeURI(`file:///${winPath(linuxPath).replaceAll('\\', '/')}`);

  const upstream = path.join(rootWsl, 'espelho');
  fs.mkdirSync(upstream);
  const files = MODEL_FILES.map((name) => {
    const content = `fixture bytes of ${name}\n`;
    fs.writeFileSync(path.join(upstream, name), content);
    return { name, sha256: name === 'config.json' ? sha256('something else') : sha256(content), url: winUrl(path.join(upstream, name)) };
  });
  const manifestPath = path.join(rootWsl, 'manifesto.json');
  fs.writeFileSync(manifestPath, JSON.stringify({ sources: [{ id: 'speech-model', files }] }));
  const data = path.join(rootWsl, 'dados do plugin');
  const script = (name) => winPath(path.join(pluginRoot, 'scripts', name));
  const withManifest = `$env:ESTUDIO_MODEL_MANIFEST = '${winPath(manifestPath)}';`;
  const install = () => windowsPowerShell(`${withManifest} powershell -NoProfile -ExecutionPolicy Bypass -File '${script('instalar.ps1')}' -Step modelo -DataDir '${winPath(data)}'; exit $LASTEXITCODE`);
  const check = () => JSON.parse(windowsPowerShell(`${withManifest} powershell -NoProfile -ExecutionPolicy Bypass -File '${script('verificar.ps1')}' -Json -DataDir '${winPath(data)}' -Estudio '${winPath(rootWsl)}'`).stdout).missing;
  const folder = path.join(data, ...MODEL_FOLDER);

  const bad = install();
  assert.equal(bad.status, 1, bad.stdout + bad.stderr);
  assert.match(bad.stdout, /config\.json.*corrompido.*apagado/);
  assert.equal(fs.existsSync(path.join(folder, 'config.json')), false, 'the bad file is not kept');
  assert.ok(check().includes('speech-model'));

  files.find((file) => file.name === 'config.json').sha256 = sha256(fs.readFileSync(path.join(upstream, 'config.json')));
  fs.writeFileSync(manifestPath, JSON.stringify({ sources: [{ id: 'speech-model', files }] }));
  const good = install();
  assert.equal(good.status, 0, good.stdout + good.stderr);
  assert.match(good.stdout, /Modelo de fala: pronto\./);
  assert.deepEqual(listFiles(folder), [...MODEL_FILES].sort());
  assert.equal(check().includes('speech-model'), false);

  const again = install();
  assert.equal(again.status, 0, again.stdout + again.stderr);
  assert.match(again.stdout, /Modelo de fala: já estava pronto/);
  assert.doesNotMatch(again.stdout, /baixando/);

  // A model.bin cut halfway by an earlier run is continued, not downloaded again: the kept bytes
  // are a marker, so only a download that starts after them matches the manifest.
  fs.rmSync(path.join(folder, 'model.bin'));
  const upstreamBytes = fs.readFileSync(path.join(upstream, 'model.bin'));
  const marker = Buffer.alloc(8, 'R');
  const resumed = Buffer.concat([marker, upstreamBytes.subarray(marker.length)]);
  fs.mkdirSync(path.join(data, ...PARTIAL_FOLDER), { recursive: true });
  fs.writeFileSync(path.join(data, ...PARTIAL_FOLDER, 'model.bin'), marker);
  files.find((file) => file.name === 'model.bin').sha256 = sha256(resumed);
  fs.writeFileSync(manifestPath, JSON.stringify({ sources: [{ id: 'speech-model', files }] }));
  const continued = install();
  assert.equal(continued.status, 0, continued.stdout + continued.stderr);
  assert.match(continued.stdout, /continuando model\.bin de onde parou/);
  assert.deepEqual(fs.readFileSync(path.join(folder, 'model.bin')), resumed);
  assert.equal(fs.existsSync(path.join(data, 'partial')), false);
});

test('on Windows the voz step fills the Kokoro folder from local fixtures, tells the download size first, deletes a file with a wrong sha256, removes the Piper an earlier run left, and a re-run downloads nothing', hasWindows ? {} : { skip: 'powershell.exe not available' }, () => {
  const ps = (command) => spawnSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8', timeout: 300_000 });
  const winTemp = ps('[IO.Path]::GetTempPath()').stdout.trim();
  const root = `${winTemp}estúdio voz ${process.pid}`;
  const toWsl = (p) => spawnSync('wslpath', ['-u', p], { encoding: 'utf8' }).stdout.trim();
  const toWin = (p) => spawnSync('wslpath', ['-w', p], { encoding: 'utf8' }).stdout.trim();
  const rootWsl = toWsl(root);
  fs.mkdirSync(rootWsl, { recursive: true });
  tempRoots.push(rootWsl);
  const winUrl = (wslPath) => encodeURI(`file:///${toWin(wslPath).replaceAll('\\', '/')}`);

  const upstream = path.join(rootWsl, 'espelho');
  fs.mkdirSync(upstream);
  const mirrored = (names, wrong) => names.map((name) => {
    const content = `voice bytes of ${name}\n`;
    fs.writeFileSync(path.join(upstream, name), content);
    return { name, sha256: wrong.includes(name) ? sha256('something else') : sha256(content), url: winUrl(path.join(upstream, name)) };
  });
  const kokoroFiles = mirrored(KOKORO_FILES, [KOKORO_VECTOR]);
  const manifestPath = path.join(rootWsl, 'manifesto.json');
  const writeManifest = () => fs.writeFileSync(manifestPath, JSON.stringify({ sources: [{ id: 'kokoro-voice', files: kokoroFiles }, { id: 'speech-model', files: [] }] }));
  writeManifest();
  const data = path.join(rootWsl, 'dados do plugin');
  const scripts = path.join(data, 'runtime', 'python', 'Scripts');
  fs.mkdirSync(scripts, { recursive: true });
  fs.mkdirSync(path.join(data, 'runtime', 'uv'), { recursive: true });
  const attribExe = ps('"$env:SystemRoot\\System32\\attrib.exe"').stdout.trim();
  for (const program of ['python.exe', 'piper.exe', 'phonemize.exe']) fs.copyFileSync(toWsl(attribExe), path.join(scripts, program));
  fs.copyFileSync(toWsl(attribExe), path.join(data, 'runtime', 'uv', 'uv.exe'));
  const piperVoiceFolder = writeRetiredPiperVoice(data).voice;
  const script = (name) => toWin(path.join(pluginRoot, 'scripts', name));
  const install = () => ps(`$env:ESTUDIO_MODEL_MANIFEST = '${toWin(manifestPath)}'; powershell -NoProfile -ExecutionPolicy Bypass -File '${script('instalar.ps1')}' -Step voz -DataDir '${toWin(data)}'; exit $LASTEXITCODE`);
  const kokoroFolder = path.join(data, ...KOKORO_FOLDER);

  const badVector = install();
  assert.equal(badVector.status, 1, badVector.stdout + badVector.stderr);
  assert.match(badVector.stdout, /Voz offline: baixando cerca de \d+ MB ao todo/);
  assert.ok(badVector.stdout.indexOf('ao todo') < badVector.stdout.indexOf('baixando kokoro-v1.0.onnx'), 'the size comes before the first download');
  assert.match(badVector.stdout, /pm_alex\.npy.*corrompido.*apagado/);
  assert.equal(fs.existsSync(path.join(kokoroFolder, KOKORO_VECTOR)), false, 'the bad file is not kept');
  assert.equal(fs.existsSync(piperVoiceFolder), true, 'Piper stays while the Kokoro voice is not whole');

  kokoroFiles.forEach((file) => { file.sha256 = sha256(fs.readFileSync(path.join(upstream, file.name))); });
  writeManifest();
  const good = install();
  assert.equal(good.status, 0, good.stdout + good.stderr);
  assert.match(good.stdout, /Voz offline gratuita \(Kokoro\): pronto\./);
  assert.match(good.stdout, /Voz offline antiga \(Piper\): removida\./);
  assert.deepEqual(listFiles(kokoroFolder), [...KOKORO_FILES].sort());
  assert.equal(fs.existsSync(piperVoiceFolder), false);
  assert.equal(fs.existsSync(path.join(data, 'partial')), false);
  assert.equal(fs.existsSync(path.join(data, 'modelos', 'large-v3-turbo')), false);

  fs.rmSync(path.join(scripts, 'piper.exe'));
  const again = install();
  assert.equal(again.status, 0, again.stdout + again.stderr);
  assert.match(again.stdout, /Voz offline gratuita \(Kokoro\), o programa: já estava pronto\./);
  assert.match(again.stdout, /Voz offline gratuita \(Kokoro\): já estava pronto\./);
  assert.doesNotMatch(again.stdout, /baixando|removida/);
});

test('on Windows the vosk step fills the model folder, nested files included, from local fixtures, the check agrees, a wrong sha256 is deleted, a re-run downloads nothing and a file cut halfway is continued', hasWindows ? {} : { skip: 'powershell.exe not available' }, () => {
  const winTemp = windowsPowerShell('[IO.Path]::GetTempPath()').stdout.trim();
  const root = `${winTemp}estúdio vosk ${process.pid}`;
  const rootWsl = wslPath(root);
  fs.mkdirSync(rootWsl, { recursive: true });
  tempRoots.push(rootWsl);
  const winUrl = (linuxPath) => encodeURI(`file:///${winPath(linuxPath).replaceAll('\\', '/')}`);

  const { upstream, files } = listenerFixture(rootWsl, { wrongSha: ['ivector/final.ie'], urlOf: winUrl });
  const manifestPath = path.join(rootWsl, 'manifesto.json');
  const writeManifest = () => fs.writeFileSync(manifestPath, JSON.stringify({ sources: [{ id: 'local-listener', files }, { id: 'speech-model', files: [] }] }));
  writeManifest();
  const data = path.join(rootWsl, 'dados do plugin');
  const scripts = path.join(data, 'runtime', 'python', 'Scripts');
  fs.mkdirSync(scripts, { recursive: true });
  const mirror = pluginMirror(rootWsl);
  windowsPythonStandIn(path.join(scripts, 'python.exe'), mirror);
  const script = (name) => winPath(path.join(mirror, 'scripts', name));
  const withManifest = `$env:ESTUDIO_MODEL_MANIFEST = '${winPath(manifestPath)}';`;
  const install = () => windowsPowerShell(`${withManifest} powershell -NoProfile -ExecutionPolicy Bypass -File '${script('instalar.ps1')}' -Step vosk -DataDir '${winPath(data)}'; exit $LASTEXITCODE`);
  const check = () => JSON.parse(windowsPowerShell(`${withManifest} powershell -NoProfile -ExecutionPolicy Bypass -File '${script('verificar.ps1')}' -Json -DataDir '${winPath(data)}' -Estudio '${winPath(rootWsl)}'`).stdout).missing;
  const folder = path.join(data, ...LISTENER_FOLDER);
  const cutFile = path.join(folder, 'ivector', 'final.ie');

  assert.ok(check().includes('vosk'), 'the model is not there yet');
  const bad = install();
  assert.equal(bad.status, 1, bad.stdout + bad.stderr);
  assert.match(bad.stdout, /ivector\/final\.ie.*corrompido.*apagado/);
  assert.equal(fs.existsSync(cutFile), false, 'the bad file is not kept');
  assert.ok(check().includes('vosk'));

  files.find((file) => file.name === 'ivector/final.ie').sha256 = sha256(listenerContent('ivector/final.ie'));
  writeManifest();
  const good = install();
  assert.equal(good.status, 0, good.stdout + good.stderr);
  assert.match(good.stdout, /Segundo ouvinte \(Vosk\), o programa: já estava pronto\./);
  assert.match(good.stdout, /Modelo do segundo ouvinte: pronto\./);
  assert.deepEqual(listFiles(folder), [...onDisk(LISTENER_FILES), 'ivector'].sort());
  assert.equal(check().includes('vosk'), false);

  const again = install();
  assert.equal(again.status, 0, again.stdout + again.stderr);
  assert.match(again.stdout, /Modelo do segundo ouvinte: já estava pronto/);
  assert.doesNotMatch(again.stdout, /baixando/);

  fs.rmSync(cutFile);
  const upstreamBytes = fs.readFileSync(path.join(upstream, assetOf('ivector/final.ie')));
  const marker = Buffer.alloc(8, 'R');
  const resumed = Buffer.concat([marker, upstreamBytes.subarray(marker.length)]);
  fs.mkdirSync(path.join(data, ...LISTENER_PARTIAL_FOLDER), { recursive: true });
  fs.writeFileSync(path.join(data, ...LISTENER_PARTIAL_FOLDER, assetOf('ivector/final.ie')), marker);
  files.find((file) => file.name === 'ivector/final.ie').sha256 = sha256(resumed);
  writeManifest();
  const continued = install();
  assert.equal(continued.status, 0, continued.stdout + continued.stderr);
  assert.match(continued.stdout, /continuando ivector\/final\.ie de onde parou/);
  assert.deepEqual(fs.readFileSync(cutFile), resumed);
  assert.equal(fs.existsSync(path.join(data, 'partial')), false);
});

test('on Windows the rosto step fills the face detector folder from local fixtures, the check agrees, a wrong sha256 is deleted, a missing runtime fails plainly, a re-run downloads nothing and a file cut halfway is continued', hasWindows ? {} : { skip: 'powershell.exe not available' }, () => {
  const winTemp = windowsPowerShell('[IO.Path]::GetTempPath()').stdout.trim();
  const root = `${winTemp}estúdio rosto ${process.pid}`;
  const rootWsl = wslPath(root);
  fs.mkdirSync(rootWsl, { recursive: true });
  tempRoots.push(rootWsl);
  const winUrl = (linuxPath) => encodeURI(`file:///${winPath(linuxPath).replaceAll('\\', '/')}`);

  const { upstream, files } = faceDetectorFixture(rootWsl, { wrongSha: ['LICENSE'], urlOf: winUrl });
  const manifestPath = path.join(rootWsl, 'manifesto.json');
  const writeManifest = () => fs.writeFileSync(manifestPath, JSON.stringify({ sources: [{ id: 'face-detector', files }, { id: 'speech-model', files: [] }] }));
  writeManifest();
  const data = path.join(rootWsl, 'dados do plugin');
  const scripts = path.join(data, 'runtime', 'python', 'Scripts');
  fs.mkdirSync(scripts, { recursive: true });
  fs.mkdirSync(path.join(data, 'runtime', 'uv'), { recursive: true });
  const attribExe = windowsPowerShell('"$env:SystemRoot\\System32\\attrib.exe"').stdout.trim();
  fs.copyFileSync(wslPath(attribExe), path.join(data, 'runtime', 'uv', 'uv.exe'));
  const mirror = pluginMirror(rootWsl);
  const python = path.join(scripts, 'python.exe');
  windowsPythonStandIn(python, mirror, [], { faceRuntime: false });
  const script = (name) => winPath(path.join(mirror, 'scripts', name));
  const withManifest = `$env:ESTUDIO_MODEL_MANIFEST = '${winPath(manifestPath)}';`;
  const install = () => windowsPowerShell(`${withManifest} powershell -NoProfile -ExecutionPolicy Bypass -File '${script('instalar.ps1')}' -Step rosto -DataDir '${winPath(data)}'; exit $LASTEXITCODE`);
  const check = () => JSON.parse(windowsPowerShell(`${withManifest} powershell -NoProfile -ExecutionPolicy Bypass -File '${script('verificar.ps1')}' -Json -DataDir '${winPath(data)}' -Estudio '${winPath(rootWsl)}'`).stdout).missing;
  const folder = path.join(data, ...FACE_FOLDER);
  const cutFile = path.join(folder, FACE_FILES[0]);

  assert.ok(check().includes('face-detector'), 'neither the runtime nor the model is there yet');
  const withoutRuntime = install();
  assert.equal(withoutRuntime.status, 1, withoutRuntime.stdout + withoutRuntime.stderr);
  assert.match(withoutRuntime.stdout, /Não consegui fazer o programa do detector de rosto funcionar/);
  assert.equal(fs.existsSync(folder), false, 'no model file is fetched without the runtime');

  windowsPythonStandIn(python, mirror, [], { faceRuntime: true });
  assert.ok(check().includes('face-detector'), 'the runtime is there, the model is not');
  const bad = install();
  assert.equal(bad.status, 1, bad.stdout + bad.stderr);
  assert.match(bad.stdout, /LICENSE.*corrompido.*apagado/);
  assert.equal(fs.existsSync(path.join(folder, 'LICENSE')), false, 'the bad file is not kept');
  assert.ok(check().includes('face-detector'));

  files.find((file) => file.name === 'LICENSE').sha256 = sha256(faceDetectorContent('LICENSE'));
  writeManifest();
  const good = install();
  assert.equal(good.status, 0, good.stdout + good.stderr);
  assert.match(good.stdout, /Detector de rosto, o programa: já estava pronto\./);
  assert.match(good.stdout, /Modelo do detector de rosto: pronto\./);
  assert.deepEqual(listFiles(folder), [...FACE_FILES].sort());
  assert.equal(check().includes('face-detector'), false);

  const again = install();
  assert.equal(again.status, 0, again.stdout + again.stderr);
  assert.match(again.stdout, /Modelo do detector de rosto: já estava pronto/);
  assert.doesNotMatch(again.stdout, /baixando/);

  fs.rmSync(cutFile);
  const upstreamBytes = fs.readFileSync(path.join(upstream, FACE_FILES[0]));
  const marker = Buffer.alloc(8, 'R');
  const resumed = Buffer.concat([marker, upstreamBytes.subarray(marker.length)]);
  fs.mkdirSync(path.join(data, ...FACE_PARTIAL_FOLDER), { recursive: true });
  fs.writeFileSync(path.join(data, ...FACE_PARTIAL_FOLDER, FACE_FILES[0]), marker);
  files.find((file) => file.name === FACE_FILES[0]).sha256 = sha256(resumed);
  writeManifest();
  const continued = install();
  assert.equal(continued.status, 0, continued.stdout + continued.stderr);
  assert.match(continued.stdout, new RegExp(`continuando ${FACE_FILES[0].replaceAll('.', '\\.')} de onde parou`));
  assert.deepEqual(fs.readFileSync(cutFile), resumed);
  assert.equal(fs.existsSync(path.join(data, 'partial')), false);
});

test('on Windows without Git Bash the same hook command runs in PowerShell and reports what is missing', hasWindows ? {} : { skip: 'powershell.exe not available' }, () => {
  const winRoot = spawnSync('wslpath', ['-w', pluginRoot], { encoding: 'utf8' }).stdout.trim();
  const command = hookCommand(`$env:TEMP\\estúdio sem dados ${process.pid}`).replaceAll(pluginRoot, winRoot);
  const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', `$env:CLAUDE_PROJECT_DIR = $env:TEMP; ${command}`],
  { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /nothing was installed\): missing .*python/i);
  assert.doesNotMatch(r.stdout, JARGON);
});

const windowsScript = (name) => winPath(path.join(pluginRoot, 'scripts', name));
const onlyWithWindows = hasWindows ? {} : { skip: 'powershell.exe not available' };

function windowsScratch(label) {
  const temp = windowsPowerShell('[IO.Path]::GetTempPath()').stdout.trim();
  const root = wslPath(`${temp}estúdio ${label} ${process.pid}`);
  fs.mkdirSync(root, { recursive: true });
  tempRoots.push(root);
  return root;
}

function windowsRemotionChecks(data, estudios) {
  const calls = estudios.map((estudio) => `powershell -NoProfile -ExecutionPolicy Bypass -File '${windowsScript('verificar.ps1')}' -Json -DataDir '${winPath(data)}' -Estudio '${winPath(estudio)}'`);
  return windowsPowerShell(calls.join('; ')).stdout.trim().split(/\r?\n/).map((line) => JSON.parse(line));
}

test('on Windows the check reports Remotion as ok, outdated or missing by the same rule as the shell check', onlyWithWindows, () => {
  const root = windowsScratch('remotion estado');
  const data = path.join(root, 'dados do plugin');
  const cases = {
    ok: [{ remotion: REMOTION_PIN, '@remotion/cli': REMOTION_PIN }, 'ok', false],
    'remotion older': [{ remotion: OLD_REMOTION, '@remotion/cli': REMOTION_PIN }, 'outdated', true],
    'cli older': [{ remotion: REMOTION_PIN, '@remotion/cli': OLD_REMOTION }, 'outdated', true],
    'both newer': [{ remotion: '4.9.0', '@remotion/cli': '4.9.0' }, 'outdated', true],
    'typescript older': [{ remotion: REMOTION_PIN, '@remotion/cli': REMOTION_PIN, typescript: OLD_TYPESCRIPT }, 'outdated', true],
    absent: [false, 'missing', true],
  };
  const estudios = Object.values(cases).map(([versions]) => estudioFolder(fs.mkdtempSync(path.join(root, 'caso ')), { remotion: versions }));
  const unreadable = estudioFolder(fs.mkdtempSync(path.join(root, 'caso ')), { remotion: true });
  fs.writeFileSync(path.join(unreadable, 'node_modules', 'remotion', 'package.json'), '{}');
  const outs = windowsRemotionChecks(data, [...estudios, unreadable]);
  Object.entries(cases).forEach(([name, [, state, listed]], i) => {
    assert.equal(outs[i].remotion, state, name);
    assert.equal(outs[i].missing.includes('remotion'), listed, name);
  });
  assert.equal(outs.at(-1).remotion, 'outdated', 'an installed package without a readable version');
});

function windowsNpmStandIn(data) {
  const nodeExe = windowsPowerShell('(Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source').stdout.trim();
  if (!nodeExe) return false;
  const nodeBin = path.join(data, 'runtime', 'node', 'bin');
  const npmCli = path.join(nodeBin, 'node_modules', 'npm', 'bin', 'npm-cli.js');
  fs.mkdirSync(path.dirname(npmCli), { recursive: true });
  const portableNode = path.join(nodeBin, 'node.exe');
  fs.rmSync(portableNode, { force: true });
  fs.copyFileSync(wslPath(nodeExe), portableNode);
  fs.writeFileSync(npmCli, NPM_STUB);
  return true;
}

test('on Windows the remotion step sets every Remotion dependency to the template pin and changes nothing else, then installs, and the check agrees', onlyWithWindows, (t) => {
  const root = windowsScratch('remotion instalar');
  const data = path.join(root, 'dados do plugin');
  if (!windowsNpmStandIn(data)) return t.skip('no Node on the Windows PATH to stand in for the portable Node');
  const estudio = estudioWithManifest(root, OLD_ESTUDIO_MANIFEST, { remotion: { remotion: OLD_REMOTION, '@remotion/cli': OLD_REMOTION } });
  const before = filesOutsideNodeModules(estudio);
  assert.equal(windowsRemotionChecks(data, [estudio])[0].remotion, 'outdated');

  const npmLog = path.join(root, 'npm-calls.jsonl');
  const r = windowsPowerShell(`$env:NPM_STUB_LOG = '${winPath(npmLog)}'; powershell -NoProfile -ExecutionPolicy Bypass -File '${windowsScript('instalar.ps1')}' -Step remotion -DataDir '${winPath(data)}' -Estudio '${winPath(estudio)}'; exit $LASTEXITCODE`);
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  assert.match(r.stdout, /agora são as do plugin[\s\S]*TypeScript[\s\S]*agora é a do plugin[\s\S]*Remotion: pronto\./);
  const after = filesOutsideNodeModules(estudio);
  assert.equal(after['package.json'].replaceAll('\r\n', '\n'), withTemplatePin(OLD_ESTUDIO_MANIFEST));
  assert.deepEqual({ ...after, 'package.json': null }, { ...before, 'package.json': null });
  const [call] = loggedNpmCalls(npmLog);
  assert.equal(call.args[0], 'install');
  assert.equal(call.dependencies.remotion, REMOTION_PIN);
  assert.equal(call.devDependencies.typescript, TYPESCRIPT_PIN);
  assert.equal(windowsRemotionChecks(data, [estudio])[0].remotion, 'ok');
});

function manifestOfTheStandInFiles(root) {
  const manifest = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'vendor.json'), 'utf8'));
  for (const source of manifest.sources) {
    for (const file of source.files) Object.assign(file, { sha256: sha256(`bytes of ${file.name}\n`), url: `file:///no/such/folder/${file.name}` });
  }
  const file = path.join(root, 'manifesto-dos-arquivos-de-teste.json');
  fs.writeFileSync(file, JSON.stringify(manifest));
  return file;
}

function windowsComputerWhereEveryProgramAnswers() {
  const computer = windowsComputer();
  const uv = path.join(computer.data, 'runtime', 'uv', 'uv.exe');
  fs.mkdirSync(path.dirname(uv), { recursive: true });
  fs.copyFileSync(computer.programs.node, uv);
  fs.rmSync(computer.programs.ytdlp, { force: true });
  fs.copyFileSync(computer.programs.node, computer.programs.ytdlp);
  return computer;
}

function installRemotionOnWindowsWhileTheRegistryTimesOut(step, { timeouts, pauseSeconds = 0 }) {
  const computer = windowsComputerWhereEveryProgramAnswers();
  if (!windowsNpmStandIn(computer.data)) return null;
  const estudio = estudioWithManifest(fs.mkdtempSync(path.join(computer.root, 'novo estúdio ')), OLD_ESTUDIO_MANIFEST);
  const npmLog = path.join(computer.root, 'npm-calls.jsonl');
  const manifest = manifestOfTheStandInFiles(computer.root);
  const environment = `$env:NPM_STUB_LOG = '${winPath(npmLog)}'; $env:NPM_STUB_FAILURES = '${timeouts}'; $env:ESTUDIO_NPM_PAUSE_SECONDS = '${pauseSeconds}'; $env:ESTUDIO_MODEL_MANIFEST = '${winPath(manifest)}';`;
  const r = computer.install(step, estudio, environment);
  return { computer, estudio, r, calls: loggedNpmCalls(npmLog) };
}

for (const step of ['remotion', 'tudo']) {
  test(`on Windows the ${step} step installs Remotion on the second try when the registry times out on the first, with npm told to be more patient than its defaults`, onlyWithWindows, (t) => {
    const installed = installRemotionOnWindowsWhileTheRegistryTimesOut(step, { timeouts: 1 });
    if (!installed) return t.skip('no Node on the Windows PATH to stand in for the portable Node');
    const { computer, estudio, r, calls } = installed;
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
    assert.ok(r.stdout.includes('Remotion: pronto.'), r.stdout);
    assert.match(r.stdout, /Remotion: a internet falhou; esperando um pouco para tentar de novo \(tentativa 2 de 3\)/);
    assert.equal(r.stdout.includes(REMOTION_DOWNLOAD_FAILED), false);
    if (step === 'tudo') assert.equal(r.stdout.trimEnd().split(/\r?\n/).at(-1), 'Computador preparado para editar vídeos.');
    assert.equal(calls.length, 2);
    assertMorePatientThanNpmDefaults(calls);
    assert.equal(computer.check(estudio).remotion, 'ok');
  });

  test(`on Windows the ${step} step gives up after ${ATTEMPTS_AT_MOST} npm installs when the registry keeps timing out, with the same failure message`, onlyWithWindows, (t) => {
    const installed = installRemotionOnWindowsWhileTheRegistryTimesOut(step, { timeouts: 99 });
    if (!installed) return t.skip('no Node on the Windows PATH to stand in for the portable Node');
    const { r, calls } = installed;
    assert.equal(r.status, 1, `${r.stdout}${r.stderr}`);
    assert.ok(r.stdout.includes(REMOTION_DOWNLOAD_FAILED), r.stdout);
    assert.equal(r.stdout.includes('Remotion: pronto.'), false);
    assert.equal(r.stdout.includes('Computador preparado'), false);
    assert.equal(calls.length, ATTEMPTS_AT_MOST);
  });
}

test('on Windows the remotion step waits between npm installs, as long as ESTUDIO_NPM_PAUSE_SECONDS says', onlyWithWindows, (t) => {
  const installed = installRemotionOnWindowsWhileTheRegistryTimesOut('remotion', { timeouts: 99, pauseSeconds: 1 });
  if (!installed) return t.skip('no Node on the Windows PATH to stand in for the portable Node');
  assert.equal(installed.r.status, 1, `${installed.r.stdout}${installed.r.stderr}`);
  assertPausedBetween(installed.calls, 1);
});

const windowsPowerShellAsync = (command, timeout = 300_000) => spawnCollected('powershell.exe', ['-NoProfile', '-Command', command], { timeout });

test('on Windows every download retries a dropped connection, so a Release file the server cuts halfway still arrives whole', onlyWithWindows, async () => {
  const root = windowsScratch('retry');
  const contents = randomContents(MODEL_FILES);
  const server = await serverThatDropsTheFirstDownload({ files: contents, host: '0.0.0.0' });
  const manifest = releaseManifest(root, contents, (name) => `http://localhost:${server.port}/${name}`);
  const data = path.join(root, 'dados do plugin');
  try {
    const r = await windowsPowerShellAsync(`$env:ESTUDIO_MODEL_MANIFEST = '${winPath(manifest)}'; powershell -NoProfile -ExecutionPolicy Bypass -File '${windowsScript('instalar.ps1')}' -Step modelo -DataDir '${winPath(data)}'; exit $LASTEXITCODE`);

    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /Modelo de fala: pronto\./);
    for (const name of MODEL_FILES) assert.deepEqual(fs.readFileSync(path.join(data, ...MODEL_FOLDER, name)), contents[name], name);
    assert.equal(server.requests.filter((request) => request.name === MODEL_FILES[0]).length, 2, 'the first file was asked for twice');
  } finally {
    await server.close();
  }
});

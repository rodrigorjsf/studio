import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  estudioFolder, filesOf, instalar, verificar,
} from './support/computer.mjs';
import { curlConfigRoutingEveryDownloadTo, opensslAvailable, selfSignedCertificate } from './support/dropping-server.mjs';
import { assetOf } from './support/release-assets.mjs';
import { slowDownloadServer } from './support/slow-download-server.mjs';
import { pythonStandInScript, sandboxBin, stub, tempRoot } from './support/stand-in-programs.mjs';
import { hasWindows, windows as winPath, windowsComputer } from './support/windows-computer.mjs';

const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const has = (program) => spawnSync('/bin/sh', ['-c', `command -v ${program}`]).status === 0;

const SOURCES = ['speech-model', 'local-listener', 'face-detector'];
const contentOf = (source, name) => Buffer.from(`${source} bytes of ${name}\n`);
const MODEL_FILES = filesOf('speech-model');
const LISTENER_FILES = filesOf('local-listener');
const FACE_FILES = filesOf('face-detector');
const AT_MOST = 3;

const servedFiles = () => Object.fromEntries(SOURCES.flatMap((id) => filesOf(id).map((name) => [assetOf(name), contentOf(id, name)])));

function manifestOf(root, urlBase, { corrupt = [] } = {}) {
  const sources = SOURCES.map((id) => ({
    id,
    mode: 'mirrored',
    files: filesOf(id).map((name) => ({
      name,
      sha256: corrupt.includes(name) ? sha256('something else') : sha256(contentOf(id, name)),
      url: `${urlBase}/${assetOf(name)}`,
    })),
  }));
  const manifest = path.join(root, 'manifesto-paralelo.json');
  fs.writeFileSync(manifest, JSON.stringify({ sources }, null, 2));
  return manifest;
}

function archivesOf(root) {
  const node = path.join(root, 'archives', 'node', 'node-v22.23.3-linux-x64');
  stub(path.join(node, 'bin', 'node'), 'echo v22.23.3');
  const ffmpeg = path.join(root, 'archives', 'ffmpeg', 'ffmpeg-n9.1-latest-linux64-gpl-9.1');
  stub(path.join(ffmpeg, 'bin', 'ffmpeg'), 'echo "ffmpeg version 9.1"');
  stub(path.join(ffmpeg, 'bin', 'ffprobe'), 'echo "ffprobe version 9.1"');
  const nodeArchive = path.join(root, 'archives', 'node.tar.gz');
  const ffmpegArchive = path.join(root, 'archives', 'ffmpeg.tar.xz');
  assert.equal(spawnSync('tar', ['-czf', nodeArchive, '-C', path.dirname(node), path.basename(node)]).status, 0);
  assert.equal(spawnSync('tar', ['-cJf', ffmpegArchive, '-C', path.dirname(ffmpeg), path.basename(ffmpeg)]).status, 0);
  return [[/^node-v.*\.tar\.gz$/, fs.readFileSync(nodeArchive)], [/^ffmpeg-.*\.tar\.xz$/, fs.readFileSync(ffmpegArchive)]];
}

const uvThatDownloadsThroughCurl = ({ template, failYtdlp }) => `
case "$1" in
  --version) echo uv 0.12 ;;
  venv)
    for folder; do :; done
    mkdir -p "$folder/bin"
    cat "${template}" > "$folder/bin/python"
    chmod +x "$folder/bin/python" ;;
  pip)
    ${failYtdlp ? 'case "$*" in *yt-dlp*) exit 1 ;; esac' : ''}
    curl --silent --show-error --fail --output /dev/null "https://pypi.org/simple/uv-pip" || exit 1
    for argument; do
      case "$argument" in */python) bin=$(dirname "$argument") ;; esac
    done
    case "$*" in *faster-whisper*) : > "$bin/faster-whisper-installed" ;; esac
    case "$*" in *vosk*) : > "$bin/vosk-installed" ;; esac
    case "$*" in *onnxruntime*) : > "$bin/face-runtime-installed" ;; esac
    case "$*" in *nvidia-cublas*) : > "$bin/nvidia-installed" ;; esac
    case "$*" in *yt-dlp*) printf '#!/bin/sh\\necho 2026.11.23\\n' > "$bin/yt-dlp"; chmod +x "$bin/yt-dlp" ;; esac ;;
esac`;

function emptyComputer({ failYtdlp = false } = {}) {
  const root = tempRoot();
  const bin = sandboxBin(root, ['curl', 'gzip', 'xz']);
  stub(path.join(bin, 'nvidia-smi'), 'echo "GPU 0: NVIDIA GeForce RTX 3060"');
  const home = path.join(root, 'home');
  fs.mkdirSync(home);
  const data = path.join(root, 'plugin data');
  const template = path.join(root, 'python-template');
  stub(template, pythonStandInScript());
  stub(path.join(data, 'runtime', 'uv', 'uv'), uvThatDownloadsThroughCurl({ template, failYtdlp }));
  return {
    root, bin, home, data, estudio: estudioFolder(root, { remotion: true }), env: { PATH: bin, HOME: home },
  };
}

async function withServer(computer, { served, matching }, body, options = {}) {
  const server = await slowDownloadServer({
    files: { ...served, 'uv-pip': Buffer.from('ok') }, matching, certificate: selfSignedCertificate(computer.root), ...options,
  });
  fs.writeFileSync(path.join(computer.home, '.curlrc'), curlConfigRoutingEveryDownloadTo(server.port));
  try {
    return await body(server);
  } finally {
    await server.close();
  }
}

function collected(child) {
  let out = '';
  let err = '';
  child.stdout.setEncoding('utf8').on('data', (part) => { out += part; });
  child.stderr.setEncoding('utf8').on('data', (part) => { err += part; });
  return new Promise((resolve) => { child.once('close', (code) => resolve({ code, out, err })); });
}

function startInstaller(computer, args, extraEnvironment = {}) {
  const child = spawn('/bin/sh', [instalar, ...args], { env: { ...computer.env, ...extraEnvironment } });
  return {
    child,
    exited: new Promise((resolve) => { child.once('exit', resolve); }),
    finished: collected(child),
  };
}

const prepare = (computer, manifest) => startInstaller(computer, ['tudo', computer.data, computer.estudio], { ESTUDIO_MODEL_MANIFEST: manifest }).finished;

const pause = (milliseconds) => new Promise((resolve) => { setTimeout(resolve, milliseconds); });

async function eventually(condition, { within = 12000 } = {}) {
  const until = Date.now() + within;
  while (!condition() && Date.now() < until) await pause(50);
  return condition();
}

function assertInOrder(text, fragments) {
  const positions = fragments.map((fragment) => text.indexOf(fragment));
  assert.ok(positions.every((position) => position >= 0), `every line is there: ${fragments.filter((_, index) => positions[index] < 0).join(' | ')}\n${text}`);
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, `in this order: ${fragments.join(' | ')}`);
}

function treeOf(folder, { apart = [] } = {}) {
  return fs.readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .filter((file) => !apart.includes(path.relative(folder, file)))
    .map((file) => `${path.relative(folder, file)} ${sha256(fs.readFileSync(file))}`)
    .sort();
}

const checkOf = (computer) => JSON.parse(spawnSync('/bin/sh', [verificar, '--json', computer.data, computer.estudio], { encoding: 'utf8', env: computer.env }).stdout);

const DOWNLOADS_ON_A_FRESH_COMPUTER = [
  'Node: pronto.', 'ffmpeg: pronto.', 'Modelo do segundo ouvinte: pronto.', 'Modelo de fala: pronto.',
  'Python com faster-whisper: pronto.', 'Transcrição na placa de vídeo NVIDIA: pronta.', 'yt-dlp: pronto.',
  'Segundo ouvinte (Vosk), o programa: pronto.', 'Detector de rosto, o programa: pronto.', 'Modelo do detector de rosto: pronto.',
];

const canServeTheTools = process.platform === 'linux' && opensslAvailable() && ['curl', 'gzip', 'xz'].every(has);
const needsTheTools = canServeTheTools ? {} : { skip: 'needs Linux with curl, gzip, xz and openssl' };

function freshDownloads(computer, options) {
  return {
    manifest: manifestOf(computer.root, 'https://github.com/rodrigorjsf/studio/releases/download/teste', options),
    served: servedFiles(),
    matching: archivesOf(computer.root),
  };
}

test('the tudo step downloads the pieces side by side, never more than three at once, leaves the computer ready and a second run downloads nothing', needsTheTools, async () => {
  const computer = emptyComputer();
  const downloads = freshDownloads(computer);

  await withServer(computer, downloads, async (server) => {
    const first = await prepare(computer, downloads.manifest);

    assert.equal(first.code, 0, first.out + first.err);
    assert.ok(server.peak() >= 2, `the downloads ran one after the other: ${server.peak()} at most at once`);
    assert.ok(server.peak() <= AT_MOST, `${server.peak()} downloads at once`);
    for (const line of DOWNLOADS_ON_A_FRESH_COMPUTER) assert.ok(first.out.includes(line), `${line}\n${first.out}`);
    assert.ok(first.out.includes('Remotion: já estava pronto.'));
    assert.equal(first.out.trimEnd().split('\n').at(-1), 'Computador preparado para editar vídeos.');
    assertInOrder(first.out, ['Python com faster-whisper: pronto.', 'Transcrição na placa de vídeo NVIDIA: pronta.', 'yt-dlp: pronto.', 'Segundo ouvinte (Vosk), o programa: pronto.', 'Detector de rosto, o programa: pronto.', 'Modelo do detector de rosto: pronto.']);
    assertInOrder(first.out, ['Node: pronto.', 'ffmpeg: pronto.', 'Modelo do segundo ouvinte: pronto.', 'Remotion: já estava pronto.']);
    assert.deepEqual(checkOf(computer).missing, []);
    assert.equal(fs.existsSync(path.join(computer.data, 'tmp')), false, 'no temporary download is left');
    assert.equal(fs.existsSync(path.join(computer.data, 'partial')), false, 'nothing is left waiting for a next run');

    const requestsSoFar = server.requests.length;
    const second = await prepare(computer, downloads.manifest);
    assert.equal(second.code, 0, second.out + second.err);
    assert.equal(server.requests.length, requestsSoFar, 'a prepared computer downloads nothing');
    assert.match(second.out, /Computador preparado para editar vídeos\.$/m);
  });
});

test('the computer the tudo step prepares is the one the steps run one after the other prepare', needsTheTools, async () => {
  const together = emptyComputer();
  const oneByOne = emptyComputer();
  const downloads = freshDownloads(together);
  const sameDownloads = freshDownloads(oneByOne);

  await withServer(together, downloads, async () => {
    const all = await prepare(together, downloads.manifest);
    assert.equal(all.code, 0, all.out + all.err);
  });
  await withServer(oneByOne, sameDownloads, async () => {
    for (const step of ['node', 'ffmpeg', 'python', 'ytdlp', 'modelo', 'vosk', 'rosto', 'remotion']) {
      const result = await startInstaller(oneByOne, [step, oneByOne.data, oneByOne.estudio], { ESTUDIO_MODEL_MANIFEST: sameDownloads.manifest }).finished;
      assert.equal(result.code, 0, `${step}\n${result.out}${result.err}`);
    }
  });

  const uv = path.join('runtime', 'uv', 'uv');
  assert.deepEqual(treeOf(together.data, { apart: [uv] }), treeOf(oneByOne.data, { apart: [uv] }));
  assert.deepEqual(checkOf(together).missing, []);
  assert.deepEqual(checkOf(oneByOne).missing, []);
});

test('a download that arrives corrupted is reported as today, nothing after it in its lane is fetched, and the other downloads still finish', needsTheTools, async () => {
  const computer = emptyComputer();
  const damaged = LISTENER_FILES[0];
  const downloads = freshDownloads(computer, { corrupt: [damaged] });

  await withServer(computer, downloads, async () => {
    const r = await prepare(computer, downloads.manifest);

    assert.equal(r.code, 1, r.out + r.err);
    assert.match(r.out, new RegExp(`O arquivo ${escaped(damaged)} do modelo do segundo ouvinte chegou corrompido e foi apagado\\. Tente de novo: o que já estava pronto continua pronto\\.`));
    assert.ok(r.out.includes('Modelo de fala: pronto.'), r.out);
    assert.ok(r.out.includes('Modelo do detector de rosto: pronto.'), r.out);
    assert.equal(r.out.includes('Remotion: já estava pronto.'), false, 'the lane that failed stops where it failed');
    assert.equal(r.out.includes('Computador preparado'), false);
    assert.equal(fs.existsSync(path.join(computer.data, 'modelos', 'vosk-model-small-pt-0.3', damaged)), false, 'the damaged file is not kept');
    for (const name of MODEL_FILES) assert.ok(fs.existsSync(path.join(computer.data, 'modelos', 'large-v3-turbo', name)), name);
    assert.equal(fs.existsSync(path.join(computer.data, 'tmp')), false);
  });
});

test('a download that fails is reported with the message of the step that runs alone, and the other lanes finish', needsTheTools, async () => {
  const computer = emptyComputer({ failYtdlp: true });
  const downloads = freshDownloads(computer);

  await withServer(computer, downloads, async () => {
    const r = await prepare(computer, downloads.manifest);

    assert.equal(r.code, 1, r.out + r.err);
    assert.ok(r.out.includes('Não consegui baixar o yt-dlp. Confira a internet e tente de novo: o que já estava pronto continua pronto.'), r.out);
    assert.ok(r.out.includes('Modelo de fala: pronto.'), r.out);
    assert.ok(r.out.includes('Modelo do segundo ouvinte: pronto.'), r.out);
    assert.equal(r.out.includes('Segundo ouvinte (Vosk), o programa'), false, 'what follows the failed download in its lane is not started');
    assert.equal(r.out.includes('Computador preparado'), false);
  });
});

test('a file cut halfway by an earlier run is continued inside the tudo step, and every file is still checked against its sha256', needsTheTools, async () => {
  const computer = emptyComputer();
  const downloads = freshDownloads(computer);
  const whole = contentOf('speech-model', 'model.bin');
  const half = Math.floor(whole.length / 2);
  const kept = path.join(computer.data, 'partial', 'speech-model', 'model.bin');
  fs.mkdirSync(path.dirname(kept), { recursive: true });
  fs.writeFileSync(kept, whole.subarray(0, half));

  await withServer(computer, downloads, async (server) => {
    const r = await prepare(computer, downloads.manifest);

    assert.equal(r.code, 0, r.out + r.err);
    assert.match(r.out, /continuando model\.bin de onde parou/);
    assert.deepEqual(server.requests.filter((request) => request.name === 'model.bin').map((request) => request.range), [`bytes=${half}-`]);
    assert.deepEqual(fs.readFileSync(path.join(computer.data, 'modelos', 'large-v3-turbo', 'model.bin')), whole);
    assert.equal(fs.existsSync(path.join(computer.data, 'partial')), false);
  });

  const damaged = emptyComputer();
  const wrong = freshDownloads(damaged, { corrupt: [FACE_FILES[0]] });
  await withServer(damaged, wrong, async () => {
    const r = await prepare(damaged, wrong.manifest);
    assert.equal(r.code, 1, r.out + r.err);
    assert.match(r.out, new RegExp(`O arquivo ${escaped(FACE_FILES[0])} do modelo do detector de rosto chegou corrompido e foi apagado`));
    assert.equal(fs.existsSync(path.join(damaged.data, 'modelos', 'rosto', FACE_FILES[0])), false);
  });
});

test('stopping the tudo step stops every lane: no download stays in flight and none starts afterwards', needsTheTools, async () => {
  const computer = emptyComputer();
  const downloads = freshDownloads(computer);

  await withServer(computer, downloads, async (server) => {
    const running = startInstaller(computer, ['tudo', computer.data, computer.estudio], { ESTUDIO_MODEL_MANIFEST: downloads.manifest });
    assert.ok(await eventually(() => server.inFlight() >= 2), 'two downloads were in flight');

    running.child.kill('SIGTERM');
    await running.exited;

    assert.ok(await eventually(() => server.inFlight() === 0), 'a download is still in flight after the installer stopped');
    const requestsAtTheStop = server.requests.length;
    const seenAtTheStop = server.requests.map((request) => request.name).join(' ');
    await pause(1500);
    assert.equal(server.requests.length, requestsAtTheStop, `a lane went on downloading after the installer stopped: ${seenAtTheStop} then ${server.requests.map((request) => request.name).join(' ')}`);
  }, { holdMilliseconds: 1500, meetAt: 2 });
});

const windowsTools = hasWindows ? {} : { skip: 'powershell.exe not available' };

function windowsInstall(computer, manifest) {
  const script = winPath(path.join(computer.mirror, 'scripts', 'instalar.ps1'));
  const command = `$env:ESTUDIO_MODEL_MANIFEST = '${winPath(manifest)}'; & powershell -NoProfile -ExecutionPolicy Bypass -File '${script}' -Step tudo -DataDir '${winPath(computer.data)}' -Estudio '${winPath(computer.estudio)}'; exit $LASTEXITCODE`;
  return collected(spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command]));
}

function computerWithoutModels() {
  const computer = windowsComputer();
  fs.rmSync(path.join(computer.data, 'modelos'), { recursive: true, force: true });
  fs.mkdirSync(path.join(computer.data, 'runtime', 'uv'), { recursive: true });
  fs.copyFileSync(computer.programs.node, path.join(computer.data, 'runtime', 'uv', 'uv.exe'));
  fs.rmSync(computer.programs.ytdlp, { force: true });
  fs.copyFileSync(computer.programs.node, computer.programs.ytdlp);
  return computer;
}

async function withWindowsServer(computer, options, body) {
  const server = await slowDownloadServer({ files: servedFiles(), host: '0.0.0.0' });
  try {
    return await body(server, manifestOf(computer.root, `http://localhost:${server.port}`, options));
  } finally {
    await server.close();
  }
}

test('on Windows the tudo step downloads in three PowerShell jobs, never more than three downloads at once, continues a file cut halfway, and the check then finds nothing missing', windowsTools, async () => {
  const computer = computerWithoutModels();
  const whole = contentOf('speech-model', 'model.bin');
  const half = Math.floor(whole.length / 2);
  const kept = path.join(computer.data, 'partial', 'speech-model', 'model.bin');
  fs.mkdirSync(path.dirname(kept), { recursive: true });
  fs.writeFileSync(kept, whole.subarray(0, half));

  await withWindowsServer(computer, {}, async (server, manifest) => {
    const r = await windowsInstall(computer, manifest);

    assert.equal(r.code, 0, r.out + r.err);
    assert.ok(server.peak() >= 2, `the downloads ran one after the other: ${server.peak()} at most at once`);
    assert.ok(server.peak() <= AT_MOST, `${server.peak()} downloads at once`);
    for (const line of ['Modelo de fala: pronto.', 'Modelo do segundo ouvinte: pronto.', 'Modelo do detector de rosto: pronto.', 'Remotion: já estava pronto.']) assert.ok(r.out.includes(line), `${line}\n${r.out}`);
    assert.equal(r.out.trimEnd().split(/\r?\n/).at(-1), 'Computador preparado para editar vídeos.');
    assert.match(r.out, /continuando model\.bin de onde parou/);
    assert.deepEqual(server.requests.filter((request) => request.name === 'model.bin').map((request) => request.range), [`bytes=${half}-`]);
    assert.deepEqual(computer.check().missing, []);
    for (const name of MODEL_FILES) assert.deepEqual(fs.readFileSync(path.join(computer.data, 'modelos', 'large-v3-turbo', ...name.split('/'))), contentOf('speech-model', name), name);
    assert.equal(fs.existsSync(path.join(computer.data, 'tmp')), false, 'no temporary download is left');
    assert.equal(fs.existsSync(path.join(computer.data, 'partial')), false, 'nothing is left waiting for a next run');

    const requestsSoFar = server.requests.length;
    const again = await windowsInstall(computer, manifest);
    assert.equal(again.code, 0, again.out + again.err);
    assert.equal(server.requests.length, requestsSoFar, 'a prepared computer downloads nothing');
  });
});

test('on Windows a program that does not come out of its install is reported as today and the other jobs still finish', windowsTools, async () => {
  const computer = computerWithoutModels();
  computer.setPythonReport({ vosk: false });

  await withWindowsServer(computer, {}, async (server, manifest) => {
    const r = await windowsInstall(computer, manifest);

    assert.equal(r.code, 1, r.out + r.err);
    assert.ok(r.out.includes('Não consegui fazer o programa do segundo ouvinte funcionar. Confira a internet e tente de novo: o que já estava pronto continua pronto.'), r.out);
    assert.ok(r.out.includes('Modelo de fala: pronto.'), r.out);
    assert.ok(r.out.includes('Modelo do segundo ouvinte: pronto.'), r.out);
    assert.equal(r.out.includes('Modelo do detector de rosto: pronto.'), false, 'what follows the failed step in its lane is not started');
    assert.equal(r.out.includes('Computador preparado'), false);
  });
});

test('on Windows a download that arrives corrupted is reported as today and the other jobs still finish', windowsTools, async () => {
  const computer = computerWithoutModels();
  const damaged = LISTENER_FILES[0];

  await withWindowsServer(computer, { corrupt: [damaged] }, async (server, manifest) => {
    const r = await windowsInstall(computer, manifest);

    assert.equal(r.code, 1, r.out + r.err);
    assert.match(r.out, new RegExp(`O arquivo ${escaped(damaged)} do modelo do segundo ouvinte chegou corrompido e foi apagado\\. Tente de novo: o que já estava pronto continua pronto\\.`));
    assert.ok(r.out.includes('Modelo de fala: pronto.'), r.out);
    assert.ok(r.out.includes('Modelo do detector de rosto: pronto.'), r.out);
    assert.equal(r.out.includes('Computador preparado'), false);
    assert.equal(fs.existsSync(path.join(computer.data, 'modelos', 'vosk-model-small-pt-0.3', ...damaged.split('/'))), false, 'the damaged file is not kept');
    assert.equal(fs.existsSync(path.join(computer.data, 'tmp')), false, 'no temporary download is left');
  });
});

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { countingStub, pythonStandIn, sandboxBin, tempRoot } from './stand-in-programs.mjs';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const pluginRoot = path.join(repoRoot, 'plugin', 'estudio');
export const verificar = path.join(pluginRoot, 'scripts', 'verificar.sh');
export const instalar = path.join(pluginRoot, 'scripts', 'instalar.sh');

const vendor = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'vendor.json'), 'utf8'));
export const filesOf = (id) => vendor.sources.find((source) => source.id === id).files.map((file) => file.name);
const template = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'template', 'package.json'), 'utf8'));
export const REMOTION_PIN = template.dependencies.remotion;
export const TYPESCRIPT_PIN = template.devDependencies.typescript;
export const OLD_REMOTION = '4.0.451';

export const cacheOf = (data) => path.join(data, 'cache', 'computer-check.txt');

export function estudioFolder(root, { remotion = false } = {}) {
  const folder = path.join(root, 'Meu Estúdio de Vídeos');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'estudio.json'), '{"schemaVersion": 1}\n');
  if (!remotion) return folder;
  const versions = { typescript: TYPESCRIPT_PIN, ...(remotion === true ? { remotion: REMOTION_PIN, '@remotion/cli': REMOTION_PIN } : remotion) };
  for (const [name, version] of Object.entries(versions)) {
    fs.mkdirSync(path.join(folder, 'node_modules', name), { recursive: true });
    fs.writeFileSync(path.join(folder, 'node_modules', name, 'package.json'), JSON.stringify({ name, version }, null, 2));
  }
  return folder;
}

export function fakeFasterWhisper(site) {
  const files = [path.join(site, 'faster_whisper', '__init__.py'), path.join(site, 'faster_whisper-1.2.1.dist-info', 'METADATA')];
  for (const file of files) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'package bytes\n');
  }
  return files;
}

export function writeFiles(folder, names) {
  for (const name of names) {
    fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    fs.writeFileSync(path.join(folder, name), `bytes of ${name}\n`);
  }
}

export function preparedComputer({ card = false, packages = ['fasterWhisper', 'vosk', 'nvidia', 'faceRuntime'] } = {}) {
  const root = tempRoot();
  const bin = sandboxBin(root, ['stat']);
  const data = path.join(root, 'plugin data');
  const log = path.join(root, 'runs.log');
  const runtime = path.join(data, 'runtime');
  const programs = {
    node: path.join(runtime, 'node', 'bin', 'node'),
    ffmpeg: path.join(runtime, 'ffmpeg', 'ffmpeg'),
    ffprobe: path.join(runtime, 'ffmpeg', 'ffprobe'),
    python: path.join(runtime, 'python', 'bin', 'python'),
    ytdlp: path.join(runtime, 'python', 'bin', 'yt-dlp'),
  };
  countingStub(programs.node, log, 'echo v22.23.3');
  countingStub(programs.ffmpeg, log, 'echo "ffmpeg version 9.0"');
  countingStub(programs.ffprobe, log, 'echo "ffprobe version 9.0"');
  countingStub(programs.ytdlp, log, 'echo 2026.11.23');
  const packageFiles = fakeFasterWhisper(path.join(runtime, 'python', 'lib', 'site-packages'));
  pythonStandIn(programs.python, { installed: packages, files: packageFiles, log });
  writeFiles(path.join(data, 'modelos', 'large-v3-turbo'), filesOf('speech-model'));
  writeFiles(path.join(data, 'modelos', 'vosk-model-small-pt-0.3'), filesOf('local-listener'));
  writeFiles(path.join(data, 'modelos', 'rosto'), filesOf('face-detector'));
  if (card) countingStub(path.join(bin, 'nvidia-smi'), log, 'echo "GPU 0: NVIDIA GeForce RTX 3060"');
  const estudio = estudioFolder(root, { remotion: true });
  const env = { PATH: bin, HOME: path.join(root, 'home') };
  fs.mkdirSync(env.HOME);

  const run = (script, args) => spawnSync('/bin/sh', [script, ...args], { encoding: 'utf8', env });
  return {
    root, bin, data, estudio, env, programs, packageFiles, log, cache: cacheOf(data),
    runs: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : []),
    check: (folder = estudio) => JSON.parse(run(verificar, ['--json', data, folder]).stdout),
    hookLine: (folder = estudio) => run(verificar, [data, folder]).stdout,
    install: (step, folder = estudio, extraEnv = {}) => spawnSync('/bin/sh', [instalar, step, data, folder], { encoding: 'utf8', env: { ...env, ...extraEnv } }),
  };
}

export function changeFile(file) {
  fs.appendFileSync(file, ':\n');
  const later = new Date(Date.now() + 60_000);
  fs.utimesSync(file, later, later);
}

export const countOf = (runs, program) => runs.filter((line) => line.startsWith(`${program} `)).length;

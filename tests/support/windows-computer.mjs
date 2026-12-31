import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { firstAnswer } from './first-answer.mjs';
import { tempRoots } from './stand-in-programs.mjs';
import { cacheOf, estudioFolder, fakeFasterWhisper, filesOf, pluginRoot, writeFiles } from './computer.mjs';

export const hasWindows = spawnSync('powershell.exe', ['-NoProfile', '-Command', 'exit 0']).status === 0;

export const windows = (linuxPath) => spawnSync('wslpath', ['-w', linuxPath], { encoding: 'utf8' }).stdout.trim();
export const linux = (windowsPath) => spawnSync('wslpath', ['-u', windowsPath], { encoding: 'utf8' }).stdout.trim();
export const powershellAnswer = (question) => firstAnswer(() => spawnSync('powershell.exe', ['-NoProfile', '-Command', question], { encoding: 'utf8' }).stdout, { question });
let systemFolder;
const systemProgram = (name) => {
  systemFolder ??= linux(powershellAnswer('"$env:SystemRoot\\System32"'));
  return path.join(systemFolder, name);
};

export const powershell = (args, env = '') => spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', `${env} & powershell -NoProfile -ExecutionPolicy Bypass ${args}; exit $LASTEXITCODE`], { encoding: 'utf8' });

export function pluginMirror(root) {
  const mirror = path.join(root, 'plugin', 'estudio');
  fs.mkdirSync(path.join(mirror, 'scripts', 'lib'), { recursive: true });
  fs.mkdirSync(path.join(mirror, 'template'), { recursive: true });
  for (const file of ['verificar.ps1', 'instalar.ps1', 'alinhar-remotion.mjs', 'remotion-do-computador.mjs', 'lib/ferramentas.ps1', 'lib/pacotes-fixos.mjs', 'lib/remotion-do-computador.mjs', 'lib/ligacao.mjs']) fs.copyFileSync(path.join(pluginRoot, 'scripts', file), path.join(mirror, 'scripts', file));
  fs.copyFileSync(path.join(pluginRoot, 'vendor.json'), path.join(mirror, 'vendor.json'));
  fs.copyFileSync(path.join(pluginRoot, 'template', 'package.json'), path.join(mirror, 'template', 'package.json'));
  return mirror;
}

export function windowsPythonStandIn(program, mirror, packageFiles = [], report = {}) {
  fs.mkdirSync(path.dirname(program), { recursive: true });
  if (!fs.existsSync(program)) fs.copyFileSync(systemProgram('more.com'), program);
  fs.writeFileSync(path.join(mirror, 'scripts', 'verificar-python.py'), JSON.stringify({
    fasterWhisper: true, vosk: true, nvidiaLibraries: true, faceRuntime: true, files: packageFiles.map(windows), ...report,
  }));
}

let counter = 0;

export function windowsScratchRoot(name) {
  const temp = powershellAnswer('[IO.Path]::GetTempPath()');
  counter += 1;
  const root = linux(`${temp}${name} ${process.pid} ${counter}`);
  fs.mkdirSync(root, { recursive: true });
  tempRoots.push(root);
  return root;
}

export function windowsComputer() {
  const root = windowsScratchRoot('estúdio verificar');

  const mirror = pluginMirror(root);

  const data = path.join(root, 'dados do plugin');
  const runtime = path.join(data, 'runtime');
  const programs = {
    node: path.join(runtime, 'node', 'bin', 'node.exe'),
    ffmpeg: path.join(runtime, 'ffmpeg', 'ffmpeg.exe'),
    ffprobe: path.join(runtime, 'ffmpeg', 'ffprobe.exe'),
    python: path.join(runtime, 'python', 'Scripts', 'python.exe'),
    ytdlp: path.join(runtime, 'python', 'Scripts', 'yt-dlp.exe'),
  };
  for (const name of ['node', 'ffmpeg', 'ffprobe']) {
    fs.mkdirSync(path.dirname(programs[name]), { recursive: true });
    fs.copyFileSync(systemProgram('attrib.exe'), programs[name]);
  }
  fs.mkdirSync(path.dirname(programs.ytdlp), { recursive: true });
  fs.copyFileSync(systemProgram('where.exe'), programs.ytdlp);

  const packageFiles = fakeFasterWhisper(path.join(runtime, 'python', 'Lib', 'site-packages'));
  const setPythonReport = (report) => windowsPythonStandIn(programs.python, mirror, packageFiles, report);
  setPythonReport({});
  writeFiles(path.join(data, 'modelos', 'large-v3-turbo'), filesOf('speech-model'));
  writeFiles(path.join(data, 'modelos', 'vosk-model-small-pt-0.3'), filesOf('local-listener'));
  writeFiles(path.join(data, 'modelos', 'rosto'), filesOf('face-detector'));
  const estudio = estudioFolder(root, { remotion: true });

  const script = (folder, name) => windows(path.join(folder, 'scripts', name));
  return {
    root, data, estudio, programs, setPythonReport, mirror, cache: cacheOf(data),
    check: (folder = estudio) => JSON.parse(powershell(`-File '${script(mirror, 'verificar.ps1')}' -Json -DataDir '${windows(data)}' -Estudio '${windows(folder)}'`).stdout),
    hookLine: (folder = estudio) => powershell(`-File '${script(mirror, 'verificar.ps1')}' -DataDir '${windows(data)}' -Estudio '${windows(folder)}'`).stdout.trim(),
    install: (step, folder = estudio, env = '') => powershell(`-File '${script(mirror, 'instalar.ps1')}' -Step ${step} -DataDir '${windows(data)}' -Estudio '${windows(folder)}'`, env),
  };
}

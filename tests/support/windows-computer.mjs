import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { tempRoots } from './stand-in-programs.mjs';
import { cacheOf, estudioFolder, filesOf, pluginRoot, writeFiles } from './computer.mjs';

export const hasWindows = spawnSync('powershell.exe', ['-NoProfile', '-Command', 'exit 0']).status === 0;

export const windows = (linuxPath) => spawnSync('wslpath', ['-w', linuxPath], { encoding: 'utf8' }).stdout.trim();
const linux = (windowsPath) => spawnSync('wslpath', ['-u', windowsPath], { encoding: 'utf8' }).stdout.trim();
const systemProgram = (name) => linux(spawnSync('powershell.exe', ['-NoProfile', '-Command', `"$env:SystemRoot\\System32\\${name}"`], { encoding: 'utf8' }).stdout.trim());

export const powershell = (args, env = '') => spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', `${env} & powershell -NoProfile -ExecutionPolicy Bypass ${args}; exit $LASTEXITCODE`], { encoding: 'utf8' });

export function pluginMirror(root) {
  const mirror = path.join(root, 'plugin', 'estudio');
  fs.mkdirSync(path.join(mirror, 'scripts', 'lib'), { recursive: true });
  fs.mkdirSync(path.join(mirror, 'template'), { recursive: true });
  for (const file of ['verificar.ps1', 'instalar.ps1', 'lib/ferramentas.ps1']) fs.copyFileSync(path.join(pluginRoot, 'scripts', file), path.join(mirror, 'scripts', file));
  fs.copyFileSync(path.join(pluginRoot, 'vendor.json'), path.join(mirror, 'vendor.json'));
  fs.copyFileSync(path.join(pluginRoot, 'template', 'package.json'), path.join(mirror, 'template', 'package.json'));
  return mirror;
}

export function standInPython(program, mirror, packageFiles = [], report = {}) {
  fs.mkdirSync(path.dirname(program), { recursive: true });
  if (!fs.existsSync(program)) fs.copyFileSync(systemProgram('more.com'), program);
  fs.writeFileSync(path.join(mirror, 'scripts', 'verificar-python.py'), JSON.stringify({
    fasterWhisper: true, vosk: true, nvidiaLibraries: true, files: packageFiles.map(windows), ...report,
  }));
}

let counter = 0;

export function windowsComputer() {
  const temp = spawnSync('powershell.exe', ['-NoProfile', '-Command', '[IO.Path]::GetTempPath()'], { encoding: 'utf8' }).stdout.trim();
  counter += 1;
  const root = linux(`${temp}estúdio verificar ${process.pid} ${counter}`);
  fs.mkdirSync(root, { recursive: true });
  tempRoots.push(root);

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

  const site = path.join(runtime, 'python', 'Lib', 'site-packages');
  const packageFiles = [path.join(site, 'faster_whisper', '__init__.py'), path.join(site, 'faster_whisper-1.2.1.dist-info', 'METADATA')];
  for (const file of packageFiles) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'package bytes\n');
  }
  const answer = (report) => standInPython(programs.python, mirror, packageFiles, report);
  answer({});
  writeFiles(path.join(data, 'modelos', 'large-v3-turbo'), filesOf('speech-model'));
  writeFiles(path.join(data, 'modelos', 'vosk-model-small-pt-0.3'), filesOf('local-listener'));
  const estudio = estudioFolder(root);

  const script = (folder, name) => windows(path.join(folder, 'scripts', name));
  return {
    root, data, estudio, programs, answer, mirror, cache: cacheOf(data),
    check: (folder = estudio) => JSON.parse(powershell(`-File '${script(mirror, 'verificar.ps1')}' -Json -DataDir '${windows(data)}' -Estudio '${windows(folder)}'`).stdout),
    hookLine: (folder = estudio) => powershell(`-File '${script(mirror, 'verificar.ps1')}' -DataDir '${windows(data)}' -Estudio '${windows(folder)}'`).stdout.trim(),
    install: (step, folder = estudio, env = '') => powershell(`-File '${script(mirror, 'instalar.ps1')}' -Step ${step} -DataDir '${windows(data)}' -Estudio '${windows(folder)}'`, env),
  };
}

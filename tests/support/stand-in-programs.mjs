import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after } from 'node:test';

export const tempRoots = [];
after(() => tempRoots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

export function tempRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio preparo '));
  tempRoots.push(root);
  return root;
}

const BASIC_UTILITIES = ['sh', 'uname', 'sed', 'dirname', 'cat', 'mkdir', 'rm', 'rmdir', 'mv', 'chmod', 'ls', 'tar', 'tr', 'head', 'sha256sum', 'shasum', 'sleep'];

export function sandboxBin(root, extraUtilities = []) {
  const bin = path.join(root, 'bin');
  fs.mkdirSync(bin);
  for (const name of [...BASIC_UTILITIES, ...extraUtilities]) {
    const real = spawnSync('/bin/sh', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim();
    if (real) fs.symlinkSync(real, path.join(bin, name));
  }
  return bin;
}

export function stub(file, script) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `#!/bin/sh\n${script}\n`);
  fs.chmodSync(file, 0o755);
}

const MARKERS = { fasterWhisper: 'faster-whisper-installed', vosk: 'vosk-installed', nvidia: 'nvidia-installed', faceRuntime: 'face-runtime-installed' };

const pythonProbeAnswer = `reported() { if [ -f "$here/$1" ]; then echo true; else echo false; fi; }
printf '{\\n"fasterWhisper": %s,\\n"vosk": %s,\\n"nvidiaLibraries": %s,\\n"faceRuntime": %s,\\n"files": [\\n' "$(reported ${MARKERS.fasterWhisper})" "$(reported ${MARKERS.vosk})" "$(reported ${MARKERS.nvidia})" "$(reported ${MARKERS.faceRuntime})"
sed 's/.*/"&"/;$!s/$/,/' "$here/probe-files" 2>/dev/null
printf ']\\n}\\n'`;

export const pythonMarker = (program, package_) => path.join(path.dirname(program), MARKERS[package_]);

export const pythonStandInScript = (log = null) => `here=$(dirname "$0")
${log ? `printf '%s\\n' "python $*" >> "${log}"\n` : ''}case "$1" in
  *verificar-python.py)
${pythonProbeAnswer} ;;
esac`;

export function pythonStandIn(program, { installed = [], files = [], log = null } = {}) {
  stub(program, pythonStandInScript(log));
  for (const package_ of Object.keys(MARKERS)) {
    if (installed.includes(package_)) fs.writeFileSync(pythonMarker(program, package_), '');
    else fs.rmSync(pythonMarker(program, package_), { force: true });
  }
  fs.writeFileSync(path.join(path.dirname(program), 'probe-files'), files.map((file) => `${file}\n`).join(''));
}

export function countingStub(file, log, script = '') {
  stub(file, `printf '%s\\n' "${path.basename(file)} $*" >> "${log}"\n${script}`);
}

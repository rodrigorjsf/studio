import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { estudio, gravadoAprovado, run } from './narrado.mjs';
import { intervalsOf, timedStepProgram } from './step-log.mjs';
import { newTemporaryFolder } from './temporary-folder.mjs';

export const PROJETO = 'Minha Empresa';
export const VIDEO = 'Dica rápida';

const standInProgram = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ingestao-programa.mjs');
const SAMPLING_HOLD_MS = 150;
const DEFAULT_SPEECH_HOLD_MS = 300;

const executable = (file, body) => {
  fs.writeFileSync(file, body, { mode: 0o755 });
  return file;
};

const pythonScript = (log) => `#!/bin/sh
case "$(basename "$1")" in
  transcrever.py) name=speech; hold="\${INGESTAO_FALA_DEMORA:-${DEFAULT_SPEECH_HOLD_MS}}" ;;
  amostrar.py) case "$*" in *visao-geral*) name=overview ;; *) name=zone ;; esac; hold=${SAMPLING_HOLD_MS} ;;
  detectar-rosto.py) name=detection; hold=${SAMPLING_HOLD_MS} ;;
esac
exec "${process.execPath}" "${timedStepProgram}" "${log}" "$name" "$hold" -- "${process.execPath}" "${standInProgram}" "$@"
`;

export function ingestStandIns() {
  const root = newTemporaryFolder('estúdio ingestão ');
  const log = path.join(root, 'passos.log');
  const ffmpeg = executable(path.join(root, 'ffmpeg'), '#!/bin/sh\nfor last; do :; done\n: > "$last"\n');
  const ffprobe = executable(path.join(root, 'ffprobe'), '#!/bin/sh\nexit 0\n');
  const python = executable(path.join(root, 'python'), pythonScript(log));
  const recording = path.join(root, 'gravação.mp4');
  fs.writeFileSync(recording, 'a recording');
  return {
    root, log, ffmpeg, ffprobe, python, recording, modelos: path.join(root, 'modelos'), steps: () => intervalsOf(log),
  };
}

export function gravadoWithRecording({ recording }) {
  const dir = estudio();
  gravadoAprovado(dir, PROJETO);
  const created = run('novo-video', dir, PROJETO, VIDEO, recording).out;
  assert.equal(created.created, true, JSON.stringify(created));
  const folder = path.join(dir, 'projetos', PROJETO, 'videos', VIDEO);
  return { dir, folder, original: created.original };
}

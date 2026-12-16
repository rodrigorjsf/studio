import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pluginRoot, repoRoot } from './narrado.mjs';
import { ffmpeg, tools } from './tools.mjs';

export const detectorScript = path.join(pluginRoot, 'scripts', 'frames', 'detectar-rosto.py');
export const portrait = path.join(repoRoot, 'tests', 'fixtures', 'rosto', 'retrato.jpg');

export const PORTRAIT = { width: 610, head: { left: 150, top: 50, right: 487, bottom: 528 } };
export const FRAME = { width: 512, height: 910 };
export const BOX_TOLERANCE = 0.04;

const dataFolder = process.env.ESTUDIO_DADOS ?? '';
export const modelsFolder = process.env.ESTUDIO_MODELOS ?? path.join(dataFolder, 'modelos');
const modelFile = path.join(modelsFolder, 'rosto', 'face_detection_yunet_2026may.onnx');

const hasRuntime = () => spawnSync(tools.python, ['-c', 'import numpy, onnxruntime'], { encoding: 'utf8' }).status === 0;
export const needsPython = tools.python && tools.ffmpeg ? {} : { skip: 'no provisioned Python/ffmpeg (set ESTUDIO_DADOS to an installed plugin data folder)' };
export const needsFaceDetector = !needsPython.skip && fs.existsSync(modelFile) && hasRuntime()
  ? {}
  : { skip: 'the face detector is not prepared (run `sh plugin/estudio/scripts/instalar.sh rosto <plugin data folder>`; its model is expected in <ESTUDIO_MODELOS>/rosto)' };

export function headBoxIn(placement, frame = FRAME) {
  const scale = placement.width / PORTRAIT.width;
  const { left, top, right, bottom } = PORTRAIT.head;
  return {
    x: (placement.left + left * scale) / frame.width,
    y: (placement.top + top * scale) / frame.height,
    largura: ((right - left) * scale) / frame.width,
    altura: ((bottom - top) * scale) / frame.height,
  };
}

export function writeFrameWith(file, filters) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  ffmpeg('-i', portrait, '-f', 'lavfi', '-i', `color=c=gray:s=${FRAME.width}x${FRAME.height}:d=1`, '-filter_complex', filters, '-frames:v', '1', '-q:v', '3', file);
}

export const placedPortrait = (file, { width, left, top }) => writeFrameWith(file, `[0:v]scale=${width}:-2[p];[1:v][p]overlay=${left}:${top}`);

export function samplesOf(folder, files) {
  const samples = {
    modo: 'zona-do-rosto',
    meta: { duration_seconds: files.length + 0.5, width: 1080, height: 1920, codec: 'h264', size_bytes: 1, has_audio: true, has_video: true },
    dedup: false,
    fps: 1,
    engine: 'uniform',
    frames: files.map((file, index) => ({ index, timestamp_seconds: index, path: file, reason: 'uniform' })),
  };
  const target = path.join(folder, 'amostras.json');
  fs.writeFileSync(target, JSON.stringify(samples));
  return target;
}

export function detectFaces(samplesFile, ...args) {
  const r = spawnSync(tools.python, [detectorScript, samplesFile, '--modelos', modelsFolder, '--ffmpeg', tools.ffmpeg, ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

export const measurementsOf = (folder) => JSON.parse(fs.readFileSync(path.join(folder, 'medicoes.json'), 'utf8'));

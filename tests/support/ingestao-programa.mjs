import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const [scriptPath, ...args] = process.argv.slice(2);
const script = path.basename(scriptPath);
const valueOf = (flag) => args[args.indexOf(flag) + 1];

const FRAME_TIMES = { 'visao-geral': [0, 2], 'zona-do-rosto': [0, 1, 2, 3] };
const DURATION_SECONDS = 3.5;
const FACE = { x: 0.3, y: 0.15, largura: 0.3, altura: 0.2 };
const WORDS = [{ w: 'olá', s: 0.1, e: 0.4 }, { w: 'tudo', s: 0.5, e: 0.8 }, { w: 'bem', s: 0.9, e: 1.2 }];

function failIfAsked() {
  const [failing, status, message] = (process.env.INGESTAO_FALHA ?? '').split(':');
  if (failing !== script) return;
  process.stderr.write(`${message}\n`);
  process.exit(Number(status));
}

function requireExecutable(flag) {
  const program = valueOf(flag);
  try {
    fs.accessSync(program, fs.constants.X_OK);
  } catch {
    process.stderr.write(`${flag} ${program} is not an executable program\n`);
    process.exit(1);
  }
  return program;
}

function transcribe() {
  const [video, saida] = args;
  if (!fs.statSync(video, { throwIfNoEntry: false })?.isFile()) throw new Error(`video not found: ${video}`);
  fs.mkdirSync(saida, { recursive: true });
  fs.writeFileSync(path.join(saida, 'palavras.json'), JSON.stringify(WORDS));
  fs.writeFileSync(path.join(saida, 'transcript.md'), '[00:00.100] olá tudo bem\n');
  const kit = valueOf('--kit');
  if (kit) JSON.parse(fs.readFileSync(kit, 'utf8'));
  process.stdout.write(`${JSON.stringify({ palavras: WORDS.length, frases: 1, duracao: DURATION_SECONDS, modelo: 'large-v3-turbo', dispositivo: 'cuda', saida })}\n`);
}

function sample() {
  const [video, outDir] = args;
  const mode = valueOf('--modo');
  const ffmpeg = requireExecutable('--ffmpeg');
  requireExecutable('--ffprobe');
  if (!fs.statSync(video, { throwIfNoEntry: false })?.isFile()) throw new Error(`video not found: ${video}`);
  fs.mkdirSync(outDir, { recursive: true });
  const frames = FRAME_TIMES[mode].map((seconds, index) => {
    const file = path.join(outDir, `frame_${String(index + 1).padStart(4, '0')}.jpg`);
    spawnSync(ffmpeg, ['-y', file]);
    return { index, timestamp_seconds: seconds, path: file, reason: 'uniform' };
  });
  process.stdout.write(`${JSON.stringify({
    modo: mode,
    meta: { duration_seconds: DURATION_SECONDS, width: 1080, height: 1920, codec: 'h264', has_audio: true },
    dedup: mode === 'visao-geral',
    fps: 1,
    frames,
  }, null, 2)}\n`);
}

function detect() {
  const [samplesFile] = args;
  requireExecutable('--ffmpeg');
  const samples = JSON.parse(fs.readFileSync(samplesFile, 'utf8'));
  for (const { path: frame } of samples.frames) {
    if (!fs.existsSync(frame)) throw new Error(`frame not found: ${frame}`);
  }
  const folder = path.dirname(samplesFile);
  const measurements = samples.frames.map(({ timestamp_seconds: t }) => ({ t, rosto: FACE, confianca: 0.95 }));
  fs.writeFileSync(path.join(folder, 'medicoes.json'), `${JSON.stringify(measurements)}\n`);
  const sheet = path.join(folder, 'folha-de-contato.jpg');
  fs.writeFileSync(sheet, 'sheet');
  process.stdout.write(`${JSON.stringify({
    medicoes: path.join(folder, 'medicoes.json'),
    folhas: [sheet],
    quadros: measurements.length,
    quadrosComRosto: measurements.length,
    uniao: FACE,
    modelo: 'face_detection_yunet_2026may.onnx',
    limiteDeConfianca: 0.85,
    revisar: [],
  }, null, 2)}\n`);
}

failIfAsked();
({ 'transcrever.py': transcribe, 'amostrar.py': sample, 'detectar-rosto.py': detect })[script]();

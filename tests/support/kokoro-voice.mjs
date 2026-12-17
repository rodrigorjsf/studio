import fs from 'node:fs';
import path from 'node:path';
import { readLogLines } from './log-lines.mjs';
import { newTemporaryFolder } from './temporary-folder.mjs';

export const KOKORO_VOICE = 'pm_alex';
export const KOKORO_SAMPLE_RATE = 24000;
export const KOKORO_MODEL_TOKENS = 510;
export const KOKORO_TONE_HERTZ = 450;
export const KOKORO_TONE_AMPLITUDE = 12000;
export const FRAME_HEADER_BYTES = 8;
export const STATUS_SPOKEN = 0;
export const STATUS_NOTHING_TO_SAY = 3;
export const STATUS_TOO_MANY_PHONEMES = 4;
export const STAND_IN_ESPEAK_LIBRARY = 'library-found-by-the-python';
export const STAND_IN_ESPEAK_DATA = 'data-found-by-the-python';

const standIn = (body) => `#!${process.execPath}
const fs = require('node:fs');
const log = process.env.STAND_IN_LOG;
const record = (entry) => {
  if (!log) return;
  const { PYTHONUTF8, PHONEMIZER_ESPEAK_LIBRARY, PHONEMIZER_ESPEAK_DATA_PATH } = process.env;
  const environment = { names: Object.keys(process.env), PYTHONUTF8, PHONEMIZER_ESPEAK_LIBRARY, PHONEMIZER_ESPEAK_DATA_PATH };
  fs.appendFileSync(log, JSON.stringify({ ...entry, environment }) + '\\n');
};
${body}
`;

const standInPython = standIn(`
const [script, command, ...args] = process.argv.slice(2);
if (command === 'caminhos-do-espeak') {
  record({ program: 'python', command, script });
  process.stdout.write(JSON.stringify({ library: ${JSON.stringify(STAND_IN_ESPEAK_LIBRARY)}, data: ${JSON.stringify(STAND_IN_ESPEAK_DATA)} }));
  process.exit(0);
}
record({ program: 'python', command, script, args });
const modelTokens = Number(process.env.STAND_IN_MODEL_TOKENS ?? ${KOKORO_MODEL_TOKENS});
const requestsAnswered = process.env.STAND_IN_PYTHON_FAILS ? 0 : Number(process.env.STAND_IN_PYTHON_DIES_AFTER ?? Infinity);
const rate = ${KOKORO_SAMPLE_RATE};
const samples = new Int16Array(rate);
for (let index = 0; index < samples.length; index += 1) samples[index] = Math.round(${KOKORO_TONE_AMPLITUDE} * Math.sin((2 * Math.PI * ${KOKORO_TONE_HERTZ} * index) / rate));
const tone = Buffer.from(samples.buffer);
const frameOf = (status, payload) => {
  const header = Buffer.alloc(${FRAME_HEADER_BYTES});
  header.writeUInt32LE(status, 0);
  header.writeUInt32LE(payload.length, 4);
  return Buffer.concat([header, payload]);
};
let answered = 0;
const lines = require('node:readline').createInterface({ input: process.stdin });
lines.on('close', () => record({ program: 'python', command: 'fim' }));
lines.on('line', (heard) => {
  if (answered >= requestsAnswered) {
    process.stderr.write(process.env.STAND_IN_PYTHON_FAILS ?? 'died');
    process.exit(1);
  }
  const status = Number(process.env.STAND_IN_FRAME_STATUS ?? ([...heard].length > modelTokens ? ${STATUS_TOO_MANY_PHONEMES} : ${STATUS_SPOKEN}));
  record({ program: 'python', command: 'fonemas', heard, status });
  answered += 1;
  process.stdout.write(frameOf(status, status === ${STATUS_SPOKEN} ? tone : Buffer.alloc(0)));
});
`);

const standInPhonemize = standIn(`
const text = fs.readFileSync(0, 'utf8');
record({ program: 'phonemize', args: process.argv.slice(2), text });
if (process.env.STAND_IN_PHONEMIZE_FAILS) {
  process.stderr.write(process.env.STAND_IN_PHONEMIZE_FAILS);
  process.exit(1);
}
const repeats = Number(process.env.STAND_IN_PHONEMES_PER_CHARACTER ?? 1);
const phonemes = process.env.STAND_IN_PHONEMES ?? [...text.trim()].map((character) => character.repeat(repeats)).join('');
process.stdout.write(phonemes + ' \\n');
`);

export function framesOf(output) {
  const frames = [];
  let offset = 0;
  while (offset + FRAME_HEADER_BYTES <= output.length) {
    const status = output.readUInt32LE(offset);
    const length = output.readUInt32LE(offset + 4);
    frames.push({ status, audio: output.subarray(offset + FRAME_HEADER_BYTES, offset + FRAME_HEADER_BYTES + length) });
    offset += FRAME_HEADER_BYTES + length;
  }
  return frames;
}

export function installKokoroVoice({
  python = true, phonemize = true, model = true, vector = true, windows = false,
} = {}) {
  const data = newTemporaryFolder('estudio-dados-');
  const programs = path.join(data, 'runtime', 'python', windows ? 'Scripts' : 'bin');
  const executable = (name) => path.join(programs, windows ? `${name}.exe` : name);
  fs.mkdirSync(programs, { recursive: true });
  if (python) fs.writeFileSync(executable('python'), standInPython, { mode: 0o755 });
  if (phonemize) fs.writeFileSync(executable('phonemize'), standInPhonemize, { mode: 0o755 });
  const folder = path.join(data, 'modelos', 'voz', 'kokoro');
  fs.mkdirSync(folder, { recursive: true });
  if (model) fs.writeFileSync(path.join(folder, 'kokoro-v1.0.onnx'), 'onnx');
  if (vector) fs.writeFileSync(path.join(folder, `${KOKORO_VOICE}.npy`), 'npy');
  const log = path.join(data, 'programs.log');
  const records = () => readLogLines(log);
  const runsOf = (program, command) => records().filter((record) => record.program === program && (command === undefined || record.command === command));
  return {
    data,
    log,
    programs,
    executable,
    modelFile: path.join(folder, 'kokoro-v1.0.onnx'),
    vectorFile: path.join(folder, `${KOKORO_VOICE}.npy`),
    records,
    phonemizeRuns: () => runsOf('phonemize'),
    modelLoads: () => runsOf('python', 'falar'),
    modelEnds: () => runsOf('python', 'fim'),
    speechRuns: () => runsOf('python', 'fonemas'),
    spokenRuns: () => runsOf('python', 'fonemas').filter((run) => run.status === STATUS_SPOKEN),
    pathRuns: () => runsOf('python', 'caminhos-do-espeak'),
    environment: { CLAUDE_PLUGIN_DATA: data, STAND_IN_LOG: log },
  };
}

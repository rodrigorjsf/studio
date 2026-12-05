import fs from 'node:fs';
import path from 'node:path';
import { readLogLines } from './log-lines.mjs';
import { newTemporaryFolder } from './temporary-folder.mjs';

export const KOKORO_VOICE = 'pm_alex';
export const KOKORO_SAMPLE_RATE = 24000;
export const KOKORO_MODEL_TOKENS = 510;
export const KOKORO_TONE_HERTZ = 450;
export const KOKORO_TONE_AMPLITUDE = 12000;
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
const heard = fs.readFileSync(0, 'utf8');
const modelTokens = Number(process.env.STAND_IN_MODEL_TOKENS ?? ${KOKORO_MODEL_TOKENS});
const exitCode = process.env.STAND_IN_PYTHON_FAILS ? 1 : Number(process.env.STAND_IN_PYTHON_EXIT ?? ([...heard].length > modelTokens ? 4 : 0));
record({ program: 'python', command, script, args, heard, exitCode });
if (exitCode !== 0) {
  process.stderr.write(process.env.STAND_IN_PYTHON_FAILS ?? 'refused');
  process.exit(exitCode);
}
const rate = ${KOKORO_SAMPLE_RATE};
const samples = new Int16Array(rate);
for (let index = 0; index < samples.length; index += 1) samples[index] = Math.round(${KOKORO_TONE_AMPLITUDE} * Math.sin((2 * Math.PI * ${KOKORO_TONE_HERTZ} * index) / rate));
process.stdout.write(Buffer.from(samples.buffer));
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
    speechRuns: () => runsOf('python', 'falar'),
    spokenRuns: () => runsOf('python', 'falar').filter((run) => run.exitCode === 0),
    pathRuns: () => runsOf('python', 'caminhos-do-espeak'),
    environment: { CLAUDE_PLUGIN_DATA: data, STAND_IN_LOG: log },
  };
}

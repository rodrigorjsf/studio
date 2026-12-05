import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { processorsOf } from '../scripts/lib/valores.mjs';
import { chunkText } from './chunking.mjs';
import { isWindows, pluginDataFolder } from './programs.mjs';
import { Refusal } from './refusal.mjs';
import { withoutKeys } from './services.mjs';
import { decodeAudio, joinWithoutClicks, silence } from './wav.mjs';

export const KOKORO_LABEL = 'The free voice';
export const KOKORO_CHUNK_LIMIT = { unit: 'characters', max: 400 };
export const KOKORO_PAUSE_SECONDS = 0.35;

const VOICE = 'pm_alex';
const MODEL_FILE = 'kokoro-v1.0.onnx';
const SAMPLE_RATE = 24000;
const SYNTHESIZER = fileURLToPath(new URL('../scripts/sintetizar-kokoro.py', import.meta.url));
const PHONEMIZER_ARGUMENTS = ['-l', 'pt-br', '--tie', '^', '--with-stress', '--preserve-punctuation', '--language-switch', 'remove-flags'];
const PHONEME_PAIRS = [
  ['a^ɪ', 'I'], ['a^ʊ', 'W'], ['d^z', 'ʣ'], ['d^ʒ', 'ʤ'], ['e^ɪ', 'A'], ['o^ʊ', 'O'],
  ['ə^ʊ', 'Q'], ['s^s', 'S'], ['t^s', 'ʦ'], ['t^ʃ', 'ʧ'], ['ɔ^ɪ', 'Y'],
];

const notInstalled = (what) => new Refusal('missing', `${what} is not installed yet. The Estúdio preparation installs it: run the installer's voz step (instalar.sh voz, or instalar.ps1 -Step voz) with the plugin data folder, then narrate again.`);
const failed = () => new Refusal('unexpected', `${KOKORO_LABEL} could not make this narration. Run the installer's voz step again, and try once more.`);
const nothingToSay = () => new Refusal('unexpected', `${KOKORO_LABEL} found nothing to say in this text.`);
const tooManyPhonemes = () => new Refusal('invalid', `${KOKORO_LABEL} cannot say this text in one breath, even split as far as it goes. Narrate a shorter text, or split this line again.`);

const EXIT_NOTHING_TO_SAY = 3;
const EXIT_TOO_MANY_PHONEMES = 4;

class TooManyPhonemes extends Error {}

const runnerRefusalOfExit = (code) => {
  if (code === EXIT_NOTHING_TO_SAY) return nothingToSay();
  if (code === EXIT_TOO_MANY_PHONEMES) return new TooManyPhonemes();
  return failed();
};

function installation(environment, voice) {
  if (voice !== VOICE) throw new Refusal('invalid', `${KOKORO_LABEL} has one voice: ${VOICE}.`);
  const dataFolder = pluginDataFolder(environment);
  if (!dataFolder) throw notInstalled(KOKORO_LABEL);
  const programs = path.join(dataFolder, 'runtime', 'python', isWindows() ? 'Scripts' : 'bin');
  const program = (name) => path.join(programs, isWindows() ? `${name}.exe` : name);
  const voiceFolder = path.join(dataFolder, 'modelos', 'voz', 'kokoro');
  const files = {
    python: program('python'), phonemizer: program('phonemize'), model: path.join(voiceFolder, MODEL_FILE), vector: path.join(voiceFolder, `${VOICE}.npy`),
  };
  if (!fs.existsSync(files.python) || !fs.existsSync(files.phonemizer)) throw notInstalled(`${KOKORO_LABEL} engine`);
  if (!fs.existsSync(files.model) || !fs.existsSync(files.vector)) throw notInstalled(`${KOKORO_LABEL} ${VOICE}`);
  return files;
}

function run(program, args, input, {
  environment, extraEnvironment = {}, timeoutMs, refusalOfExit = failed,
}) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, {
      env: { ...withoutKeys(environment), PYTHONUTF8: '1', ...extraEnvironment },
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const parts = [];
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Refusal('unexpected', `${KOKORO_LABEL} took too long and was stopped. Try again, with a shorter text.`));
    }, timeoutMs);
    child.stdout.on('data', (part) => parts.push(part));
    child.stdin.on('error', () => {});
    child.once('error', () => {
      clearTimeout(timer);
      reject(failed());
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(Buffer.concat(parts));
      else reject(refusalOfExit(code));
    });
    child.stdin.end(input);
  });
}

async function espeakFilesOf(files, options) {
  const answer = await run(files.python, [SYNTHESIZER, 'caminhos-do-espeak'], '', options);
  let paths;
  try {
    paths = JSON.parse(answer.toString('utf8'));
  } catch {
    throw failed();
  }
  if (typeof paths?.library !== 'string' || typeof paths?.data !== 'string') throw failed();
  return paths;
}

const spokenLine = (text) => text.replace(/\s+/g, ' ').trim().replaceAll('(', '«').replaceAll(')', '»');

function misakiPhonemes(phonemes) {
  const mapped = PHONEME_PAIRS.reduce((result, [from, to]) => result.replaceAll(from, to), phonemes);
  return mapped.replaceAll('^', '').replaceAll('-', '').replaceAll('«', '(').replaceAll('»', ')').replace(/\r/g, '').trim();
}

async function phonemesOf(files, text, espeak, options) {
  const answer = await run(files.phonemizer, PHONEMIZER_ARGUMENTS, spokenLine(text), {
    ...options,
    extraEnvironment: { PHONEMIZER_ESPEAK_LIBRARY: espeak.library, PHONEMIZER_ESPEAK_DATA_PATH: espeak.data },
  });
  const phonemes = misakiPhonemes(answer.toString('utf8'));
  if (phonemes === '') throw nothingToSay();
  return phonemes;
}

async function speak(files, phonemes, options) {
  const audio = await run(
    files.python,
    [SYNTHESIZER, 'falar', '--modelo', files.model, '--vetor', files.vector, '--threads', String(processorsOf(options.environment))],
    phonemes,
    { ...options, refusalOfExit: runnerRefusalOfExit },
  );
  return decodeAudio(audio, SAMPLE_RATE).samples;
}

async function clipsOf(files, text, espeak, options) {
  try {
    return [await speak(files, await phonemesOf(files, text, espeak, options), options)];
  } catch (error) {
    if (!(error instanceof TooManyPhonemes)) throw error;
  }
  const halves = chunkText(text, { unit: 'characters', max: Math.ceil([...text].length / 2) });
  if (halves.length < 2) throw tooManyPhonemes();
  const clips = [];
  for (const half of halves) {
    if (clips.length > 0) clips.push(silence(KOKORO_PAUSE_SECONDS, SAMPLE_RATE));
    clips.push(...await clipsOf(files, half, espeak, options));
  }
  return clips;
}

export async function synthesizeKokoro({ text, voice, environment, timeoutMs }) {
  const files = installation(environment, voice);
  const options = { environment, timeoutMs };
  const clips = await clipsOf(files, text, await espeakFilesOf(files, options), options);
  return { samples: joinWithoutClicks(clips, SAMPLE_RATE), sampleRate: SAMPLE_RATE };
}

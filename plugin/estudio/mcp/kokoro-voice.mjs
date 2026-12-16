import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inferenceThreadsOf } from '../scripts/lib/hardware.mjs';
import { chunkText } from './chunking.mjs';
import {
  STATUS_NOTHING_TO_SAY, STATUS_SPOKEN, STATUS_TOO_MANY_PHONEMES, startModelRunner,
} from './kokoro-runner.mjs';
import { couldNotNarrate, notInstalled, runKeylessProgram } from './keyless-program.mjs';
import { pluginDataFolder, privatePythonProgram } from './programs.mjs';
import { Refusal } from './refusal.mjs';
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

const failed = () => couldNotNarrate(KOKORO_LABEL);
const nothingToSay = () => new Refusal('unexpected', `${KOKORO_LABEL} found nothing to say in this text.`);
const tooManyPhonemes = () => new Refusal('invalid', `${KOKORO_LABEL} cannot say this text in one breath, even split as far as it goes. Narrate a shorter text, or split this line again.`);

class TooManyPhonemes extends Error {}

function installation(environment, voice) {
  if (voice !== VOICE) throw new Refusal('invalid', `${KOKORO_LABEL} has one voice: ${VOICE}.`);
  const dataFolder = pluginDataFolder(environment);
  if (!dataFolder) throw notInstalled(KOKORO_LABEL);
  const program = (name) => privatePythonProgram(dataFolder, name);
  const voiceFolder = path.join(dataFolder, 'modelos', 'voz', 'kokoro');
  const files = {
    python: program('python'), phonemizer: program('phonemize'), model: path.join(voiceFolder, MODEL_FILE), vector: path.join(voiceFolder, `${VOICE}.npy`),
  };
  if (!fs.existsSync(files.python) || !fs.existsSync(files.phonemizer)) throw notInstalled(`${KOKORO_LABEL} engine`);
  if (!fs.existsSync(files.model) || !fs.existsSync(files.vector)) throw notInstalled(`${KOKORO_LABEL} ${VOICE}`);
  return files;
}

const run = (program, args, input, { extraEnvironment = {}, ...options }) => runKeylessProgram(program, args, input, {
  label: KOKORO_LABEL, ...options, extraEnvironment: { PYTHONUTF8: '1', ...extraEnvironment },
});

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
  return mapped.replaceAll('^', '').replaceAll('-', '').replaceAll('«', '(').replaceAll('»', ')').replace(/[\r\n]/g, '').trim();
}

async function phonemesOf(session, text) {
  const espeak = await session.espeak();
  const answer = await run(session.files.phonemizer, PHONEMIZER_ARGUMENTS, spokenLine(text), {
    ...session.options,
    extraEnvironment: { PHONEMIZER_ESPEAK_LIBRARY: espeak.library, PHONEMIZER_ESPEAK_DATA_PATH: espeak.data },
  });
  const phonemes = misakiPhonemes(answer.toString('utf8'));
  if (phonemes === '') throw nothingToSay();
  return phonemes;
}

async function speak(session, phonemes) {
  const { status, audio } = await session.runner.say(phonemes);
  if (status === STATUS_NOTHING_TO_SAY) throw nothingToSay();
  if (status === STATUS_TOO_MANY_PHONEMES) throw new TooManyPhonemes();
  if (status !== STATUS_SPOKEN) throw failed();
  return decodeAudio(audio, SAMPLE_RATE).samples;
}

async function clipsOf(session, text) {
  try {
    return [await speak(session, await phonemesOf(session, text))];
  } catch (error) {
    if (!(error instanceof TooManyPhonemes)) throw error;
  }
  const halves = chunkText(text, { unit: 'characters', max: Math.ceil([...text].length / 2) });
  if (halves.length < 2) throw tooManyPhonemes();
  const clips = [];
  for (const half of halves) {
    if (clips.length > 0) clips.push(silence(KOKORO_PAUSE_SECONDS, SAMPLE_RATE));
    clips.push(...await clipsOf(session, half));
  }
  return clips;
}

export function openKokoro({ voice, environment, timeoutMs }) {
  const files = installation(environment, voice);
  const options = { environment, timeoutMs };
  const runner = startModelRunner(
    files.python,
    [SYNTHESIZER, 'falar', '--modelo', files.model, '--vetor', files.vector, '--threads', String(inferenceThreadsOf(environment))],
    { label: KOKORO_LABEL, ...options, extraEnvironment: { PYTHONUTF8: '1' } },
  );
  let espeakPaths = null;
  const session = {
    files, options, runner, espeak: () => (espeakPaths ??= espeakFilesOf(files, options)),
  };
  return {
    async synthesize({ text }) {
      const clips = await clipsOf(session, text);
      return { samples: joinWithoutClicks(clips, SAMPLE_RATE), sampleRate: SAMPLE_RATE };
    },
    close: runner.close,
  };
}

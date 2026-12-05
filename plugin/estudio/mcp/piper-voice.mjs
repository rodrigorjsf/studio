import fs from 'node:fs';
import path from 'node:path';
import { couldNotNarrate, notInstalled, runKeylessProgram } from './keyless-program.mjs';
import { pluginDataFolder } from './programs.mjs';
import { Refusal } from './refusal.mjs';
import { decodeAudio, resampled } from './wav.mjs';

const VOICE_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const OUTPUT_VOLUME = '0.89';
const NARRATION_SAMPLE_RATE = 24000;

export const PIPER_LABEL = 'The Piper voice';

function installation(environment, voice) {
  if (typeof voice !== 'string' || !VOICE_NAME.test(voice)) {
    throw new Refusal('invalid', 'Name the Piper voice by its plain name, such as pt_BR-cadu-medium.');
  }
  const dataFolder = pluginDataFolder(environment);
  if (!dataFolder) throw notInstalled(PIPER_LABEL);
  const windows = process.platform === 'win32';
  const engine = path.join(dataFolder, 'runtime', 'python', windows ? 'Scripts' : 'bin', windows ? 'piper.exe' : 'piper');
  const model = path.join(dataFolder, 'modelos', 'voz', voice, `${voice}.onnx`);
  if (!fs.existsSync(engine)) throw notInstalled(`${PIPER_LABEL} engine`);
  if (!fs.existsSync(model) || !fs.existsSync(`${model}.json`)) throw notInstalled(`${PIPER_LABEL} ${voice}`);
  return { engine, model };
}

function recordedSampleRate(model) {
  let rate = null;
  try {
    rate = JSON.parse(fs.readFileSync(`${model}.json`, 'utf8')).audio.sample_rate;
  } catch {
    rate = null;
  }
  if (!Number.isInteger(rate) || rate <= 0) {
    throw new Refusal('unexpected', `The files of the Piper voice cannot be read. Run the installer's voz step again to repair them.`);
  }
  return rate;
}

async function runEngine({ engine, model }, text, environment, timeoutMs) {
  const audio = await runKeylessProgram(engine, ['-m', model, '--output-raw', '--volume', OUTPUT_VOLUME], `${text}\n`, {
    label: PIPER_LABEL, environment, timeoutMs,
  });
  if (audio.length === 0) throw couldNotNarrate(PIPER_LABEL);
  return audio;
}

export async function synthesizePiper({ text, voice, environment, timeoutMs }) {
  const files = installation(environment, voice);
  const sampleRate = recordedSampleRate(files.model);
  const audio = await runEngine(files, text, environment, timeoutMs);
  const spoken = decodeAudio(audio, sampleRate);
  return resampled(spoken.samples, spoken.sampleRate, NARRATION_SAMPLE_RATE);
}

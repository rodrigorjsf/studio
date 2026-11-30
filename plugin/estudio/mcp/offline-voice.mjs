import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Refusal } from './refusal.mjs';
import { SERVICES } from './services.mjs';
import { decodeAudio, resampled } from './wav.mjs';

const VOICE_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const OUTPUT_VOLUME = '0.89';
const NARRATION_SAMPLE_RATE = 24000;
const KEY_VARIABLES = new Set(Object.values(SERVICES).map(({ keyVariable }) => keyVariable));

export const OFFLINE_LABEL = 'The offline voice';

const notInstalled = (what) => new Refusal('missing', `${what} is not installed yet. The Estúdio preparation installs it: run the installer's voz step (instalar.sh voz, or instalar.ps1 -Step voz) with the plugin data folder, then narrate again.`);

function installation(environment, voice) {
  if (typeof voice !== 'string' || !VOICE_NAME.test(voice)) {
    throw new Refusal('invalid', 'Name the offline voice by its plain name, such as pt_BR-cadu-medium.');
  }
  const dataFolder = (environment.CLAUDE_PLUGIN_DATA ?? '').trim();
  if (!dataFolder) throw notInstalled('The offline voice');
  const windows = process.platform === 'win32';
  const engine = path.join(dataFolder, 'runtime', 'python', windows ? 'Scripts' : 'bin', windows ? 'piper.exe' : 'piper');
  const model = path.join(dataFolder, 'modelos', 'voz', voice, `${voice}.onnx`);
  if (!fs.existsSync(engine)) throw notInstalled('The offline voice engine');
  if (!fs.existsSync(model) || !fs.existsSync(`${model}.json`)) throw notInstalled(`The offline voice ${voice}`);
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
    throw new Refusal('unexpected', 'The files of the offline voice cannot be read. Run the installer\'s voz step again to repair them.');
  }
  return rate;
}

const withoutKeys = (environment) => Object.fromEntries(Object.entries(environment).filter(([name]) => !KEY_VARIABLES.has(name)));

function runEngine({ engine, model }, text, environment, timeoutMs) {
  return new Promise((resolve, reject) => {
    const failed = () => new Refusal('unexpected', 'The offline voice could not make this narration. Run the installer\'s voz step again, and try once more.');
    const child = spawn(engine, ['-m', model, '--output-raw', '--volume', OUTPUT_VOLUME], {
      env: withoutKeys(environment),
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const parts = [];
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Refusal('unexpected', 'The offline voice took too long and was stopped. Try again, with a shorter text.'));
    }, timeoutMs);
    child.stdout.on('data', (part) => parts.push(part));
    child.stdin.on('error', () => {});
    child.once('error', () => {
      clearTimeout(timer);
      reject(failed());
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      const audio = Buffer.concat(parts);
      if (code === 0 && audio.length > 0) resolve(audio);
      else reject(failed());
    });
    child.stdin.end(`${text}\n`);
  });
}

export async function synthesizeOffline({ text, voice, environment, timeoutMs }) {
  const files = installation(environment, voice);
  const sampleRate = recordedSampleRate(files.model);
  const audio = await runEngine(files, text, environment, timeoutMs);
  const spoken = decodeAudio(audio, sampleRate);
  return resampled(spoken.samples, spoken.sampleRate, NARRATION_SAMPLE_RATE);
}

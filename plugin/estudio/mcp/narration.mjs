import fs from 'node:fs';
import path from 'node:path';
import { chunkText } from './chunking.mjs';
import { speechCost, todayOf } from './prices.mjs';
import { Refusal } from './refusal.mjs';
import { SERVICES, credentialsOf, requestTimeoutMs } from './services.mjs';
import { VOICES } from './voices.mjs';
import { encodeWav, joinWithoutClicks } from './wav.mjs';

const DEFAULT_FILE_NAME = 'narracao.wav';
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.wav$/;
const NARRATION_TIMEOUT_MS = 180000;
const TIMINGS_SUFFIX = '.palavras.json';
const MILLISECONDS = 1000;

const refuseInput = (message) => new Refusal('invalid', message);
const roundedSeconds = (seconds) => Math.round(seconds * MILLISECONDS) / MILLISECONDS;

function requestOf(args) {
  const { provider, voice, text, folder, style } = args;
  if (!Object.hasOwn(VOICES, provider ?? '')) throw refuseInput(`Unknown provider. Choose one of: ${Object.keys(VOICES).join(', ')}.`);
  if (typeof voice !== 'string' || voice.trim() === '') throw refuseInput('Name the voice to narrate with.');
  if (typeof text !== 'string' || text.trim() === '') throw refuseInput('There is no text to narrate.');
  if (typeof folder !== 'string' || !path.isAbsolute(folder) || !fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
    throw refuseInput('The Vídeo folder must be the absolute path of a folder that exists.');
  }
  const fileName = args.fileName ?? DEFAULT_FILE_NAME;
  if (typeof fileName !== 'string' || !FILE_NAME.test(fileName)) throw refuseInput('The file name must be a plain name ending in .wav, without folders.');
  return { provider, voice: voice.trim(), text, folder, fileName, style: typeof style === 'string' ? style.trim() : '' };
}

function writeAtomically(file, data) {
  const temporary = `${file}.${process.pid}.partial`;
  try {
    fs.writeFileSync(temporary, data);
    fs.renameSync(temporary, file);
  } catch {
    fs.rmSync(temporary, { force: true });
    throw new Refusal('unwritable', 'The studio could not write the audio into the Vídeo folder. Check that the folder is writable and has room.');
  }
}

export async function narrate(args, environment) {
  const request = requestOf(args);
  const { provider, voice, text, folder, fileName, style } = request;
  const { key, baseUrl, missing } = credentialsOf(provider, environment);
  if (missing) throw new Refusal('missing', missing);

  const chunks = chunkText(text, VOICES[provider].limit);
  const today = todayOf(environment);
  const clips = [];
  const words = [];
  let sampleRate = null;
  let frames = 0;
  let characters = 0;
  let timed = true;
  const costOfWhatWasSpoken = () => speechCost({ provider, voice, characters, audioSeconds: frames / sampleRate, today });

  for (const chunk of chunks) {
    let spoken;
    try {
      spoken = await VOICES[provider].synthesize({
        serviceId: provider, baseUrl, key, text: chunk, voice, style, timeoutMs: requestTimeoutMs(environment, NARRATION_TIMEOUT_MS),
      });
      if (sampleRate !== null && spoken.sampleRate !== sampleRate) {
        throw new Refusal('unexpected', `${SERVICES[provider].label} changed the sample rate between parts of the narration.`);
      }
    } catch (error) {
      if (error instanceof Refusal && clips.length > 0) {
        error.details = { ...error.details, completedChunks: clips.length, totalChunks: chunks.length, cost: costOfWhatWasSpoken() };
      }
      throw error;
    }
    sampleRate = spoken.sampleRate;
    if (spoken.words) {
      const offset = frames / sampleRate;
      words.push(...spoken.words.map(({ w, s, e }) => ({ w, s: roundedSeconds(offset + s), e: roundedSeconds(offset + e) })));
    } else {
      timed = false;
    }
    clips.push(spoken.samples);
    frames += spoken.samples.length;
    characters += [...chunk].length;
  }

  const audioFile = path.join(folder, fileName);
  const timingsFile = path.join(folder, `${fileName.slice(0, -'.wav'.length)}${TIMINGS_SUFFIX}`);
  fs.rmSync(timingsFile, { force: true });
  if (timed) writeAtomically(timingsFile, `${JSON.stringify(words)}\n`);
  writeAtomically(audioFile, encodeWav(joinWithoutClicks(clips, sampleRate), sampleRate));

  return {
    ok: true,
    provider,
    voice,
    path: audioFile,
    durationSeconds: roundedSeconds(frames / sampleRate),
    sampleRate,
    chunks: chunks.length,
    characters,
    timings: timed ? { path: timingsFile, words: words.length } : null,
    cost: costOfWhatWasSpoken(),
  };
}

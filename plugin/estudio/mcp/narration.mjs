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

const costOf = ({ provider, voice }, spoken, today) => speechCost({
  provider, voice, characters: spoken.characters, audioSeconds: spoken.frames / spoken.sampleRate, today,
});

function take(spoken, chunk, part) {
  const offset = spoken.frames / part.sampleRate;
  if (part.words) {
    spoken.words.push(...part.words.map(({ w, s, e }) => ({ w, s: roundedSeconds(offset + s), e: roundedSeconds(offset + e) })));
  } else {
    spoken.timed = false;
  }
  spoken.sampleRate = part.sampleRate;
  spoken.clips.push(part.samples);
  spoken.frames += part.samples.length;
  spoken.characters += [...chunk].length;
}

async function synthesizeChunks(chunks, request, access, today) {
  const spoken = { clips: [], words: [], timed: true, sampleRate: null, frames: 0, characters: 0 };
  for (const chunk of chunks) {
    try {
      const part = await VOICES[request.provider].synthesize({
        serviceId: request.provider, ...access, text: chunk, voice: request.voice, style: request.style,
      });
      if (spoken.sampleRate !== null && part.sampleRate !== spoken.sampleRate) {
        throw new Refusal('unexpected', `${SERVICES[request.provider].label} changed the sample rate between parts of the narration.`);
      }
      take(spoken, chunk, part);
    } catch (error) {
      if (error instanceof Refusal && spoken.clips.length > 0) {
        error.details = { ...error.details, completedChunks: spoken.clips.length, totalChunks: chunks.length, cost: costOf(request, spoken, today) };
      }
      throw error;
    }
  }
  return spoken;
}

function writeNarration({ folder, fileName }, spoken) {
  const audioFile = path.join(folder, fileName);
  const timingsFile = path.join(folder, `${fileName.slice(0, -'.wav'.length)}${TIMINGS_SUFFIX}`);
  fs.rmSync(timingsFile, { force: true });
  if (spoken.timed) writeAtomically(timingsFile, `${JSON.stringify(spoken.words)}\n`);
  writeAtomically(audioFile, encodeWav(joinWithoutClicks(spoken.clips, spoken.sampleRate), spoken.sampleRate));
  return { audioFile, timings: spoken.timed ? { path: timingsFile, words: spoken.words.length } : null };
}

export async function narrate(args, environment) {
  const request = requestOf(args);
  const { key, baseUrl, missing } = credentialsOf(request.provider, environment);
  if (missing) throw new Refusal('missing', missing);

  const chunks = chunkText(request.text, VOICES[request.provider].limit);
  const today = todayOf(environment);
  const timeoutMs = requestTimeoutMs(environment, NARRATION_TIMEOUT_MS);
  const spoken = await synthesizeChunks(chunks, request, { key, baseUrl, timeoutMs }, today);
  const { audioFile, timings } = writeNarration(request, spoken);

  return {
    ok: true,
    provider: request.provider,
    voice: request.voice,
    path: audioFile,
    durationSeconds: roundedSeconds(spoken.frames / spoken.sampleRate),
    sampleRate: spoken.sampleRate,
    chunks: chunks.length,
    characters: spoken.characters,
    timings,
    cost: costOf(request, spoken, today),
  };
}

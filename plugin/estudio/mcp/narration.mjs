import fs from 'node:fs';
import path from 'node:path';
import { RETIRED_SPEECH_PROVIDERS } from '../scripts/lib/kit.mjs';
import { NARRACAO, NARRACAO_REABERTURA, NARRACAO_REGISTRO } from '../scripts/lib/layout.mjs';
import { readJson } from '../scripts/lib/valores.mjs';
import { chunkText } from './chunking.mjs';
import { refuseInput, requireVideoFolder, writeAtomically } from './outputs.mjs';
import { speechCost, todayOf } from './prices.mjs';
import { Refusal } from './refusal.mjs';
import { credentialsOf, requestTimeoutMs } from './services.mjs';
import { VOICES, labelOf } from './voices.mjs';
import { encodeWav, joinWithoutClicks, silence } from './wav.mjs';

const DEFAULT_FILE_NAME = 'narracao.wav';
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.wav$/;
const NARRATION_TIMEOUT_MS = 180000;
const OBSOLETE_TIMINGS_SUFFIX = '.palavras.json';
const MILLISECONDS = 1000;

const roundedSeconds = (seconds) => Math.round(seconds * MILLISECONDS) / MILLISECONDS;
const obsoleteTimingsFile = (folder, fileName) => path.join(folder, `${fileName.slice(0, -'.wav'.length)}${OBSOLETE_TIMINGS_SUFFIX}`);

const lockRecords = (folder) => [path.join(folder, path.basename(NARRACAO_REGISTRO)), path.join(folder, ...NARRACAO_REGISTRO.split('/'))];
const holdsLockedNarration = (folder) => lockRecords(folder).some((record) => typeof readJson(record)?.aprovadoEm === 'string');

// A locked Narração she reopened takes new audio only for the stretches she named, written into
// its own narracao folder, and only while the lock that was reopened is still the one on record.
function reopenedFor(folder, fileName) {
  const reopening = readJson(path.join(folder, path.basename(NARRACAO_REABERTURA)));
  const lock = readJson(path.join(folder, path.basename(NARRACAO_REGISTRO)));
  return Array.isArray(reopening?.arquivos) && reopening.arquivos.includes(`${NARRACAO}/${fileName}`)
    && typeof lock?.aprovadoEm === 'string' && reopening.travaAnterior?.aprovadoEm === lock.aprovadoEm;
}

const retiredProviderRefusal = (provider) => new Refusal('retired', `The provider ${provider} was retired. The free voice is now kokoro, with the voice pm_alex: go through the voice step of the Grilling (/estudio:editar-projeto repeats it) to hear pm_alex and choose it, then narrate again.`);

function requestOf(args) {
  const { provider, voice, text, folder, style } = args;
  if (RETIRED_SPEECH_PROVIDERS.includes(provider)) throw retiredProviderRefusal(provider);
  if (!Object.hasOwn(VOICES, provider ?? '')) throw refuseInput(`Unknown provider. Choose one of: ${Object.keys(VOICES).join(', ')}.`);
  if (typeof voice !== 'string' || voice.trim() === '') throw refuseInput('Name the voice to narrate with.');
  if (typeof text !== 'string' || text.trim() === '') throw refuseInput('There is no text to narrate.');
  requireVideoFolder(folder);
  const fileName = args.fileName ?? DEFAULT_FILE_NAME;
  if (holdsLockedNarration(folder) && !reopenedFor(folder, fileName)) {
    throw new Refusal('locked', 'The Narração in this folder is locked: only the stretches she reopened with reabrir-trechos are narrated again, and nothing else in it changes.');
  }
  if (typeof fileName !== 'string' || !FILE_NAME.test(fileName)) throw refuseInput('The file name must be a plain name ending in .wav, without folders.');
  return { provider, voice: voice.trim(), text, folder, fileName, style: typeof style === 'string' ? style.trim() : '' };
}

function accessOf(provider, environment, timeoutMs) {
  if (VOICES[provider].keyless) return { environment, timeoutMs };
  const { key, baseUrl, missing } = credentialsOf(provider, environment);
  if (missing) throw new Refusal('missing', missing);
  return { key, baseUrl, timeoutMs };
}

const costOf = ({ provider, voice }, spoken, today) => speechCost({
  provider, voice, characters: spoken.characters, audioSeconds: spoken.frames / spoken.sampleRate, today,
});

function take(spoken, chunk, part, pauseSeconds) {
  if (spoken.clips.length > 0 && pauseSeconds > 0) {
    const pause = silence(pauseSeconds, part.sampleRate);
    spoken.clips.push(pause);
    spoken.frames += pause.length;
  }
  spoken.sampleRate = part.sampleRate;
  spoken.clips.push(part.samples);
  spoken.frames += part.samples.length;
  spoken.completed += 1;
  spoken.characters += [...chunk].length;
}

function speakerOf(request, access) {
  const voice = VOICES[request.provider];
  if (voice.open) return voice.open({ ...access, voice: request.voice });
  return {
    synthesize: ({ text }) => voice.synthesize({
      serviceId: request.provider, ...access, text, voice: request.voice, style: request.style,
    }),
    close: async () => {},
  };
}

async function synthesizeChunks(chunks, request, access, today) {
  const spoken = { clips: [], completed: 0, sampleRate: null, frames: 0, characters: 0 };
  const speaker = speakerOf(request, access);
  try {
    for (const chunk of chunks) {
      try {
        const part = await speaker.synthesize({ text: chunk });
        if (spoken.sampleRate !== null && part.sampleRate !== spoken.sampleRate) {
          throw new Refusal('unexpected', `${labelOf(request.provider)} changed the sample rate between parts of the narration.`);
        }
        take(spoken, chunk, part, VOICES[request.provider].pauseSeconds ?? 0);
      } catch (error) {
        if (error instanceof Refusal && spoken.completed > 0) {
          error.details = { ...error.details, completedChunks: spoken.completed, totalChunks: chunks.length, cost: costOf(request, spoken, today) };
        }
        throw error;
      }
    }
  } finally {
    await speaker.close();
  }
  return spoken;
}

function writeNarration({ folder, fileName }, spoken) {
  const audioFile = path.join(folder, fileName);
  fs.rmSync(obsoleteTimingsFile(folder, fileName), { force: true });
  writeAtomically(audioFile, encodeWav(joinWithoutClicks(spoken.clips, spoken.sampleRate), spoken.sampleRate), 'the audio');
  return audioFile;
}

export async function narrate(args, environment) {
  const request = requestOf(args);
  const timeoutMs = requestTimeoutMs(environment, NARRATION_TIMEOUT_MS);
  const access = accessOf(request.provider, environment, timeoutMs);

  const prepared = VOICES[request.provider].prepareText?.(request.text);
  const chunks = chunkText(prepared?.text ?? request.text, VOICES[request.provider].limit);
  const today = todayOf(environment);
  const spoken = await synthesizeChunks(chunks, request, access, today);
  const audioFile = writeNarration(request, spoken);

  return {
    ok: true,
    provider: request.provider,
    voice: request.voice,
    path: audioFile,
    durationSeconds: roundedSeconds(spoken.frames / spoken.sampleRate),
    sampleRate: spoken.sampleRate,
    chunks: chunks.length,
    characters: spoken.characters,
    cost: costOf(request, spoken, today),
    ...(prepared ? { numbersLeftAsDigits: prepared.numbersLeftAsDigits } : {}),
  };
}

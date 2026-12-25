import fs from 'node:fs';
import path from 'node:path';
import { curtoJudgement, shortReferenceOf } from '../scripts/lib/espectador.mjs';
import { RETIRED_SPEECH_PROVIDERS } from '../scripts/lib/kit.mjs';
import {
  GANCHO_AUDIO, NARRACAO, NARRACAO_PENDENTES, NARRACAO_PRONUNCIA, NARRACAO_REABERTURA, NARRACAO_REGISTRO, ROTEIRO_CURTO_AUDIO, VIDEO_DOC,
} from '../scripts/lib/layout.mjs';
import {
  WAV_FILE_NAME, fileNameOf, pendingPlanText, plannedStretchesOf,
} from '../scripts/lib/narracao-pendentes.mjs';
import { NO_NAMES, checkPronunciation, voicedText } from '../scripts/lib/pronuncia.mjs';
import { readJson } from '../scripts/lib/valores.mjs';
import { scriptJudgement } from '../scripts/lib/veredito.mjs';
import { readVideoRecord } from '../scripts/lib/video.mjs';
import { chunkText } from './chunking.mjs';
import { refuseInput, requireVideoFolder, writeAtomically } from './outputs.mjs';
import { PRICE_DATE, dollars, speechCost, todayOf } from './prices.mjs';
import { Refusal } from './refusal.mjs';
import { credentialsOf, requestTimeoutMs } from './services.mjs';
import { VOICES, labelOf } from './voices.mjs';
import { encodeWav, joinWithoutClicks, silence } from './wav.mjs';

const DEFAULT_FILE_NAME = 'narracao.wav';
const NARRATION_TIMEOUT_MS = 180000;
const OBSOLETE_TIMINGS_SUFFIX = '.palavras.json';
const MILLISECONDS = 1000;

const roundedSeconds = (seconds) => Math.round(seconds * MILLISECONDS) / MILLISECONDS;
const obsoleteTimingsFile = (folder, fileName) => path.join(folder, `${fileName.slice(0, -'.wav'.length)}${OBSOLETE_TIMINGS_SUFFIX}`);

const candidatesOf = (folder, layoutPath) => [path.join(folder, path.basename(layoutPath)), path.join(folder, ...layoutPath.split('/'))];
const lockRecords = (folder) => candidatesOf(folder, NARRACAO_REGISTRO);
const holdsLockedNarration = (folder) => lockRecords(folder).some((record) => typeof readJson(record)?.aprovadoEm === 'string');

const staleListRefusal = () => new Refusal('locked', 'The list of pending stretches names a stretch that is not reopened: run narracao again, then call narrate with pendentes.');
const lockedRefusal = () => new Refusal('locked', 'The Narração in this folder is locked: only the stretches she reopened with reabrir-trechos are narrated again, and nothing else in it changes.');

function reopeningOf(folder) {
  const reopening = readJson(path.join(folder, path.basename(NARRACAO_REABERTURA)));
  const lock = readJson(path.join(folder, path.basename(NARRACAO_REGISTRO)));
  return Array.isArray(reopening?.arquivos) && typeof lock?.aprovadoEm === 'string' && reopening.travaAnterior?.aprovadoEm === lock.aprovadoEm ? reopening : null;
}

const reopenedFor = (folder, fileName) => reopeningOf(folder)?.arquivos.includes(`${NARRACAO}/${fileName}`) ?? false;

const SHORT_HOLDS = {
  'no-verdict': ({ critico }) => `The ${critico} has not judged this Short yet: ask it, record its verdict with registrar-veredito, then narrate.`,
  'verdict-outdated': ({ critico, mudou }) => `The ${mudou.join(' and ')} of this Short changed after the verdict of the ${critico}: have it judged again, then narrate.`,
  'verdict-rejected': ({ critico }) => `The ${critico} rejected this Short: fix it and have it judged again, then narrate.`,
  'verdict-doubts': ({ critico }) => `The ${critico} has doubts about this Short: answer them and have it judged again, then narrate.`,
  'invalid-turns': ({ message }) => message,
};

const audioIn = (video, audio) => path.join(video, ...audio.split('/'));

function unjudgedShort(folder, fileName) {
  const video = path.dirname(folder);
  const { reference, ownScript } = shortReferenceOf(video);
  if (!reference || audioIn(video, ownScript ? ROTEIRO_CURTO_AUDIO : GANCHO_AUDIO) !== path.join(folder, fileName)) return null;
  const { record } = readVideoRecord({ dir: video });
  const held = (ownScript ? scriptJudgement(video).refusal : null) ?? curtoJudgement(video, record ?? {}).refusal;
  if (!held) return null;
  const { reason, ...details } = held;
  return new Refusal(reason, SHORT_HOLDS[reason](details), details);
}

function videoOf(folder) {
  if (fs.existsSync(path.join(folder, VIDEO_DOC))) return folder;
  const parent = path.dirname(folder);
  return parent === folder ? null : videoOf(parent);
}

const listedNames = (names) => names.map(({ nome }) => nome).join(', ');

// The names of what is about to be narrated, as the Vídeo's list says they sound. A text outside a
// Vídeo (a voice audition) has no list.
function namesOf(folder, stretches) {
  const video = videoOf(folder);
  if (!video) return NO_NAMES;
  const { list, pronta, problemas, faltam } = checkPronunciation(video, stretches);
  if (pronta) return list;
  const arquivo = path.join(video, ...NARRACAO_PRONUNCIA.split('/'));
  if (problemas.length > 0) throw new Refusal('names-invalid', `The list of names in ${NARRACAO_PRONUNCIA} is not valid: ${problemas.join('; ')}. Fix it, then narrate.`, { arquivo, problemas });
  throw new Refusal('names-missing', `Nothing was narrated: ${NARRACAO_PRONUNCIA} does not say how these names sound: ${listedNames(faltam)}. Add each one to the list, then narrate. When two of the words are not one name, list each word alone, never the two joined.`, { arquivo, faltam });
}

const retiredProviderRefusal = (provider) => new Refusal('retired', `The provider ${provider} was retired. The free voice is now kokoro, with the voice pm_alex: go through the voice step of the Grilling (/estudio:editar-projeto repeats it) to hear pm_alex and choose it, then narrate again.`);

function speechRequestOf(args) {
  const { provider, voice, style } = args;
  if (RETIRED_SPEECH_PROVIDERS.includes(provider)) throw retiredProviderRefusal(provider);
  if (!Object.hasOwn(VOICES, provider ?? '')) throw refuseInput(`Unknown provider. Choose one of: ${Object.keys(VOICES).join(', ')}.`);
  if (typeof voice !== 'string' || voice.trim() === '') throw refuseInput('Name the voice to narrate with.');
  return { provider, voice: voice.trim(), style: typeof style === 'string' ? style.trim() : '' };
}

function requestOf(args) {
  const request = speechRequestOf(args);
  const { text, folder } = args;
  if (text === undefined) throw refuseInput('Give the text to narrate, or pass pendentes: true to narrate the stretches narracao listed.');
  if (typeof text !== 'string' || text.trim() === '') throw refuseInput('There is no text to narrate.');
  requireVideoFolder(folder);
  const fileName = args.fileName ?? DEFAULT_FILE_NAME;
  if (holdsLockedNarration(folder) && !reopenedFor(folder, fileName)) throw lockedRefusal();
  if (typeof fileName !== 'string' || !WAV_FILE_NAME.test(fileName)) throw refuseInput('The file name must be a plain name ending in .wav, without folders.');
  const unjudged = unjudgedShort(folder, fileName);
  if (unjudged) throw unjudged;
  return {
    ...request, text, folder, fileName, names: namesOf(folder, [{ id: fileName, texto: text }]),
  };
}

function pendingPlanOf(folder) {
  const file = candidatesOf(folder, NARRACAO_PENDENTES).find((candidate) => fs.existsSync(candidate));
  const stretches = file ? plannedStretchesOf(readJson(file)) : null;
  if (!stretches) throw new Refusal('no-plan', 'There is no readable list of the stretches to narrate in this folder: run narracao for the Vídeo, which writes it into the Vídeo\'s narracao folder, then call narrate with pendentes again.');
  return { file, folder: path.dirname(file), stretches };
}

function batchRequestOf(args) {
  const request = speechRequestOf(args);
  const { folder } = args;
  if (args.text !== undefined || args.fileName !== undefined) {
    throw refuseInput('A call with pendentes narrates the stretches of the list narracao wrote and takes no text and no fileName. To narrate one stretch again, call narrate without pendentes.');
  }
  requireVideoFolder(folder);
  const locked = holdsLockedNarration(folder);
  if (locked && !reopeningOf(folder)) throw lockedRefusal();
  const plan = pendingPlanOf(folder);
  if (locked && plan.stretches.some((stretch) => !reopenedFor(folder, fileNameOf(stretch)))) throw staleListRefusal();
  return {
    ...request, folder, plan, names: namesOf(folder, plan.stretches),
  };
}

function accessOf(provider, environment, timeoutMs) {
  if (VOICES[provider].keyless) return { environment, timeoutMs };
  const { key, baseUrl, missing } = credentialsOf(provider, environment);
  if (missing) throw new Refusal('missing', missing);
  return {
    key, baseUrl, timeoutMs, environment,
  };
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
    synthesize: ({ text, style }) => voice.synthesize({
      serviceId: request.provider, ...access, text, voice: request.voice, style,
    }),
    close: async () => {},
  };
}

async function synthesizeChunks(chunks, styleOf, request, speaker, today) {
  const spoken = { clips: [], completed: 0, sampleRate: null, frames: 0, characters: 0 };
  for (const chunk of chunks) {
    try {
      const part = await speaker.synthesize({ text: chunk, style: styleOf(chunk) });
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
  return spoken;
}

function writeNarration({ folder, fileName }, spoken) {
  const audioFile = path.join(folder, fileName);
  fs.rmSync(obsoleteTimingsFile(folder, fileName), { force: true });
  writeAtomically(audioFile, encodeWav(joinWithoutClicks(spoken.clips, spoken.sampleRate), spoken.sampleRate), 'the audio');
  return audioFile;
}

async function narrateText(request, speaker, { text, folder, fileName }, today) {
  const { prepareText, limit, takesStyle = false } = VOICES[request.provider];
  const voiced = voicedText(text, request.names, { style: request.style, takesStyle });
  const prepared = prepareText?.(voiced.text);
  const chunks = chunkText(prepared?.text ?? voiced.text, limit);
  const spoken = await synthesizeChunks(chunks, voiced.styleOf, request, speaker, today);
  const audioFile = writeNarration({ folder, fileName }, spoken);
  return {
    path: audioFile,
    durationSeconds: roundedSeconds(spoken.frames / spoken.sampleRate),
    sampleRate: spoken.sampleRate,
    chunks: chunks.length,
    characters: spoken.characters,
    cost: costOf(request, spoken, today),
    ...(prepared ? { numbersLeftAsDigits: prepared.numbersLeftAsDigits } : {}),
    ...(voiced.nomes.length > 0 ? { nomes: voiced.nomes } : {}),
  };
}

async function narrateOne(args, environment) {
  const request = requestOf(args);
  const access = accessOf(request.provider, environment, requestTimeoutMs(environment, NARRATION_TIMEOUT_MS));
  const speaker = speakerOf(request, access);
  try {
    const narrated = await narrateText(request, speaker, request, todayOf(environment));
    return { ok: true, provider: request.provider, voice: request.voice, ...narrated };
  } finally {
    await speaker.close();
  }
}

const stretchesLeft = (stretches) => stretches.map(({ id, arquivo }) => ({ id, arquivo }));

const stoppedNote = (narrated, left) => {
  const done = narrated.length === 0 ? 'none' : narrated.map(({ id, cost }) => `${id} (${cost.usd} USD)`).join(', ');
  return `The batch stopped after ${narrated.length} of ${narrated.length + left.length} stretches. Narrated: ${done}. Still to narrate: ${left.map(({ id }) => id).join(', ')}. Call narrate with pendentes again to go on from stretch ${left[0].id}.`;
};

const batchCost = (narrated) => ({
  usd: dollars(narrated.reduce((sum, { cost }) => sum + cost.usd, 0)),
  basis: 'The sum of the costs of the stretches narrated in this call.',
  currency: 'USD',
  priceDate: PRICE_DATE,
});

async function narrateBatch(args, environment) {
  const request = batchRequestOf(args);
  const access = accessOf(request.provider, environment, requestTimeoutMs(environment, NARRATION_TIMEOUT_MS));
  const today = todayOf(environment);
  const { plan } = request;
  const narrated = [];
  if (plan.stretches.length > 0) {
    const speaker = speakerOf(request, access);
    try {
      for (const [index, stretch] of plan.stretches.entries()) {
        try {
          const result = await narrateText(request, speaker, { text: stretch.texto, folder: plan.folder, fileName: fileNameOf(stretch) }, today);
          narrated.push({ id: stretch.id, arquivo: stretch.arquivo, ...result });
        } catch (error) {
          if (error instanceof Refusal) {
            const left = stretchesLeft(plan.stretches.slice(index));
            error.message = `${error.message} ${stoppedNote(narrated, left)}`;
            error.details = { ...error.details, narrados: narrated, restantes: left };
          }
          throw error;
        }
        writeAtomically(plan.file, pendingPlanText(plan.stretches.slice(index + 1)), 'the list of pending stretches');
      }
    } finally {
      await speaker.close();
    }
  }
  return {
    ok: true, provider: request.provider, voice: request.voice, narrados: narrated, cost: batchCost(narrated),
  };
}

export const narrate = (args, environment) => (args.pendentes === true ? narrateBatch(args, environment) : narrateOne(args, environment));

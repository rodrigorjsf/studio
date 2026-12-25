import { post as callProvider } from './provider-call.mjs';
import { INTERACTIONS_PATH, lastOutputBlock } from './gemini-interactions.mjs';
import { withLimitWaits } from './limits.mjs';
import { KOKORO_CHUNK_LIMIT, KOKORO_LABEL, KOKORO_PAUSE_SECONDS, openKokoro } from './kokoro-voice.mjs';
import { PIPER_LABEL, synthesizePiper } from './piper-voice.mjs';
import { writeNumbersInWords } from '../scripts/lib/numeros-por-extenso.mjs';
import { Refusal } from './refusal.mjs';
import { SERVICES } from './services.mjs';
import { decodeAudio } from './wav.mjs';
import { MAC_KEEPS_PIPER } from '../scripts/lib/kit.mjs';

const SAMPLE_RATE = 24000;
const LOCALE = /^[a-z]{2,3}-[A-Z]{2}/;
const GEMINI_SPEECH_MODEL = 'gemini-3.8-flash-tts';
const ELEVENLABS_SPEECH_MODEL = 'eleven_multilingual_v2';

const xmlEscaped = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const localeOf = (voice) => LOCALE.exec(voice)?.[0] ?? 'pt-BR';
const base64Bytes = (value) => (typeof value === 'string' && value !== '' ? Buffer.from(value, 'base64') : null);

function noAudio(label) {
  return new Refusal('unexpected', `${label} answered without audio, so the narration could not be made. Try again in a few minutes.`);
}

const post = (request) => callProvider({ ...request, purpose: 'the narration', alsoCheck: 'that the voice name exists' });

function jsonOf(payload, label) {
  try {
    return JSON.parse(payload.toString('utf8'));
  } catch {
    throw noAudio(label);
  }
}

export const VOICES = {
  'google-tts': {
    limit: { unit: 'bytes', max: 5000 },
    async synthesize({ serviceId, baseUrl, key, text, voice, timeoutMs }) {
      const payload = await post({
        serviceId,
        url: `${baseUrl}/v1/text:synthesize`,
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({
          input: { text },
          voice: { languageCode: localeOf(voice), name: voice },
          audioConfig: { audioEncoding: 'LINEAR16', sampleRateHertz: SAMPLE_RATE },
        }),
        timeoutMs,
      });
      const audio = base64Bytes(jsonOf(payload, SERVICES[serviceId].label).audioContent);
      if (!audio) throw noAudio(SERVICES[serviceId].label);
      return decodeAudio(audio);
    },
  },
  'azure-speech': {
    limit: { unit: 'characters', max: 6000 },
    async synthesize({ serviceId, baseUrl, key, text, voice, timeoutMs }) {
      const payload = await post({
        serviceId,
        url: `${baseUrl}/cognitiveservices/v1`,
        headers: {
          'ocp-apim-subscription-key': key,
          'content-type': 'application/ssml+xml',
          'x-microsoft-outputformat': 'riff-24khz-16bit-mono-pcm',
          'user-agent': 'estudio',
        },
        body: `<speak version="1.0" xml:lang="${localeOf(voice)}"><voice name="${xmlEscaped(voice)}">${xmlEscaped(text)}</voice></speak>`,
        timeoutMs,
      });
      return decodeAudio(payload);
    },
  },
  elevenlabs: {
    limit: { unit: 'characters', max: 10000 },
    async synthesize({ serviceId, baseUrl, key, text, voice, timeoutMs }) {
      const payload = await post({
        serviceId,
        url: `${baseUrl}/v1/text-to-speech/${encodeURIComponent(voice)}/with-timestamps?output_format=pcm_${SAMPLE_RATE}`,
        headers: { 'xi-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({ text, model_id: ELEVENLABS_SPEECH_MODEL }),
        timeoutMs,
      });
      const answer = jsonOf(payload, SERVICES[serviceId].label);
      const audio = base64Bytes(answer.audio_base64);
      if (!audio) throw noAudio(SERVICES[serviceId].label);
      return decodeAudio(audio, SAMPLE_RATE);
    },
  },
  gemini: {
    limit: { unit: 'bytes', max: 4000 },
    takesStyle: true,
    // A minute limit waits and the same request goes again; a day limit or no balance stops the
    // narration (limits.mjs). The voice and the model never change because of a limit.
    async synthesize({
      serviceId, baseUrl, key, text, voice, style, timeoutMs, environment,
    }) {
      const payload = await withLimitWaits(() => post({
        serviceId,
        url: `${baseUrl}${INTERACTIONS_PATH}`,
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({
          model: GEMINI_SPEECH_MODEL,
          input: [{
            type: 'user_input',
            content: [{ type: 'text', text, ...(style ? { annotations: [{ type: 'speech_metadata', style }] } : {}) }],
          }],
          response_format: { type: 'audio', mime_type: 'audio/l16', sample_rate: SAMPLE_RATE },
          generation_config: { speech_config: [{ voice }] },
        }),
        timeoutMs,
      }), environment);
      const answer = jsonOf(payload, SERVICES[serviceId].label);
      const audio = base64Bytes(lastOutputBlock(answer, 'audio')?.data);
      if (!audio) throw noAudio(SERVICES[serviceId].label);
      return decodeAudio(audio, SAMPLE_RATE);
    },
  },
  kokoro: {
    keyless: true,
    label: KOKORO_LABEL,
    limit: KOKORO_CHUNK_LIMIT,
    pauseSeconds: KOKORO_PAUSE_SECONDS,
    prepareText: writeNumbersInWords,
    open: openKokoro,
  },
  ...(MAC_KEEPS_PIPER ? {
    piper: {
      keyless: true,
      label: PIPER_LABEL,
      limit: { unit: 'characters', max: 2500 },
      synthesize: synthesizePiper,
    },
  } : {}),
};

export const labelOf = (provider) => VOICES[provider].label ?? SERVICES[provider].label;

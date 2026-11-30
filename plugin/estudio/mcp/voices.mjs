import { SERVICES } from './services.mjs';
import { Refusal } from './refusal.mjs';
import { decodeAudio } from './wav.mjs';

const SAMPLE_RATE = 24000;
const LOCALE = /^[a-z]{2,3}-[A-Z]{2}/;
const REJECTED_STATUSES = new Set([400, 401, 403, 404, 422]);
const GEMINI_SPEECH_MODEL = 'gemini-3.8-flash-tts';
const ELEVENLABS_SPEECH_MODEL = 'eleven_multilingual_v2';

const xmlEscaped = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const localeOf = (voice) => LOCALE.exec(voice)?.[0] ?? 'pt-BR';
const hostOf = (url) => {
  try {
    return new URL(url).host;
  } catch {
    return 'the provider';
  }
};
const base64Bytes = (value) => (typeof value === 'string' && value !== '' ? Buffer.from(value, 'base64') : null);

function noAudio(label) {
  return new Refusal('unexpected', `${label} answered without audio, so the narration could not be made. Try again in a few minutes.`);
}

async function post({ serviceId, url, headers, body, timeoutMs }) {
  const { label } = SERVICES[serviceId];
  let response;
  let payload;
  try {
    response = await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(timeoutMs) });
    payload = Buffer.from(await response.arrayBuffer());
  } catch {
    throw new Refusal('unreachable', `The studio could not reach ${hostOf(url)}. On a cloud workspace the address may be blocked: the plugin's host list names every address the studio needs.`);
  }
  const { status } = response;
  if (response.ok) return payload;
  if (REJECTED_STATUSES.has(status)) {
    throw new Refusal('rejected', `${label} did not accept the request (HTTP ${status}). Check that the key is the one for ${label} and was copied whole, and that the voice name exists.`);
  }
  if (status === 429) {
    throw new Refusal('limited', `${label} is limiting requests or the quota is used up (HTTP ${status}). Wait a few minutes, or check the plan's quota.`);
  }
  throw new Refusal('unexpected', `${label} answered with HTTP ${status}, so the narration could not be made. Try again in a few minutes.`);
}

function jsonOf(payload, label) {
  try {
    return JSON.parse(payload.toString('utf8'));
  } catch {
    throw noAudio(label);
  }
}

function wordsOf(alignment) {
  const { characters, character_start_times_seconds: starts, character_end_times_seconds: ends } = alignment ?? {};
  if (!Array.isArray(characters) || !Array.isArray(starts) || !Array.isArray(ends) || starts.length !== characters.length || ends.length !== characters.length) return null;
  const words = [];
  let current = null;
  characters.forEach((character, index) => {
    if (/^\s*$/.test(character)) {
      current = null;
      return;
    }
    if (!current) {
      current = { w: '', s: starts[index], e: ends[index] };
      words.push(current);
    }
    current.w += character;
    current.e = ends[index];
  });
  return words;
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
      return { ...decodeAudio(audio, SAMPLE_RATE), words: wordsOf(answer.alignment) };
    },
  },
  gemini: {
    limit: { unit: 'bytes', max: 4000 },
    async synthesize({ serviceId, baseUrl, key, text, voice, style, timeoutMs }) {
      const payload = await post({
        serviceId,
        url: `${baseUrl}/v1beta/interactions`,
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
      });
      const answer = jsonOf(payload, SERVICES[serviceId].label);
      const parts = (answer.steps ?? []).filter((step) => step?.type === 'model_output').flatMap((step) => step.content ?? []);
      const audio = base64Bytes(parts.filter((part) => part?.type === 'audio').at(-1)?.data);
      if (!audio) throw noAudio(SERVICES[serviceId].label);
      return decodeAudio(audio, SAMPLE_RATE);
    },
  },
};

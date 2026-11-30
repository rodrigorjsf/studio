import { startProvider } from './mcp-session.mjs';

export const SAMPLE_RATE = 24000;
export const CLIP_SECONDS = 1;
export const CLIP_FRAMES = SAMPLE_RATE * CLIP_SECONDS;
export const TONE_AMPLITUDE = 16000;
export const TONE_HERTZ = 450.5;

export function toneClip() {
  return Int16Array.from({ length: CLIP_FRAMES }, (_, frame) => Math.round(TONE_AMPLITUDE * Math.cos((2 * Math.PI * TONE_HERTZ * frame) / SAMPLE_RATE)));
}

const pcmBytes = (samples) => Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);

export function wavBytes(samples, sampleRate = SAMPLE_RATE) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + samples.byteLength, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(samples.byteLength, 40);
  return Buffer.concat([header, pcmBytes(samples)]);
}

export function readWavFile(buffer) {
  assertText(buffer, 0, 'RIFF');
  assertText(buffer, 8, 'WAVE');
  let offset = 12;
  let format = null;
  while (offset + 8 <= buffer.length) {
    const name = buffer.toString('latin1', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    if (name === 'fmt ') {
      format = { channels: buffer.readUInt16LE(offset + 10), sampleRate: buffer.readUInt32LE(offset + 12), bitsPerSample: buffer.readUInt16LE(offset + 22) };
    }
    if (name === 'data') {
      const data = buffer.subarray(offset + 8, offset + 8 + size);
      const samples = new Int16Array(data.length / 2);
      for (let index = 0; index < samples.length; index += 1) samples[index] = data.readInt16LE(index * 2);
      return { ...format, samples };
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error('no data chunk');
}

function assertText(buffer, offset, expected) {
  const found = buffer.toString('latin1', offset, offset + expected.length);
  if (found !== expected) throw new Error(`expected ${expected} at ${offset}, found ${found}`);
}

const unescapeXml = (text) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export const VOICE_PROVIDERS = [
  {
    id: 'google-tts',
    keyVariable: 'GOOGLE_TTS_API_KEY',
    baseUrlVariable: 'ESTUDIO_GOOGLE_TTS_BASE_URL',
    keyHeader: 'x-goog-api-key',
    environment: {},
    voice: 'pt-BR-Chirp3-HD-Aoede',
    limit: { unit: 'bytes', max: 5000 },
    sentencesPerChunk: 100,
    chunkCount: 3,
    understands(request) {
      return request.method === 'POST' && new URL(request.url, 'http://fake').pathname === '/v1/text:synthesize';
    },
    heard(request) {
      const body = JSON.parse(request.body);
      return { text: body.input.text, voice: body.voice.name, languageCode: body.voice.languageCode, format: body.audioConfig };
    },
    answer(response, clip) {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ audioContent: wavBytes(clip).toString('base64') }));
    },
  },
  {
    id: 'azure-speech',
    keyVariable: 'AZURE_SPEECH_KEY',
    baseUrlVariable: 'ESTUDIO_AZURE_SPEECH_BASE_URL',
    keyHeader: 'ocp-apim-subscription-key',
    environment: { AZURE_SPEECH_REGION: 'brazilsouth' },
    voice: 'pt-BR-FranciscaNeural',
    limit: { unit: 'characters', max: 6000 },
    sentencesPerChunk: 125,
    chunkCount: 3,
    understands(request) {
      return request.method === 'POST' && new URL(request.url, 'http://fake').pathname === '/cognitiveservices/v1'
        && request.headers['content-type'] === 'application/ssml+xml';
    },
    heard(request) {
      const [, voice, text] = /<voice name=['"]([^'"]+)['"]>([\s\S]*)<\/voice>/.exec(request.body);
      return { text: unescapeXml(text), voice, format: request.headers['x-microsoft-outputformat'] };
    },
    answer(response, clip) {
      response.writeHead(200, { 'content-type': 'audio/x-wav' });
      response.end(wavBytes(clip));
    },
  },
  {
    id: 'elevenlabs',
    keyVariable: 'ELEVENLABS_API_KEY',
    baseUrlVariable: 'ESTUDIO_ELEVENLABS_BASE_URL',
    keyHeader: 'xi-api-key',
    environment: {},
    voice: 'voice-id-123',
    limit: { unit: 'characters', max: 10000 },
    sentencesPerChunk: 208,
    chunkCount: 2,
    understands(request) {
      const url = new URL(request.url, 'http://fake');
      return request.method === 'POST' && url.pathname === '/v1/text-to-speech/voice-id-123/with-timestamps'
        && url.searchParams.get('output_format') === 'pcm_24000';
    },
    heard(request) {
      const body = JSON.parse(request.body);
      return { text: body.text, voice: 'voice-id-123', format: new URL(request.url, 'http://fake').searchParams.get('output_format'), model: body.model_id };
    },
    answer(response, clip, heard) {
      const characters = [...heard.text];
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({
        audio_base64: pcmBytes(clip).toString('base64'),
        alignment: {
          characters,
          character_start_times_seconds: characters.map((_, index) => index * 0.01),
          character_end_times_seconds: characters.map((_, index) => (index + 1) * 0.01),
        },
      }));
    },
  },
  {
    id: 'gemini',
    keyVariable: 'GEMINI_API_KEY',
    baseUrlVariable: 'ESTUDIO_GEMINI_BASE_URL',
    keyHeader: 'x-goog-api-key',
    environment: {},
    voice: 'Kore',
    limit: { unit: 'bytes', max: 4000 },
    sentencesPerChunk: 80,
    chunkCount: 4,
    understands(request) {
      return request.method === 'POST' && new URL(request.url, 'http://fake').pathname === '/v1beta/interactions';
    },
    heard(request) {
      const body = JSON.parse(request.body);
      const [{ text, annotations }] = body.input[0].content;
      return { text, voice: body.generation_config.speech_config[0].voice, format: body.response_format, model: body.model, style: annotations?.[0]?.style };
    },
    answer(response, clip) {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({
        steps: [{ type: 'model_output', content: [{ type: 'audio', mime_type: 'audio/l16', data: pcmBytes(clip).toString('base64') }] }],
      }));
    },
  },
];

export function providerVoicing(spec, goodKey, { clip = toneClip() } = {}) {
  const heardTexts = [];
  const heardRequests = [];
  return startProvider((request, response, recorded) => {
    if (!spec.understands(recorded) || request.headers[spec.keyHeader] !== goodKey) {
      response.writeHead(401, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: `rejected key ${request.headers[spec.keyHeader]}` }));
      return;
    }
    const heard = spec.heard(recorded);
    heardTexts.push(heard.text);
    heardRequests.push(heard);
    spec.answer(response, clip, heard);
  }).then((provider) => ({ ...provider, heardTexts, heardRequests }));
}

export function environmentOf(spec, key, providerUrl) {
  return { ...spec.environment, [spec.keyVariable]: key, [spec.baseUrlVariable]: providerUrl };
}

export const SENTENCE_BYTES = 49;

export const sentence = (number) => `Frase ${String(number).padStart(4, '0')} da narração, escrita para os testes.`;

export const scriptOf = (count) => Array.from({ length: count }, (_, index) => sentence(index + 1)).join(' ');

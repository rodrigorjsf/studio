import { narrate } from './narration.mjs';
import { Refusal } from './refusal.mjs';
import { SERVICES, testKey } from './services.mjs';
import { VOICES } from './voices.mjs';

export const structured = (value) => ({
  content: [{ type: 'text', text: JSON.stringify(value) }],
  structuredContent: value,
});

export const failure = (message) => ({
  content: [{ type: 'text', text: message }],
  isError: true,
});

const refusal = ({ reason, message, details }) => ({
  content: [{ type: 'text', text: message }],
  structuredContent: { ok: false, reason, message, ...details },
  isError: true,
});

export const tools = [
  {
    name: 'test_key',
    description: 'Tests the key of one service and says in plain terms whether it works. The answer never contains the key.',
    inputSchema: {
      type: 'object',
      properties: {
        service: { type: 'string', enum: Object.keys(SERVICES), description: 'The service whose key is tested.' },
      },
      required: ['service'],
      additionalProperties: false,
    },
    async run(args, environment) {
      if (!Object.hasOwn(SERVICES, args.service)) {
        return failure(`Unknown service. Choose one of: ${Object.keys(SERVICES).join(', ')}.`);
      }
      return structured(await testKey(args.service, environment));
    },
  },
  {
    name: 'narrate',
    description: 'Narrates a text with one provider and voice and writes one audio file into the Vídeo folder. A long text is split at sentence boundaries within the provider\'s limits and joined with no gap or click. Returns the file path, its duration, the path of the word timings when the provider returns them, and the cost. The answer never contains a key.',
    inputSchema: {
      type: 'object',
      properties: {
        provider: { type: 'string', enum: Object.keys(VOICES), description: 'The speech provider.' },
        voice: { type: 'string', description: 'The provider\'s voice: a Chirp 3 HD or Azure voice name, an ElevenLabs voice id, or a Gemini voice name.' },
        text: { type: 'string', description: 'The whole text to narrate.' },
        folder: { type: 'string', description: 'Absolute path of the Vídeo folder the audio is written into.' },
        fileName: { type: 'string', description: 'Name of the audio file, ending in .wav. Defaults to narracao.wav.' },
        style: { type: 'string', description: 'How the voice should sound, as a short natural-language direction. Only Gemini uses it.' },
      },
      required: ['provider', 'voice', 'text', 'folder'],
      additionalProperties: false,
    },
    async run(args, environment) {
      try {
        return structured(await narrate(args, environment));
      } catch (error) {
        if (error instanceof Refusal) return refusal(error);
        throw error;
      }
    },
  },
];

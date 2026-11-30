import { ASPECT_RATIOS, IMAGE_SIZES, SHOWS, generateImage } from './imagery.mjs';
import { narrate } from './narration.mjs';
import { PRICE_DATE, imageCost, reviewListPrices } from './prices.mjs';
import { Refusal } from './refusal.mjs';
import { SERVICES, testKey } from './services.mjs';
import { VOICES } from './voices.mjs';
import { REVIEW_MODEL, reviewVideo } from './video-review.mjs';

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

const imagePrices = IMAGE_SIZES.map((imageSize) => `${imageSize} ${imageCost({ imageSize }).usd} USD`).join(', ');
const reviewPrices = reviewListPrices();
const reviewPriceText = `list price of ${PRICE_DATE}: ${reviewPrices.now.perMinute} USD per minute of video plus ${reviewPrices.now.perReview} USD per review, and ${reviewPrices.later.perMinute} USD plus ${reviewPrices.later.perReview} USD from ${reviewPrices.laterFrom}`;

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
    description: 'Narrates a text with one provider and voice and writes one audio file into the Vídeo folder. A long text is split at sentence boundaries within the provider\'s limits and joined with no gap or click. The provider piper is the offline voice: it needs no key and no network, only the voice the voz step of the installer installs, and it costs nothing. Returns the file path, its duration, the path of the word timings when the provider returns them, and the cost. The answer never contains a key.',
    inputSchema: {
      type: 'object',
      properties: {
        provider: { type: 'string', enum: Object.keys(VOICES), description: 'The speech provider.' },
        voice: { type: 'string', description: 'The provider\'s voice: a Chirp 3 HD or Azure voice name, an ElevenLabs voice id, a Gemini voice name, or the name of the offline voice such as pt_BR-cadu-medium.' },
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
  {
    name: 'generate_image',
    description: 'Generates one image with the Gemini API and writes it into the gerados folder of the Vídeo folder. The studio adds a clause that forbids text in the image. It never generates a document, nor the face of a real person who exists in photographs: those are refused, and the real archive item is used instead. Returns the file path, its size and the cost. The answer never contains a key.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'What the image shows, in English.' },
        shows: { type: 'string', enum: SHOWS, description: 'What the image is of. A document or the face of a real person is never generated.' },
        folder: { type: 'string', description: 'Absolute path of the Vídeo folder.' },
        fileName: { type: 'string', description: 'Name of the image file, ending in .png or .jpg. It goes into the gerados folder and never replaces a file.' },
        style: { type: 'string', description: 'The Kit\'s visual style, added after the prompt so every image of the channel looks alike.' },
        references: { type: 'array', items: { type: 'string' }, maxItems: 14, description: 'Absolute paths of the Kit\'s reference images, used as style anchors. Never a photograph of a real person.' },
        aspectRatio: { type: 'string', enum: ASPECT_RATIOS, description: 'The frame. Defaults to 16:9.' },
        imageSize: { type: 'string', enum: IMAGE_SIZES, description: `The size, which sets the price (list price of ${PRICE_DATE}: ${imagePrices}). Defaults to 2K.` },
      },
      required: ['prompt', 'shows', 'folder', 'fileName'],
      additionalProperties: false,
    },
    async run(args, environment) {
      try {
        return structured(await generateImage(args, environment));
      } catch (error) {
        if (error instanceof Refusal) return refusal(error);
        throw error;
      }
    },
  },
  {
    name: 'review_video',
    description: `Has Gemini (${REVIEW_MODEL}), a model from another family than the one that built the Vídeo, watch a whole rendered MP4 with its audio and judge it: pacing, music over the voice, transitions, a picture that does not match the narration. Its verdict joins the render's Pacote de provas as the second-opinion check, so a rejection blocks the review and the Entrega like any failed check. The Vídeo's Kit must turn the second opinion on (the refusal not-enabled otherwise, calling nobody), and the render must already have its Pacote and it must be current. The review is priced from the file's length (${reviewPriceText}): call it first with estimateOnly to get the exact quote without calling Gemini, clear that amount with the studio, then call it for real. The uploaded copy is deleted when the review ends. Returns the verdict, its findings with their times, the Pacote's new verdict and the cost. The answer never contains a key. With no Gemini key the answer is the refusal "missing": a Claude Crítico judges instead.`,
    inputSchema: {
      type: 'object',
      properties: {
        folder: { type: 'string', description: 'Absolute path of the Vídeo folder.' },
        render: { type: 'string', description: 'Path of the rendered MP4 inside the Vídeo folder, as the Prova was given it, such as revisao/v01/render.mp4.' },
        brief: { type: 'string', description: 'What the Vídeo should be, in a few sentences: its subject, its shot list or its beats. Optional; it helps the reviewer tell a wrong picture from a right one.' },
        estimateOnly: { type: 'boolean', description: 'True to get the cost of the review without calling Gemini or uploading the video. Defaults to false.' },
      },
      required: ['folder', 'render'],
      additionalProperties: false,
    },
    async run(args, environment) {
      try {
        return structured(await reviewVideo(args, environment));
      } catch (error) {
        if (error instanceof Refusal) return refusal(error);
        throw error;
      }
    },
  },
];

import { nowOf } from '../scripts/lib/valores.mjs';
import { IMAGE_MODEL, IMAGE_MODEL_NAMES } from './image-models.mjs';

export const PRICE_DATE = '2026-11-30';

const MILLION = 1e6;
const GEMINI_AUDIO_TOKENS_PER_SECOND = 25;
const GEMINI_RATE_CHANGE_DATE = '2027-01-01';
const AZURE_HIGH_DEFINITION_VOICE = /DragonHD|MAI-Voice/i;
const GEMINI_IMAGE_USD = { '1K': 0.0336, '2K': 0.0504, '4K': 0.113 };
const REVIEW_TOKENS_PER_SECOND = 91;
const REVIEW_PROMPT_ALLOWANCE_TOKENS = 2500;
const REVIEW_OUTPUT_ALLOWANCE_TOKENS = 1500;
const REVIEW_USD_PER_MILLION = {
  before: { input: 0.75, output: 3.75 },
  after: { input: 1.5, output: 7.5 },
};

export const dollars = (amount) => Number(amount.toFixed(6));

const perCharacter = (characters, ratePerMillion, description) => ({
  usd: dollars((characters * ratePerMillion) / MILLION),
  basis: `${characters} characters at ${ratePerMillion} USD per million: ${description}`,
});

const pricing = {
  kokoro: () => ({ usd: 0, basis: 'The free voice runs on this computer: no charge.' }),
  piper: () => ({ usd: 0, basis: 'The offline voice runs on this computer: no charge.' }),
  'google-tts': ({ characters }) => perCharacter(characters, 30, 'Chirp 3 HD list price, the monthly free allowance is not deducted'),
  'azure-speech': ({ characters, voice }) => {
    const highDefinition = AZURE_HIGH_DEFINITION_VOICE.test(voice);
    return perCharacter(characters, highDefinition ? 22 : 15, `Azure Speech ${highDefinition ? 'HD' : 'neural'} list price, the free tier is not deducted`);
  },
  elevenlabs: ({ characters }) => perCharacter(characters, 80, 'ElevenLabs API list price, the plan credits are not deducted'),
  gemini: ({ audioSeconds, today }) => {
    const tokens = audioSeconds * GEMINI_AUDIO_TOKENS_PER_SECOND;
    const ratePerMillion = today < GEMINI_RATE_CHANGE_DATE ? 9 : 18;
    return {
      usd: dollars((tokens * ratePerMillion) / MILLION),
      basis: `${tokens} audio tokens (${GEMINI_AUDIO_TOKENS_PER_SECOND} per second of audio) at ${ratePerMillion} USD per million: Gemini 3.8 Flash TTS list price, text input is not counted`,
    };
  },
};

export function todayOf(environment) {
  const now = nowOf(environment);
  return (Number.isNaN(now.getTime()) ? new Date() : now).toISOString().slice(0, 10);
}

export function speechCost({ provider, voice, characters, audioSeconds, today }) {
  return { ...pricing[provider]({ voice, characters, audioSeconds, today }), currency: 'USD', priceDate: PRICE_DATE };
}

export function reviewCost({ durationSeconds, today }) {
  const rates = REVIEW_USD_PER_MILLION[today < GEMINI_RATE_CHANGE_DATE ? 'before' : 'after'];
  const videoTokens = Math.ceil(durationSeconds * REVIEW_TOKENS_PER_SECOND);
  const inputTokens = videoTokens + REVIEW_PROMPT_ALLOWANCE_TOKENS;
  return {
    usd: dollars((inputTokens * rates.input + REVIEW_OUTPUT_ALLOWANCE_TOKENS * rates.output) / MILLION),
    basis: `${videoTokens} video and audio tokens (${REVIEW_TOKENS_PER_SECOND} per second, as Gemini counted them on 2026-12-05) plus ${REVIEW_PROMPT_ALLOWANCE_TOKENS} tokens for the instructions and brief at ${rates.input} USD per million, plus ${REVIEW_OUTPUT_ALLOWANCE_TOKENS} output tokens, thinking included, at ${rates.output} USD per million: Gemini 3.8 Flash list price`,
    currency: 'USD',
    priceDate: PRICE_DATE,
  };
}

export function reviewListPrices() {
  const listedOn = (today) => {
    const perReview = reviewCost({ durationSeconds: 0, today }).usd;
    return { perMinute: dollars(reviewCost({ durationSeconds: 60, today }).usd - perReview), perReview };
  };
  return { now: listedOn(PRICE_DATE), laterFrom: GEMINI_RATE_CHANGE_DATE, later: listedOn(GEMINI_RATE_CHANGE_DATE) };
}

// One table for both image models (image-models.mjs); the basis names the model that drew.
export const imageCost = ({ imageSize, model = IMAGE_MODEL }) => ({
  usd: dollars(GEMINI_IMAGE_USD[imageSize]),
  basis: `One ${imageSize} image at ${GEMINI_IMAGE_USD[imageSize]} USD: Gemini ${IMAGE_MODEL_NAMES[model] ?? model} list price, input tokens are not counted`,
  currency: 'USD',
  priceDate: PRICE_DATE,
});

// The tiny text request that proves Gemini still takes paid requests (spending-check.mjs).
export const CHECK_OUTPUT_TOKENS = 16;
const CHECK_INPUT_TOKENS = 10;

export function checkCost({ today }) {
  const rates = REVIEW_USD_PER_MILLION[today < GEMINI_RATE_CHANGE_DATE ? 'before' : 'after'];
  return {
    usd: dollars((CHECK_INPUT_TOKENS * rates.input + CHECK_OUTPUT_TOKENS * rates.output) / MILLION),
    basis: `At most ${CHECK_INPUT_TOKENS} tokens at ${rates.input} USD per million and ${CHECK_OUTPUT_TOKENS} at ${rates.output} USD per million: Gemini 3.8 Flash list price`,
    currency: 'USD',
    priceDate: PRICE_DATE,
  };
}

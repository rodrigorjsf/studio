export const PRICE_DATE = '2026-11-30';

const MILLION = 1e6;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const GEMINI_AUDIO_TOKENS_PER_SECOND = 25;
const GEMINI_RATE_CHANGE_DATE = '2027-01-01';
const AZURE_HIGH_DEFINITION_VOICE = /DragonHD|MAI-Voice/i;
const GEMINI_IMAGE_USD = { '1K': 0.0336, '2K': 0.0504, '4K': 0.113 };

const dollars = (amount) => Number(amount.toFixed(6));

const perCharacter = (characters, ratePerMillion, description) => ({
  usd: dollars((characters * ratePerMillion) / MILLION),
  basis: `${characters} characters at ${ratePerMillion} USD per million: ${description}`,
});

const pricing = {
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
  const override = (environment.ESTUDIO_TODAY ?? '').trim();
  return ISO_DATE.test(override) ? override : new Date().toISOString().slice(0, 10);
}

export function speechCost({ provider, voice, characters, audioSeconds, today }) {
  return { ...pricing[provider]({ voice, characters, audioSeconds, today }), currency: 'USD', priceDate: PRICE_DATE };
}

export const imageCost = ({ imageSize }) => ({
  usd: dollars(GEMINI_IMAGE_USD[imageSize]),
  basis: `One ${imageSize} image at ${GEMINI_IMAGE_USD[imageSize]} USD: Gemini Nano Banana 2.1 list price, input tokens are not counted`,
  currency: 'USD',
  priceDate: PRICE_DATE,
});

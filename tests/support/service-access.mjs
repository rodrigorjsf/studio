export const SERVICE_ACCESS = {
  gemini: { keyVariable: 'GEMINI_API_KEY', baseUrlVariable: 'ESTUDIO_GEMINI_BASE_URL', keyHeader: 'x-goog-api-key', environment: {} },
  'google-tts': { keyVariable: 'GOOGLE_TTS_API_KEY', baseUrlVariable: 'ESTUDIO_GOOGLE_TTS_BASE_URL', keyHeader: 'x-goog-api-key', environment: {} },
  'azure-speech': { keyVariable: 'AZURE_SPEECH_KEY', baseUrlVariable: 'ESTUDIO_AZURE_SPEECH_BASE_URL', keyHeader: 'ocp-apim-subscription-key', environment: { AZURE_SPEECH_REGION: 'brazilsouth' } },
  elevenlabs: { keyVariable: 'ELEVENLABS_API_KEY', baseUrlVariable: 'ESTUDIO_ELEVENLABS_BASE_URL', keyHeader: 'xi-api-key', environment: {} },
};

// Gemini's list prices double on 2027-01-01 (mcp/prices.mjs): the prices the tests state are the
// ones of this day, whatever day the tests run on.
export const PRICED_ON = { ESTUDIO_NOW: '2026-12-10T12:00:00.000Z' };

export function environmentOf(service, key, providerUrl) {
  return { ...PRICED_ON, ...service.environment, [service.keyVariable]: key, [service.baseUrlVariable]: providerUrl };
}

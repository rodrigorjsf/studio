export const SERVICE_ACCESS = {
  gemini: { keyVariable: 'GEMINI_API_KEY', baseUrlVariable: 'ESTUDIO_GEMINI_BASE_URL', keyHeader: 'x-goog-api-key', environment: {} },
  'google-tts': { keyVariable: 'GOOGLE_TTS_API_KEY', baseUrlVariable: 'ESTUDIO_GOOGLE_TTS_BASE_URL', keyHeader: 'x-goog-api-key', environment: {} },
  'azure-speech': { keyVariable: 'AZURE_SPEECH_KEY', baseUrlVariable: 'ESTUDIO_AZURE_SPEECH_BASE_URL', keyHeader: 'ocp-apim-subscription-key', environment: { AZURE_SPEECH_REGION: 'brazilsouth' } },
  elevenlabs: { keyVariable: 'ELEVENLABS_API_KEY', baseUrlVariable: 'ESTUDIO_ELEVENLABS_BASE_URL', keyHeader: 'xi-api-key', environment: {} },
};

export function environmentOf(service, key, providerUrl) {
  return { ...service.environment, [service.keyVariable]: key, [service.baseUrlVariable]: providerUrl };
}

import { classifyLimit, isLimit, limitRefusal } from './limits.mjs';

const DEFAULT_REQUEST_TIMEOUT_MS = 15000;
const REGION_NAME = /^[a-z0-9-]+$/i;
const NO_BALANCE = 'no-balance';
const REJECTING_STATUSES = new Set([400, 401, 403]);

const trimmed = (value) => (value ?? '').trim();

export const SERVICES = {
  gemini: {
    label: 'Gemini API',
    keyVariable: 'GEMINI_API_KEY',
    baseUrlVariable: 'ESTUDIO_GEMINI_BASE_URL',
    defaultBaseUrl: () => 'https://generativelanguage.googleapis.com',
    keyTest: { path: '/v1beta/models?pageSize=1', keyHeader: 'x-goog-api-key' },
  },
  'google-tts': {
    label: 'Google Cloud Text-to-Speech',
    keyVariable: 'GOOGLE_TTS_API_KEY',
    baseUrlVariable: 'ESTUDIO_GOOGLE_TTS_BASE_URL',
    defaultBaseUrl: () => 'https://texttospeech.googleapis.com',
    keyTest: { path: '/v1/voices?languageCode=pt-BR', keyHeader: 'x-goog-api-key' },
  },
  'azure-speech': {
    label: 'Azure Speech',
    keyVariable: 'AZURE_SPEECH_KEY',
    baseUrlVariable: 'ESTUDIO_AZURE_SPEECH_BASE_URL',
    defaultBaseUrl: (environment) => {
      const region = trimmed(environment.AZURE_SPEECH_REGION);
      return REGION_NAME.test(region) ? `https://${region}.tts.speech.microsoft.com` : null;
    },
    missingBaseUrlMessage: 'No valid Azure Speech region is set yet. It is the region of the Azure resource, such as brazilsouth, pasted in the plugin configuration (/plugin configure).',
    keyTest: { path: '/cognitiveservices/voices/list', keyHeader: 'Ocp-Apim-Subscription-Key' },
  },
  elevenlabs: {
    label: 'ElevenLabs',
    keyVariable: 'ELEVENLABS_API_KEY',
    baseUrlVariable: 'ESTUDIO_ELEVENLABS_BASE_URL',
    defaultBaseUrl: () => 'https://api.elevenlabs.io',
    keyTest: { path: '/v1/models', keyHeader: 'xi-api-key' },
  },
};

const KEY_VARIABLES = new Set(Object.values(SERVICES).map(({ keyVariable }) => keyVariable));

export const withoutKeys = (environment) => Object.fromEntries(Object.entries(environment).filter(([name]) => !KEY_VARIABLES.has(name)));

const outcome = (service, ok, reason, message, extra = {}) => ({ service, ok, reason, message, ...extra });

export function requestTimeoutMs(environment, fallbackMs = DEFAULT_REQUEST_TIMEOUT_MS) {
  const configured = Number(environment.ESTUDIO_REQUEST_TIMEOUT_MS);
  return configured > 0 ? configured : fallbackMs;
}

export function credentialsOf(serviceId, environment) {
  const service = SERVICES[serviceId];
  const key = trimmed(environment[service.keyVariable]);
  if (!key) {
    return { missing: `No ${service.label} key is set yet. It is pasted in the plugin configuration (/plugin configure).` };
  }
  const baseUrl = trimmed(environment[service.baseUrlVariable]) || service.defaultBaseUrl(environment);
  if (!baseUrl) return { missing: service.missingBaseUrlMessage };
  return { key, baseUrl: baseUrl.replace(/\/+$/, '') };
}

export function keyStatus(environment) {
  return Object.entries(SERVICES).map(([service, { label, keyVariable }]) => {
    const registered = !credentialsOf(service, environment).missing;
    return { service, label, registered, ...(!registered && trimmed(environment[keyVariable]) ? { lacks: 'region' } : {}) };
  });
}

export async function testKey(serviceId, environment) {
  const service = SERVICES[serviceId];
  const { key, baseUrl, missing } = credentialsOf(serviceId, environment);
  if (missing) return outcome(serviceId, false, 'missing', missing);

  const url = `${baseUrl}${service.keyTest.path}`;
  let response;
  try {
    response = await fetch(url, {
      headers: { [service.keyTest.keyHeader]: key },
      signal: AbortSignal.timeout(requestTimeoutMs(environment)),
    });
  } catch {
    return outcome(serviceId, false, 'unreachable', `The studio could not reach ${new URL(url).host}. On a cloud workspace the address may be blocked: the plugin's host list names every address the studio needs.`);
  }
  const { status } = response;
  // A reached spend cap answers even this free call, with a 403 that is not a bad key.
  if (serviceId === 'gemini' && !response.ok) {
    const payload = Buffer.from(await response.arrayBuffer().catch(() => new ArrayBuffer(0)));
    if (isLimit(status, payload)) {
      const { reason, message, details } = limitRefusal({
        label: service.label, status, ...classifyLimit(status, payload, response.headers), providerSaid: '',
      });
      if (reason === NO_BALANCE) return outcome(serviceId, false, reason, message, { status, ...details });
    }
  } else {
    await response.body?.cancel();
  }

  if (response.ok) return outcome(serviceId, true, 'works', `The ${service.label} key works.`, { status });
  if (REJECTING_STATUSES.has(status)) {
    return outcome(serviceId, false, 'rejected', `${service.label} did not accept the key (HTTP ${status}). Check that the key was copied whole, without spaces, and that it is the key for ${service.label}.`, { status });
  }
  return outcome(serviceId, false, 'unexpected', `${service.label} answered with HTTP ${status}, so the key could not be confirmed. Try again in a few minutes.`, { status });
}

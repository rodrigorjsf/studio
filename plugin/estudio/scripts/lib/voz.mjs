import { narradoProjeto, writeCanal } from './canal.mjs';
import { SPEECH_PROVIDERS } from './kit.mjs';
import { parseJsonObject } from './valores.mjs';

function voiceOf(request) {
  const { provedor, voz, estilo = '' } = request;
  if (!SPEECH_PROVIDERS.includes(provedor)) return { reason: 'invalid-provedor', message: `must be one of: ${SPEECH_PROVIDERS.join(', ')}` };
  if (typeof voz !== 'string' || voz.trim() === '') return { reason: 'invalid-voz', message: 'must be the name of the voice, as the provider calls it' };
  if (typeof estilo !== 'string') return { reason: 'invalid-estilo', message: 'must be text' };
  return { voz: { provedor, voz: voz.trim(), estilo: estilo.trim() } };
}

export function escolherVoz(folder, projetoNome, requestText) {
  const { value: request, problem } = parseJsonObject(requestText, 'provedor, voz and, optionally, estilo');
  if (problem) return { chosen: false, reason: 'invalid-request', message: problem };
  const { voz, ...refused } = voiceOf(request);
  if (refused.reason) return { chosen: false, ...refused };
  const { projeto, dir, refusal } = narradoProjeto(folder, projetoNome);
  if (refusal) return { chosen: false, ...refusal };
  const { change, refusal: notWritten } = writeCanal(folder, projetoNome, projeto, dir, { voz });
  if (notWritten) return { chosen: false, projeto: projeto.id, ...notWritten };
  return { chosen: true, projeto: projeto.id, voz, ...change };
}

import { nfc } from './estado.mjs';

export const SAME_TIME = 0.001;

export const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);

export const plain = (word) => nfc(String(word)).toLowerCase().replace(/^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu, '');

export function triggerProblem(gatilho, palavras, inicio) {
  if (!Number.isInteger(gatilho.indice) || gatilho.indice < 0 || gatilho.indice >= palavras.length) {
    return `gatilho indice ${JSON.stringify(gatilho.indice ?? null)} is not a word of the transcript (0–${palavras.length - 1})`;
  }
  const spoken = palavras[gatilho.indice];
  if (plain(spoken.w) !== plain(gatilho.palavra ?? '')) {
    return `gatilho word ${gatilho.indice} is ${JSON.stringify(spoken.w)}, not ${JSON.stringify(gatilho.palavra ?? null)}`;
  }
  if (inicio < spoken.s - SAME_TIME) return `starts at ${inicio} s, before ${JSON.stringify(plain(spoken.w))} is said (${spoken.s} s)`;
  return null;
}

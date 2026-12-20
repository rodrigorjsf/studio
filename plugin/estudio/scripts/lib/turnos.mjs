import crypto from 'node:crypto';
import { nfc } from './estado.mjs';
import { isObject, wholeCount } from './valores.mjs';
import { updateVideoRecord } from './video.mjs';

export const digestOf = (text) => crypto.createHash('sha256').update(nfc(text).replace(/\r\n/g, '\n')).digest('hex');

export const costProblem = (custo) => (isObject(custo) && wholeCount(custo.tokens) && wholeCount(custo.segundos)
  ? null
  : 'custo.tokens and custo.segundos must be whole numbers, 0 or more');

export const refusedWith = (refuse, { reason, ...extra }) => refuse(reason, extra);

export function afterTurn(previous, { rejeitado, limite, cede }) {
  const rejeicoesSeguidas = rejeitado ? (previous && !previous.escalado ? previous.rejeicoesSeguidas : 0) + 1 : 0;
  const atLimit = rejeitado && rejeicoesSeguidas >= limite;
  return {
    rejeicoesSeguidas,
    escalado: atLimit && !cede,
    cedeu: cede && (previous?.cedeu === true || atLimit),
  };
}

export function nextStep({ veredito, escalado, cedeu }) {
  if (veredito === 'aprovado') return 'aprovar';
  if (veredito === 'duvidas') return 'responder';
  if (cedeu) return 'seguir';
  return escalado ? 'escalar' : 'corrigir';
}

const addCost = (current, custo) => {
  current.tokensInternos = (current.tokensInternos ?? 0) + custo.tokens;
  current.segundosInternos = (current.segundosInternos ?? 0) + custo.segundos;
};

export const addCostToInternalCounters = (dir, custo) => updateVideoRecord(dir, (current) => addCost(current, custo));

export const addTurnToInternalCounters = (dir, custo) => updateVideoRecord(dir, (current) => {
  current.turnosInternos = (current.turnosInternos ?? 0) + 1;
  addCost(current, custo);
});

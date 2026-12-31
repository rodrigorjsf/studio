// The ledger of paid takes (`gastos.json` of a Projeto): each yes of hers with exactly what it covers,
// and each generation paid under it, with the request that made it and what became of it. It is a record
// to learn from as much as an account: the next try starts from what the last one was told.
import fs from 'node:fs';
import path from 'node:path';
import { DECUPAGEM, GASTOS } from './layout.mjs';
import { isObject, readJson } from './valores.mjs';

export const EMPTY_LEDGER = { schemaVersion: 1, aprovacoes: {}, tomadas: [] };

export const ledgerFileOf = (projetoDir) => path.join(projetoDir, GASTOS);

const isLedger = (kept) => isObject(kept) && isObject(kept.aprovacoes) && Array.isArray(kept.tomadas) && kept.tomadas.every(isObject);

// A ledger that cannot be read is never written over: what was paid for would be lost with it.
export const isUnreadableLedger = (projetoDir) => fs.existsSync(ledgerFileOf(projetoDir)) && !isLedger(readJson(ledgerFileOf(projetoDir)));

export function ledgerOf(projetoDir) {
  const kept = readJson(ledgerFileOf(projetoDir));
  return isLedger(kept) ? { ...EMPTY_LEDGER, ...kept } : EMPTY_LEDGER;
}

export const takeOf = (projetoDir, id) => ledgerOf(projetoDir).tomadas.find((take) => take.id === id) ?? null;

export const toCents = (value) => Math.round(value * 100) / 100;

// What a take cost: what the service charged once that was read, and what it quoted until then.
export const paidFor = ({ cobrado, valor }) => cobrado ?? valor;

export const spentOn = (tomadas) => toCents(tomadas.reduce((sum, take) => sum + paidFor(take), 0));

export const ACEITA = 'aceita';
export const FALHOU = 'falhou';
export const VEREDITOS_DA_TOMADA = [ACEITA, 'recusada', FALHOU];

const SHOT = 'plano:';
const FINISH = 'acabamento:';
export const shotTarget = (id) => `${SHOT}${id}`;
export const finishTarget = (id) => `${FINISH}${id}`;

const targetOf = ({ alvo, video }) => `${video ?? ''}|${alvo}`;

// A finish is of the take it lifted: once another take of the shot is the accepted one, it counts no more.
export function takesOf(ledger, { alvo, video }) {
  const takes = ledger.tomadas.filter((take) => targetOf(take) === targetOf({ alvo, video }));
  if (!alvo.startsWith(FINISH)) return takes;
  const lifted = acceptedTakeOf(ledger, { alvo: shotTarget(alvo.slice(FINISH.length)), video });
  return takes.filter(({ de }) => lifted !== null && de.tomada === lifted.id);
}

export function acceptedTakeOf(ledger, target) {
  return takesOf(ledger, target).findLast(({ veredito }) => veredito === ACEITA) ?? null;
}

// The file that stands for a shot: its accepted take, or that same take once it was lifted.
export const finalTakeOf = (ledger, { id, video }) => acceptedTakeOf(ledger, { alvo: finishTarget(id), video }) ?? acceptedTakeOf(ledger, { alvo: shotTarget(id), video });

// The picture a shot starts from when it continues another one: the last frame of that one's accepted take.
export const lastFrameOf = ({ arquivo }) => arquivo.replace(/\.[^./]+$/, '_ultimo.png');

// How many shots of a Vídeo have a take she can use, or null before it has a shot list.
export function shotsMade(projetoDir, video, videoDir) {
  const shots = readJson(path.join(videoDir, DECUPAGEM))?.planos;
  if (!isObject(shots)) return null;
  const ledger = ledgerOf(projetoDir);
  const names = Object.keys(shots);
  return { planos: names.length, aceitos: names.filter((id) => acceptedTakeOf(ledger, { alvo: shotTarget(id), video })).length };
}

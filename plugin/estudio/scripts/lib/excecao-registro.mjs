import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { nfc } from './estado.mjs';
import { REVISAO } from './layout.mjs';
import { rendersIn } from './pacote.mjs';
import { isObject, isText } from './valores.mjs';

// A defect she accepted in her own words is kept in the internal turn that rejected it
// (`excecoes` of the turn in `qc-interno.json`), so it never outlives that turn, and it names the
// renders it was given on, so it never covers a render she did not accept.

// Hashed by the name on the disk, which may not be in the form the studio compares names in.
export function rendersOf(dir, versao) {
  const pasta = path.join(dir, REVISAO, versao);
  const onDisk = fs.readdirSync(pasta);
  return rendersIn(dir, `${REVISAO}/${versao}`)
    .map((arquivo) => ({ arquivo, sha256: sha256Of(path.join(pasta, onDisk.find((name) => nfc(name) === arquivo))) }));
}

export const sameRenders = (first, second) => first.length === second.length
  && first.every(({ arquivo, sha256 }) => second.some((other) => nfc(other.arquivo) === nfc(arquivo) && other.sha256 === sha256));

const sameReason = (first, second) => first.critico === second.critico && nfc(first.motivo) === nfc(second.motivo);

export const exceptionsOf = (turno) => turno?.excecoes ?? [];

export const rejectionsOf = (turno) => Object.entries(turno?.vereditos ?? {})
  .filter(([, { veredito }]) => veredito === 'reprovado')
  .flatMap(([critico, { motivos }]) => motivos.map((motivo) => ({ critico, motivo })));

export const isAccepted = (turno, rejection) => exceptionsOf(turno).some((excecao) => sameReason(excecao, rejection));

// The reasons of a turn's rejections that no exception covers.
export const openRejectionsOf = (turno) => rejectionsOf(turno).filter((rejection) => !isAccepted(turno, rejection));

// The exceptions of a turn that were given on the renders the version has now.
export function standingExceptions(dir, versao, turno) {
  const excecoes = exceptionsOf(turno);
  if (excecoes.length === 0) return [];
  const renders = rendersOf(dir, versao);
  return excecoes.filter((excecao) => sameRenders(excecao.renders, renders));
}

// What still holds a rejected turn she made exceptions to: the reasons left, or a render that
// changed after she accepted it. Null when nothing does.
export function exceptionProblem(dir, versao, turno) {
  const faltam = openRejectionsOf(turno);
  if (faltam.length > 0) return { faltam };
  return standingExceptions(dir, versao, turno).length === exceptionsOf(turno).length ? null : { motivo: 'render-changed' };
}

const isVerdict = ({ veredito, motivos }) => veredito === 'aprovado'
  || (veredito === 'reprovado' && Array.isArray(motivos) && motivos.length > 0 && motivos.every(isText));
const isRenderList = (renders) => Array.isArray(renders) && renders.every((render) => isObject(render) && isText(render.arquivo) && isText(render.sha256));

// Whether the reasons of a rejected turn can be read one by one: at least one, each a text. A
// damaged turn must never read as one with nothing left to accept.
export const hasReadableRejections = (turno) => isObject(turno?.vereditos)
  && Object.values(turno.vereditos).every((veredito) => isObject(veredito) && isVerdict(veredito))
  && rejectionsOf(turno).length > 0;

export const hasSoundExceptions = (turno) => turno?.excecoes === undefined
  || (Array.isArray(turno.excecoes)
    && turno.excecoes.every((excecao) => isObject(excecao) && [excecao.critico, excecao.motivo, excecao.palavras].every(isText) && isRenderList(excecao.renders))
    && hasReadableRejections(turno));

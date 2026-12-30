import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { nfc } from './estado.mjs';
import { REVISAO } from './layout.mjs';
import { rendersIn } from './pacote.mjs';

// A defect she accepted in her own words is kept in the internal turn that rejected it
// (`excecoes` of the turn in `qc-interno.json`), so it never outlives that turn, and it names the
// renders it was given on, so it never covers a render she did not accept.

export function rendersOf(dir, versao) {
  const folder = `${REVISAO}/${versao}`;
  return rendersIn(dir, folder).map((arquivo) => ({ arquivo, sha256: sha256Of(path.join(dir, ...folder.split('/'), arquivo)) }));
}

export const sameRenders = (first, second) => first.length === second.length
  && first.every(({ arquivo, sha256 }) => second.some((other) => nfc(other.arquivo) === nfc(arquivo) && other.sha256 === sha256));

export const exceptionsOf = (turno) => turno?.excecoes ?? [];

export const rejectionsOf = (turno) => Object.entries(turno?.vereditos ?? {})
  .filter(([, { veredito }]) => veredito === 'reprovado')
  .flatMap(([critico, { motivos }]) => motivos.map((motivo) => ({ critico, motivo })));

// The reasons of a turn's rejections that no exception covers.
export const openRejectionsOf = (turno) => rejectionsOf(turno)
  .filter(({ critico, motivo }) => !exceptionsOf(turno).some((excecao) => excecao.critico === critico && excecao.motivo === motivo));

// What still holds a rejected turn she made exceptions to: the reasons left, or a render that
// changed after she accepted it. Null when nothing does.
export function exceptionProblem(dir, versao, turno) {
  const faltam = openRejectionsOf(turno);
  if (faltam.length > 0) return { faltam };
  const renders = rendersOf(dir, versao);
  return exceptionsOf(turno).every((excecao) => sameRenders(excecao.renders, renders)) ? null : { motivo: 'render-changed' };
}

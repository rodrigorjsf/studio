// `registrar-excecao`: she keeps a version with one defect the Revisor de plataforma rejected, such
// as a caption that is short because the voice is fast there. It takes her own words and names one
// reason of the version's last internal turn, word for word: it covers that defect alone, on that
// render alone, and every other rejection still holds the version (`abrir-revisao`). It is never
// the studio's to give: `aprovar-automatico` refuses the gate `excecao` at any Autonomia.
//
// Only the Revisor de plataforma's reasons can be accepted. What the QC técnico rejects is a fault
// of the file, which the Prova holds again at the review and at the Entrega, and what the Guardião
// da marca rejects is her brand, or a picture that contradicts the words.
import fs from 'node:fs';
import path from 'node:path';
import { BUILDING, nfc } from './estado.mjs';
import {
  exceptionsOf, hasReadableRejections, isAccepted, openRejectionsOf, rejectionsOf, rendersOf, sameRenders,
} from './excecao-registro.mjs';
import { QC_INTERNO, REVISAO } from './layout.mjs';
import { internalTurns, locate } from './revisao.mjs';
import { isText, nowOf, parseJsonObject } from './valores.mjs';
import { pluginVersion } from './versao-do-plugin.mjs';

const CRITICO = 'revisor-de-plataforma';
const INPUTS = ['critico', 'motivo', 'palavras', 'pergunta'];

function readRequest(text) {
  const { value: input, problem } = parseJsonObject(text, INPUTS.join(', '));
  if (problem) return { problem };
  const unknown = Object.keys(input).find((key) => !INPUTS.includes(key));
  if (unknown) return { problem: `${unknown} is not an input of registrar-excecao (${INPUTS.join(', ')})` };
  if (!isText(input.critico)) return { problem: 'critico must name the Crítico that rejected the defect' };
  if (!isText(input.motivo)) return { problem: 'motivo must be the one reason she accepts, word for word as the turn has it' };
  if (input.pergunta !== null && !isText(input.pergunta)) return { problem: 'pergunta must be the question she answered, as she read it, or null when she named the defect herself: a yes says nothing without what it answers' };
  return {
    critico: input.critico.trim(), motivo: input.motivo.trim(), palavras: isText(input.palavras) ? input.palavras.trim() : null, pergunta: input.pergunta === null ? null : input.pergunta.trim(),
  };
}

export function registrarExcecao(folder, projetoNome, videoNome, requestText) {
  const request = readRequest(requestText);
  if (request.problem) return { recorded: false, reason: 'invalid-input', message: request.problem };
  const {
    projeto, video, dir, status, latest, pending, refusal,
  } = locate(folder, projetoNome, videoNome);
  if (refusal) return { recorded: false, ...refusal };
  const refuse = (reason, extra = {}) => ({
    recorded: false, reason, projeto, video, ...extra,
  });
  if (!BUILDING.has(status)) return refuse('not-building', { status });
  if (!pending) return refuse('no-version');
  const { critico, palavras, pergunta } = request;
  if (palavras === null) return refuse('no-words', { versao: latest, message: 'palavras must be what she wrote accepting this defect: nobody accepts it for her' });
  if (critico !== CRITICO) return refuse('not-exceptable', { versao: latest, critico, message: `only a reason of ${CRITICO} can be accepted as it is` });

  const { turnos, problem } = internalTurns(dir, latest);
  if (problem) return refuse('invalid-turns', { message: problem });
  const last = turnos.at(-1);
  if (!last || last.aprovado) return refuse('not-rejected', { versao: latest });
  if (!hasReadableRejections(last)) return refuse('invalid-turns', { message: `the last turn of ${REVISAO}/${latest}/${QC_INTERNO} has no reasons to read` });
  const motivos = rejectionsOf(last).filter((rejection) => rejection.critico === CRITICO).map((rejection) => rejection.motivo);
  const motivo = motivos.find((own) => nfc(own) === nfc(request.motivo));
  if (!motivo) return refuse('unknown-reason', { versao: latest, motivos });
  const renders = rendersOf(dir, latest);
  const judged = [last.renders, ...exceptionsOf(last).map((excecao) => excecao.renders)].filter(Boolean);
  if (!judged.every((own) => sameRenders(own, renders))) {
    return refuse('render-changed', { versao: latest, message: 'the version was rendered again after the Críticos judged it: they judge the new render first' });
  }
  if (isAccepted(last, { critico, motivo })) return refuse('already-accepted', { versao: latest });

  const excecao = {
    critico, motivo, palavras, pergunta, renders, registradaEm: nowOf().toISOString(), versaoDoPlugin: pluginVersion(),
  };
  const record = { ...last, excecoes: [...exceptionsOf(last), excecao] };
  fs.writeFileSync(path.join(dir, REVISAO, latest, QC_INTERNO), `${JSON.stringify({ turnos: [...turnos.slice(0, -1), record] }, null, 2)}\n`);
  const faltam = openRejectionsOf(record);
  const held = last.escalado ? 'escalar' : 'corrigir';
  return {
    recorded: true, projeto, video, versao: latest, critico, motivo, palavras, pergunta, faltam, proximo: faltam.length === 0 ? 'abrir-revisao' : held,
  };
}

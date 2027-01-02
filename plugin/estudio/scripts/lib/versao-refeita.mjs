// `refazer-versao`: the studio found a defect in a version its three Críticos had already approved
// (the second opinion, the Crítico do espectador, the Diretor's own look). Under Autonomia `alta`
// the version closes as `refeita-pelo-estudio`, with the defects as its list, and the next
// `nova-versao` starts from them; she reads what changed beside the version she reviews. A review
// already open and not answered is withdrawn. Under any other Autonomia her review decides it.
import { aprovarAutomatico } from './autonomia.mjs';
import { BUILDING, REDONE_BY_STUDIO } from './estado.mjs';
import {
  closeVersion, consolidate, internalTurns, locate, roundOf,
} from './revisao.mjs';
import { isText, parseJsonObject } from './valores.mjs';
import { updateVideoRecord } from './video.mjs';

const WANTED = 'defeitos (a list, each what is wrong and where, one pt-BR line) and decisao (one pt-BR line: what you chose and the alternative)';

function requestOf(text) {
  const { value, problem } = parseJsonObject(text, WANTED);
  if (problem) return { problem };
  const defeitos = Array.isArray(value.defeitos) && value.defeitos.every(isText) ? consolidate(value.defeitos) : [];
  if (defeitos.length === 0 || !isText(value.decisao)) return { problem: `must hold ${WANTED}` };
  return { defeitos, decisao: value.decisao.trim() };
}

export function refazerVersao(folder, projetoNome, videoNome, requestText) {
  const { defeitos, decisao, problem: invalid } = requestOf(requestText);
  if (invalid) return { redone: false, reason: 'invalid-request', message: invalid };
  const {
    projeto, video, dir, status, latest, pending, refusal,
  } = locate(folder, projetoNome, videoNome);
  if (refusal) return { redone: false, ...refusal };
  const refuse = (reason, details = {}) => ({ redone: false, reason, projeto, video, ...details });
  if (!BUILDING.has(status) && status !== 'Revisão') return refuse('not-building', { status });
  if (!pending) return refuse('no-version');
  const { turnos, problem } = internalTurns(dir, latest);
  if (problem) return refuse('invalid-turns', { message: problem });
  // Until its Críticos approve it, a version is fixed in place and judged again.
  if (!turnos.at(-1)?.aprovado) return refuse('version-open', { versao: latest });

  const { approved, aprovacoesAutomaticas, ...denied } = aprovarAutomatico(folder, projetoNome, videoNome, 'decisao', JSON.stringify({ decisao }));
  if (!approved) return { redone: false, ...denied };
  const { data, message } = updateVideoRecord(dir, (current) => {
    current.status = 'Ajustes';
    current.gate = null;
  });
  if (!data) return refuse('invalid-document', { message });
  closeVersion(dir, {
    versao: latest, rodada: roundOf(dir, latest), decisao: REDONE_BY_STUDIO, notas: defeitos, mudancasDeEscopo: [], motivo: decisao, decididoEm: new Date().toISOString(),
  });
  return {
    redone: true, projeto, video, versao: latest, status: data.status, revisaoRetirada: status === 'Revisão', defeitos, aprovacoesAutomaticas,
  };
}

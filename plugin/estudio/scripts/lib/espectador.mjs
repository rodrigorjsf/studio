import fs from 'node:fs';
import path from 'node:path';
import { apostaOf } from './aposta.mjs';
import { PLANO, PLANO_VEREDITOS } from './layout.mjs';
import { CRITICO_DO_ESPECTADOR_MAX_REJEICOES } from './limites.mjs';
import {
  addToInternalCounters, afterTurn, costProblem, digestOf, nextStep,
} from './turnos.mjs';
import {
  isObject, isText, nowOf, parseJson, readJson, wholeCount,
} from './valores.mjs';
import {
  findVideo, isShort, readVideoRecord, statusOf,
} from './video.mjs';

export const ESPECTADOR = 'critico-do-espectador';
export const CODIGOS_DO_ESPECTADOR = ['trecho-parado', 'promessa-atrasada', 'repeticao', 'sem-valor'];

const RECORD_OF_STAGE = { plano: PLANO_VEREDITOS };
export const VEREDITOS_DO_ESPECTADOR = ['aprovado', 'reprovado'];
const INPUTS = ['critico', 'etapa', 'veredito', 'motivos', 'comentarios', 'semAssistir', 'custo'];
const REASON_PARTS = ['codigo', 'cena', 'motivo'];

const reasonText = ({ codigo, cena, motivo }) => `${codigo} (cena ${cena}): ${motivo}`;

function reasonProblem(reason, index) {
  const where = `motivos[${index}]`;
  if (!isObject(reason)) return `${where} must be {${REASON_PARTS.join(', ')}}`;
  const other = Object.keys(reason).find((key) => !REASON_PARTS.includes(key));
  if (other) return `${where}.${other} is not a part of a reason (${REASON_PARTS.join(', ')})`;
  if (!CODIGOS_DO_ESPECTADOR.includes(reason.codigo)) {
    return `${where}.codigo must be one of: ${CODIGOS_DO_ESPECTADOR.join(', ')}; anything else is a comment (comentarios), and a comment never rejects`;
  }
  if (!Number.isInteger(reason.cena) || reason.cena < 1) return `${where}.cena must be the number of the scene of the Plano the reason is about, a whole number from 1`;
  if (!isText(reason.motivo)) return `${where}.motivo must say in a sentence what a viewer would feel in that scene`;
  return null;
}

export function reasonsProblem(veredito, motivos) {
  if (!Array.isArray(motivos)) return 'motivos must be a list of reasons {codigo, cena, motivo}';
  if (veredito === 'aprovado') return motivos.length > 0 ? 'an approval has no reasons: what is worth saying without rejecting goes in comentarios' : null;
  if (motivos.length === 0) return 'a rejection needs its reasons (motivos)';
  return motivos.map(reasonProblem).find(Boolean) ?? null;
}

function readTurn(text) {
  const { value: input, problem: notJson } = parseJson(text);
  if (notJson) return { problem: notJson };
  if (!isObject(input)) return { problem: `must be a JSON object with ${INPUTS.join(', ')}` };
  const unknown = Object.keys(input).find((key) => !INPUTS.includes(key));
  if (unknown) return { problem: `${unknown} is not an input of registrar-veredito for ${ESPECTADOR} (${INPUTS.join(', ')})` };
  const {
    etapa, veredito, motivos = [], comentarios = [], semAssistir = false, custo,
  } = input;
  if (!Object.hasOwn(RECORD_OF_STAGE, etapa)) return { problem: `etapa must be one of: ${Object.keys(RECORD_OF_STAGE).join(', ')}` };
  if (!VEREDITOS_DO_ESPECTADOR.includes(veredito)) return { problem: `veredito of ${ESPECTADOR} must be one of: ${VEREDITOS_DO_ESPECTADOR.join(', ')}` };
  if (typeof semAssistir !== 'boolean') return { problem: 'semAssistir must be true or false' };
  if (!Array.isArray(comentarios) || !comentarios.every(isText)) return { problem: 'comentarios must be a list of text' };
  const reasonsIssue = reasonsProblem(veredito, motivos);
  if (reasonsIssue) return { problem: reasonsIssue };
  const costIssue = costProblem(custo);
  if (costIssue) return { problem: costIssue };
  return {
    etapa,
    veredito,
    motivos: motivos.map(({ codigo, cena, motivo }) => ({ codigo, cena, motivo: motivo.trim() })),
    comentarios: comentarios.map((comment) => comment.trim()),
    semAssistir,
    custo: { tokens: custo.tokens, segundos: custo.segundos },
  };
}

const isTurn = (turn) => isObject(turn)
  && turn.critico === ESPECTADOR
  && VEREDITOS_DO_ESPECTADOR.includes(turn.veredito)
  && Array.isArray(turn.motivos)
  && typeof turn.semAssistir === 'boolean'
  && isObject(turn.impressao)
  && typeof turn.impressao.plano === 'string'
  && wholeCount(turn.rejeicoesSeguidas)
  && typeof turn.cedeu === 'boolean';

function readTurns(dir, etapa) {
  const file = path.join(dir, RECORD_OF_STAGE[etapa]);
  if (!fs.existsSync(file)) return { turnos: [] };
  const saved = readJson(file);
  if (!isObject(saved) || !Array.isArray(saved.turnos) || !saved.turnos.every(isTurn)) return { problem: `${RECORD_OF_STAGE[etapa]} is damaged` };
  return { turnos: saved.turnos };
}

const fingerprintOf = (plano) => digestOf(JSON.stringify(plano.cenas));

const lastThatWatched = (turnos) => turnos.findLast((turn) => !turn.semAssistir);

function unjudgedRefusal(turnos, needsVerdict) {
  if (turnos.length === 0) return needsVerdict ? { reason: 'no-verdict', critico: ESPECTADOR } : null;
  return needsVerdict || lastThatWatched(turnos) ? { reason: 'verdict-outdated', critico: ESPECTADOR, mudou: ['plano'] } : null;
}

function standingRefusal(turnos, current, needsVerdict) {
  const onCurrent = turnos.filter((turn) => turn.impressao.plano === current);
  if (onCurrent.length === 0) return unjudgedRefusal(turnos, needsVerdict);
  const watched = lastThatWatched(onCurrent);
  return watched?.veredito === 'reprovado' && watched.cedeu !== true
    ? { reason: 'verdict-rejected', critico: ESPECTADOR, motivos: watched.motivos.map(reasonText) }
    : null;
}

function openPointOf(turnos, current) {
  const watched = lastThatWatched(turnos);
  return watched?.cedeu === true && watched.veredito === 'reprovado' && watched.impressao.plano === current ? watched.motivos.map(reasonText) : [];
}

export function planoJudgement(found, plano) {
  if (found.tipo !== 'narrado') return { judged: false };
  const { record } = readVideoRecord(found);
  if (!record || isShort(record)) return { judged: false };
  const { turnos, problem } = readTurns(found.dir, 'plano');
  if (problem) return { judged: true, refusal: { reason: 'invalid-turns', message: problem }, pontoEmAberto: [] };
  const current = fingerprintOf(plano);
  return {
    judged: true,
    refusal: standingRefusal(turnos, current, apostaOf(record) !== null),
    pontoEmAberto: openPointOf(turnos, current),
  };
}

export function planoToJudge(dir) {
  const file = path.join(dir, PLANO);
  if (!fs.existsSync(file)) return { reason: 'no-plano' };
  const plano = readJson(file);
  return isObject(plano) && Array.isArray(plano.cenas) && plano.cenas.length > 0 ? { plano } : { reason: 'invalid-plano' };
}

export function sceneProblem(motivos, sceneCount) {
  const outside = motivos.find(({ cena }) => cena > sceneCount);
  return outside ? `cena ${outside.cena} is not a scene of the Plano, which has ${sceneCount}` : null;
}

function unfitForVerdict(found) {
  if (found.tipo !== 'narrado') return { reason: 'not-narrado' };
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return refusal;
  if (isShort(record)) return { reason: 'short-video' };
  const status = statusOf(record);
  return status === 'Planejamento' ? null : { reason: 'not-planejamento', status };
}

function countsOf({ semAssistir, veredito }, previous) {
  if (semAssistir) return { rejeicoesSeguidas: previous?.rejeicoesSeguidas ?? 0, escalado: false, cedeu: previous?.cedeu === true };
  return afterTurn(previous, { rejeitado: veredito === 'reprovado', limite: CRITICO_DO_ESPECTADOR_MAX_REJEICOES, cede: true });
}

const turnOf = (input, counts, current) => ({
  critico: ESPECTADOR,
  etapa: input.etapa,
  veredito: input.veredito,
  motivos: input.motivos,
  comentarios: input.comentarios,
  semAssistir: input.semAssistir,
  custo: input.custo,
  impressao: { plano: current },
  ...counts,
  registradoEm: nowOf().toISOString(),
});

function stepAfter(turn, turnos, current) {
  if (!turn.semAssistir) return nextStep(turn);
  if (standingRefusal(turnos, current, false)) return 'corrigir';
  return turn.veredito === 'aprovado' ? 'aprovar' : 'seguir';
}

const answerOf = ({ projeto, video }, input, {
  counts, proximo, pontoEmAberto, data,
}) => ({
  recorded: true,
  projeto,
  video,
  critico: ESPECTADOR,
  etapa: input.etapa,
  veredito: input.veredito,
  motivos: input.motivos,
  comentarios: input.comentarios,
  semAssistir: input.semAssistir,
  ...counts,
  pontoEmAberto,
  proximo,
  status: data.status,
  gate: data.gate ?? null,
  turnosInternos: data.turnosInternos,
  tokensInternos: data.tokensInternos,
  segundosInternos: data.segundosInternos,
});

export function registrarDoEspectador(folder, projetoNome, videoNome, turnText) {
  const input = readTurn(turnText);
  if (input.problem) return { recorded: false, reason: 'invalid-turn', message: input.problem };
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { recorded: false, ...found.refusal };
  const refuse = (reason, extra = {}) => ({
    recorded: false, reason, projeto: found.projeto, video: found.video, ...extra,
  });
  const unfit = unfitForVerdict(found);
  if (unfit) {
    const { reason, ...extra } = unfit;
    return refuse(reason, extra);
  }
  const { plano, reason } = planoToJudge(found.dir);
  if (reason) return refuse(reason);
  const outside = sceneProblem(input.motivos, plano.cenas.length);
  if (outside) return refuse('invalid-turn', { message: outside });
  const { turnos, problem } = readTurns(found.dir, input.etapa);
  if (problem) return refuse('invalid-turns', { message: problem });

  const current = fingerprintOf(plano);
  const counts = countsOf(input, lastThatWatched(turnos));
  const { data, message } = addToInternalCounters(found.dir, input.custo);
  if (!data) return refuse('invalid-document', { message });
  const turn = turnOf(input, counts, current);
  const all = [...turnos, turn];
  fs.writeFileSync(path.join(found.dir, RECORD_OF_STAGE[input.etapa]), `${JSON.stringify({ turnos: all }, null, 2)}\n`);
  return answerOf(found, input, {
    counts, proximo: stepAfter(turn, all, current), pontoEmAberto: openPointOf(all, current), data,
  });
}

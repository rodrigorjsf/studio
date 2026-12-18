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
import { findVideo, readVideoRecord, statusOf } from './video.mjs';

export const ESPECTADOR = 'critico-do-espectador';
export const CODIGOS_DO_ESPECTADOR = ['trecho-parado', 'promessa-atrasada', 'repeticao', 'sem-valor'];

const RECORD_OF_STAGE = { plano: PLANO_VEREDITOS };
export const VEREDITOS_DO_ESPECTADOR = ['aprovado', 'reprovado'];
const INPUTS = ['critico', 'etapa', 'veredito', 'motivos', 'comentarios', 'semAssistir', 'custo'];
const REASON_PARTS = ['codigo', 'cena', 'motivo'];

const isShort = (record) => isText(record.videoLongo);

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
  const reasons = reasonsProblem(veredito, motivos);
  if (reasons) return { problem: reasons };
  const cost = costProblem(custo);
  if (cost) return { problem: cost };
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

function standingRefusal(turnos, current, needsVerdict) {
  const last = turnos.at(-1);
  if (!last) return needsVerdict ? { reason: 'no-verdict', critico: ESPECTADOR } : null;
  if (!last.semAssistir && last.impressao.plano !== current) return { reason: 'verdict-outdated', critico: ESPECTADOR, mudou: ['plano'] };
  const watched = lastThatWatched(turnos);
  if (watched?.impressao.plano === current && watched.veredito === 'reprovado' && watched.cedeu !== true) {
    return { reason: 'verdict-rejected', critico: ESPECTADOR, motivos: watched.motivos.map(reasonText) };
  }
  return null;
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

function planoOf(dir) {
  const file = path.join(dir, PLANO);
  if (!fs.existsSync(file)) return { reason: 'no-plano' };
  const plano = readJson(file);
  return isObject(plano) && Array.isArray(plano.cenas) ? { plano } : { reason: 'invalid-plano' };
}

function sceneProblem(motivos, plano) {
  const outside = motivos.find(({ cena }) => cena > plano.cenas.length);
  return outside ? `cena ${outside.cena} is not a scene of the Plano, which has ${plano.cenas.length}` : null;
}

function adviceStep({ veredito }, blocked) {
  if (blocked) return 'corrigir';
  return veredito === 'aprovado' ? 'aprovar' : 'seguir';
}

export function registrarDoEspectador(folder, projetoNome, videoNome, turnText) {
  const input = readTurn(turnText);
  if (input.problem) return { recorded: false, reason: 'invalid-turn', message: input.problem };
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { recorded: false, ...found.refusal };
  const { projeto, video, dir } = found;
  const refuse = (reason, extra = {}) => ({
    recorded: false, reason, projeto, video, ...extra,
  });
  if (found.tipo !== 'narrado') return refuse('not-narrado');
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { recorded: false, ...refusal };
  if (isShort(record)) return refuse('short-video');
  const status = statusOf(record);
  if (status !== 'Planejamento') return refuse('not-planejamento', { status });
  const { plano, reason } = planoOf(dir);
  if (reason) return refuse(reason);
  const scene = sceneProblem(input.motivos, plano);
  if (scene) return refuse('invalid-turn', { message: scene });
  const { turnos, problem } = readTurns(dir, input.etapa);
  if (problem) return refuse('invalid-turns', { message: problem });

  const current = fingerprintOf(plano);
  const previous = lastThatWatched(turnos);
  const counts = input.semAssistir
    ? { rejeicoesSeguidas: previous?.rejeicoesSeguidas ?? 0, escalado: false, cedeu: previous?.cedeu === true }
    : afterTurn(previous, { rejeitado: input.veredito === 'reprovado', limite: CRITICO_DO_ESPECTADOR_MAX_REJEICOES, cede: true });
  const turn = {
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
  };
  const { data, message } = addToInternalCounters(dir, input.custo);
  if (!data) return refuse('invalid-document', { message });
  const all = [...turnos, turn];
  fs.writeFileSync(path.join(dir, RECORD_OF_STAGE[input.etapa]), `${JSON.stringify({ turnos: all }, null, 2)}\n`);
  const blocked = standingRefusal(all, current, false) !== null;
  const proximo = input.semAssistir ? adviceStep(turn, blocked) : nextStep(turn);
  return {
    recorded: true,
    projeto,
    video,
    critico: ESPECTADOR,
    etapa: input.etapa,
    veredito: input.veredito,
    motivos: input.motivos,
    comentarios: input.comentarios,
    semAssistir: input.semAssistir,
    rejeicoesSeguidas: counts.rejeicoesSeguidas,
    escalado: counts.escalado,
    cedeu: counts.cedeu,
    pontoEmAberto: openPointOf(all, current),
    proximo,
    status: data.status,
    gate: data.gate ?? null,
    turnosInternos: data.turnosInternos,
    tokensInternos: data.tokensInternos,
    segundosInternos: data.segundosInternos,
  };
}

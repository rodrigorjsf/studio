import fs from 'node:fs';
import path from 'node:path';
import { apostaOf } from './aposta.mjs';
import { BUILDING } from './estado.mjs';
import {
  CURTO_REFERENCIA, CURTO_VEREDITOS, PLANO, PLANO_VEREDITOS, PREVIA_VEREDITOS, ROTEIRO,
} from './layout.mjs';
import { CRITICO_DO_ESPECTADOR_MAX_REJEICOES, SHORT_MAX_SECONDS } from './limites.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { marksAnswer, marksProblem, weighedMarks } from './notas-de-retencao.mjs';
import { isFinished, semRecurso, tem } from './perspectiva.mjs';
import { currentPreview, firstMinuteOf } from './previa.mjs';
import {
  addTurnToInternalCounters, afterTurn, costProblem, digestOf, nextStep, refusedWith,
} from './turnos.mjs';
import {
  isObject, isText, nowOf, parseJson, readJson, wholeCount,
} from './valores.mjs';
import {
  findVideo, isShort, readVideoRecord, statusOf,
} from './video.mjs';

export const ESPECTADOR = 'critico-do-espectador';
export const CODIGOS_DO_ESPECTADOR = ['trecho-parado', 'promessa-atrasada', 'repeticao', 'sem-valor'];

export const secondProblemOf = (of, about) => (value) => (Number.isInteger(value) && value >= 0 ? null : `must be the second of the ${of} the ${about} is about, a whole number from 0`);

export function secondsOutsideProblem(items, of, seconds, lengthWording = 'which lasts') {
  const found = items.find(({ segundo }) => segundo >= seconds);
  return found ? `segundo ${found.segundo} is not in the ${of}, ${lengthWording} ${seconds} s` : null;
}

const STAGES = {
  plano: {
    record: PLANO_VEREDITOS,
    place: 'cena',
    changed: 'plano',
    placeProblem: (value) => (Number.isInteger(value) && value >= 1 ? null : 'must be the number of the scene of the Plano the reason is about, a whole number from 1'),
    outside: (motivos, scenes) => {
      const found = motivos.find(({ cena }) => cena > scenes);
      return found ? `cena ${found.cena} is not a scene of the Plano, which has ${scenes}` : null;
    },
  },
  previa: {
    record: PREVIA_VEREDITOS,
    place: 'segundo',
    changed: 'primeiro-minuto',
    placeProblem: secondProblemOf('preview', 'reason'),
    outside: (motivos, seconds) => secondsOutsideProblem(motivos, 'preview', seconds),
  },
  curto: {
    forShort: true,
    givesMarks: true,
    record: CURTO_VEREDITOS,
    place: 'segundo',
    placeProblem: secondProblemOf('Short', 'reason'),
    outside: (motivos, seconds) => secondsOutsideProblem(motivos, 'Short', seconds, 'which lasts at most'),
  },
};
export const ETAPA_DA_OPINIAO = 'render';
export const OPINION_PLACE = 'segundo';
export const ETAPAS_DO_ESPECTADOR = [...Object.keys(STAGES), ETAPA_DA_OPINIAO];
export const placeOfStage = (etapa) => (etapa === ETAPA_DA_OPINIAO ? OPINION_PLACE : STAGES[etapa].place);
export const VEREDITOS_DO_ESPECTADOR = ['aprovado', 'reprovado'];
const INPUTS = ['critico', 'etapa', 'veredito', 'motivos', 'comentarios', 'notas', 'semAssistir', 'custo'];

export const givesMarks = (etapa) => STAGES[etapa]?.givesMarks === true;

function notasProblem(etapa, notas) {
  if (notas === undefined) return null;
  return givesMarks(etapa) ? marksProblem(notas) : `etapa ${etapa} has no notas: only a whole piece gets them, and it is judged at the stage curto`;
}

const reasonPartsOf = (etapa) => ['codigo', STAGES[etapa].place, 'motivo'];

const reasonText = ({ codigo, cena, segundo, motivo }) => `${codigo} (${cena === undefined ? `segundo ${segundo}` : `cena ${cena}`}): ${motivo}`;

export function placedProblem(item, where, { noun, place, placeProblem }) {
  const parts = ['codigo', place, 'motivo'];
  if (!isObject(item)) return `${where} must be {${parts.join(', ')}}`;
  const other = Object.keys(item).find((key) => !parts.includes(key));
  if (other) return `${where}.${other} is not a part of a ${noun} (${parts.join(', ')})`;
  if (!CODIGOS_DO_ESPECTADOR.includes(item.codigo)) {
    return `${where}.codigo must be one of: ${CODIGOS_DO_ESPECTADOR.join(', ')}; anything else is a comment (comentarios), and a comment never rejects`;
  }
  if (placeProblem(item[place]) !== null) return `${where}.${place} ${placeProblem(item[place])}`;
  if (!isText(item.motivo)) return `${where}.motivo must say in a sentence what a viewer would feel there`;
  return null;
}

const reasonProblem = (reason, index, etapa) => placedProblem(reason, `motivos[${index}]`, {
  noun: 'reason', place: STAGES[etapa].place, placeProblem: STAGES[etapa].placeProblem,
});

export function reasonsProblem(veredito, motivos, etapa = 'plano') {
  if (!Array.isArray(motivos)) return `motivos must be a list of reasons {${reasonPartsOf(etapa).join(', ')}}`;
  if (veredito === 'aprovado') return motivos.length > 0 ? 'an approval has no reasons: what is worth saying without rejecting goes in comentarios' : null;
  if (motivos.length === 0) return 'a rejection needs its reasons (motivos)';
  return motivos.map((reason, index) => reasonProblem(reason, index, etapa)).find(Boolean) ?? null;
}

export const outsideProblem = (motivos, etapa, limit) => STAGES[etapa].outside(motivos, limit);

export function readViewerTurnFields({ comentarios = [], semAssistir = false, custo }) {
  if (typeof semAssistir !== 'boolean') return { problem: 'semAssistir must be true or false' };
  if (!Array.isArray(comentarios) || !comentarios.every(isText)) return { problem: 'comentarios must be a list of text' };
  const costIssue = costProblem(custo);
  if (costIssue) return { problem: costIssue };
  return { comentarios: comentarios.map((comment) => comment.trim()), semAssistir, custo: { tokens: custo.tokens, segundos: custo.segundos } };
}

function readTurn(text) {
  const { value: input, problem: notJson } = parseJson(text);
  if (notJson) return { problem: notJson };
  if (!isObject(input)) return { problem: `must be a JSON object with ${INPUTS.join(', ')}` };
  const unknown = Object.keys(input).find((key) => !INPUTS.includes(key));
  if (unknown) return { problem: `${unknown} is not an input of registrar-veredito for ${ESPECTADOR} (${INPUTS.join(', ')})` };
  const { etapa, veredito, motivos = [] } = input;
  if (!Object.hasOwn(STAGES, etapa)) return { problem: `etapa must be one of: ${ETAPAS_DO_ESPECTADOR.join(', ')}` };
  if (!VEREDITOS_DO_ESPECTADOR.includes(veredito)) return { problem: `veredito of ${ESPECTADOR} must be one of: ${VEREDITOS_DO_ESPECTADOR.join(', ')}` };
  const issue = reasonsProblem(veredito, motivos, etapa) ?? notasProblem(etapa, input.notas);
  if (issue) return { problem: issue };
  const shared = readViewerTurnFields(input);
  if (shared.problem) return shared;
  return {
    etapa,
    veredito,
    motivos: motivos.map(({ motivo, ...place }) => ({ ...place, motivo: motivo.trim() })),
    ...(input.notas && { notas: weighedMarks(input.notas) }),
    ...shared,
  };
}

const isTurn = (etapa) => (turn) => isObject(turn)
  && turn.critico === ESPECTADOR
  && VEREDITOS_DO_ESPECTADOR.includes(turn.veredito)
  && Array.isArray(turn.motivos)
  && typeof turn.semAssistir === 'boolean'
  && isObject(turn.impressao)
  && typeof turn.impressao[etapa] === 'string'
  && wholeCount(turn.rejeicoesSeguidas)
  && typeof turn.cedeu === 'boolean';

function readTurns(dir, etapa) {
  const file = path.join(dir, STAGES[etapa].record);
  if (!fs.existsSync(file)) return { turnos: [] };
  const saved = readJson(file);
  if (!isObject(saved) || !Array.isArray(saved.turnos) || !saved.turnos.every(isTurn(etapa))) return { problem: `${STAGES[etapa].record} is damaged` };
  return { turnos: saved.turnos };
}

const fingerprintOf = (plano) => digestOf(JSON.stringify(plano.cenas));

const lastThatWatched = (turnos) => turnos.findLast((turn) => !turn.semAssistir);

function unjudgedRefusal(turnos, needsVerdict, changed) {
  if (turnos.length === 0) return needsVerdict ? { reason: 'no-verdict', critico: ESPECTADOR } : null;
  return needsVerdict || lastThatWatched(turnos) ? { reason: 'verdict-outdated', critico: ESPECTADOR, mudou: [changed] } : null;
}

function standingRefusal(turnos, current, needsVerdict, etapa = 'plano', changed = STAGES[etapa].changed) {
  const onCurrent = turnos.filter((turn) => turn.impressao[etapa] === current);
  if (onCurrent.length === 0) return unjudgedRefusal(turnos, needsVerdict, changed);
  const watched = lastThatWatched(onCurrent);
  return watched?.veredito === 'reprovado' && watched.cedeu !== true
    ? { reason: 'verdict-rejected', critico: ESPECTADOR, motivos: watched.motivos.map(reasonText) }
    : null;
}

function openPointOf(turnos, current, etapa = 'plano') {
  const watched = lastThatWatched(turnos);
  return watched?.cedeu === true && watched.veredito === 'reprovado' && watched.impressao[etapa] === current ? watched.motivos.map(reasonText) : [];
}

export function planoJudgement(found, plano) {
  if (!tem(found.tipo, 'narracao')) return { judged: false };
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

export function previaJudgement(folder, dir) {
  const { record } = readVideoRecord({ dir });
  if (!record || isShort(record)) return { judged: false };
  const { turnos, problem } = readTurns(dir, 'previa');
  if (problem) return { judged: true, refusal: { reason: 'invalid-turns', message: problem }, pontoEmAberto: [] };
  const minute = firstMinuteOf(folder, dir);
  if (!minute) return { judged: false };
  return {
    judged: true,
    refusal: standingRefusal(turnos, minute.resumo, false, 'previa'),
    pontoEmAberto: openPointOf(turnos, minute.resumo, 'previa'),
  };
}

const textOf = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');

const isOwnScript = (reference) => typeof reference?.roteiro === 'string';

const isStretch = (reference) => Number.isInteger(reference?.inicio?.indice) && Number.isInteger(reference?.fim?.indice) && Number.isFinite(reference?.deSeg);

export function shortReferenceOf(dir) {
  const reference = readJson(videoPath(dir, CURTO_REFERENCIA));
  if (!isOwnScript(reference) && !isStretch(reference)) return { reason: 'no-referencia' };
  return { reference, ownScript: isOwnScript(reference) };
}

function curtoSubject(dir) {
  const { reference, ownScript, reason } = shortReferenceOf(dir);
  if (reason) return { reason };
  if (ownScript) return { fingerprint: digestOf(textOf(path.join(dir, ROTEIRO))), changed: 'roteiro' };
  const { inicio, fim, gancho = null } = reference;
  return { fingerprint: digestOf(JSON.stringify({ inicio, fim, gancho })), changed: 'trecho' };
}

export function curtoJudgement(dir, record) {
  const notJudged = { judged: false, pontoEmAberto: [] };
  if (!isShort(record)) return notJudged;
  const { turnos, problem } = readTurns(dir, 'curto');
  if (problem) return { judged: true, refusal: { reason: 'invalid-turns', message: problem }, pontoEmAberto: [] };
  const promised = isText(record.promessa) && isText(record.entrega);
  if (!promised && turnos.length === 0) return notJudged;
  const subject = curtoSubject(dir);
  if (subject.reason) return { judged: true, refusal: { reason: subject.reason }, pontoEmAberto: [] };
  return {
    judged: true,
    refusal: standingRefusal(turnos, subject.fingerprint, promised, 'curto', subject.changed),
    pontoEmAberto: openPointOf(turnos, subject.fingerprint, 'curto'),
  };
}

export function planoToJudge(dir) {
  const file = path.join(dir, PLANO);
  if (!fs.existsSync(file)) return { reason: 'no-plano' };
  const plano = readJson(file);
  return isObject(plano) && Array.isArray(plano.cenas) && plano.cenas.length > 0 ? { plano } : { reason: 'invalid-plano' };
}

function stageStatusRefusal(etapa, status) {
  if (etapa === 'plano') return status === 'Planejamento' ? null : { reason: 'not-planejamento', status };
  if (STAGES[etapa]?.forShort) return isFinished(status) ? { reason: 'finished', status } : null;
  return BUILDING.has(status) ? null : { reason: 'not-building', status };
}

export function unfitRecordForVerdict(record, etapa) {
  const forShort = STAGES[etapa]?.forShort === true;
  if (isShort(record) !== forShort) return { reason: forShort ? 'not-curto' : 'short-video' };
  return stageStatusRefusal(etapa, statusOf(record));
}

export function unfitForVerdict(found, etapa) {
  if (!tem(found.tipo, 'narracao')) return { reason: semRecurso(found.tipo, 'narracao') };
  const { record, refusal } = readVideoRecord(found);
  return refusal ?? unfitRecordForVerdict(record, etapa);
}

function subjectOfPlano(folder, found) {
  const { plano, reason } = planoToJudge(found.dir);
  return reason ? { reason } : { fingerprint: fingerprintOf(plano), limit: plano.cenas.length };
}

function subjectOfPrevia(folder, found) {
  const {
    preview, minute, joined, reason,
  } = currentPreview(folder, found.dir);
  if (reason) return { reason };
  return joined ? { fingerprint: minute.resumo, limit: preview.duracaoSeg } : { reason: 'previa-not-ready' };
}

function subjectOfCurto(folder, found) {
  const { fingerprint, reason } = curtoSubject(found.dir);
  return reason ? { reason } : { fingerprint, limit: SHORT_MAX_SECONDS };
}

const SUBJECTS = { plano: subjectOfPlano, previa: subjectOfPrevia, curto: subjectOfCurto };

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
  ...(input.notas && { notas: input.notas }),
  semAssistir: input.semAssistir,
  custo: input.custo,
  impressao: { [input.etapa]: current },
  ...counts,
  registradoEm: nowOf().toISOString(),
});

function stepAfter(turn, turnos, current, etapa) {
  if (!turn.semAssistir) return nextStep(turn);
  if (standingRefusal(turnos, current, false, etapa)) return 'corrigir';
  return turn.veredito === 'aprovado' ? 'aprovar' : 'seguir';
}

const answerOf = ({ projeto, video }, input, {
  counts, proximo, pontoEmAberto, data, marks,
}) => ({
  recorded: true,
  projeto,
  video,
  critico: ESPECTADOR,
  etapa: input.etapa,
  veredito: input.veredito,
  motivos: input.motivos,
  comentarios: input.comentarios,
  ...marks,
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
  const unfit = unfitForVerdict(found, input.etapa);
  if (unfit) return refusedWith(refuse, unfit);
  const { fingerprint: current, limit, reason } = SUBJECTS[input.etapa](folder, found);
  if (reason) return refuse(reason);
  const outside = outsideProblem(input.motivos, input.etapa, limit);
  if (outside) return refuse('invalid-turn', { message: outside });
  const { turnos, problem } = readTurns(found.dir, input.etapa);
  if (problem) return refuse('invalid-turns', { message: problem });

  const counts = countsOf(input, lastThatWatched(turnos));
  const { data, message } = addTurnToInternalCounters(found.dir, input.custo);
  if (!data) return refuse('invalid-document', { message });
  const turn = turnOf(input, counts, current);
  const all = [...turnos, turn];
  fs.writeFileSync(path.join(found.dir, STAGES[input.etapa].record), `${JSON.stringify({ turnos: all }, null, 2)}\n`);
  return answerOf(found, input, {
    counts, proximo: stepAfter(turn, all, current, input.etapa), pontoEmAberto: openPointOf(all, current, input.etapa), data, marks: marksAnswer(turn, turnos),
  });
}

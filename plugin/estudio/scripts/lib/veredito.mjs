import fs from 'node:fs';
import path from 'node:path';
import { apostaOf } from './aposta.mjs';
import { ESPECTADOR, ETAPA_DA_OPINIAO, registrarDoEspectador } from './espectador.mjs';
import { DOSSIE, ROTEIRO, ROTEIRO_VEREDITOS } from './layout.mjs';
import { CRITICO_DE_ROTEIRO_MAX_REJEICOES, VERIFICADOR_MAX_REJEICOES } from './limites.mjs';
import { marksAnswer, marksProblem, weighedMarks } from './notas-de-retencao.mjs';
import { registrarOpiniaoDoEspectador } from './opiniao-do-espectador.mjs';
import {
  addTurnToInternalCounters, afterTurn, costProblem, digestOf, nextStep,
} from './turnos.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import { pluginVersion } from './versao-do-plugin.mjs';
import { readScript, scriptFingerprint } from './roteiro-de-ficcao.mjs';
import { findVideoOfAnyKind, readVideoRecord } from './video.mjs';
import {
  isObject, nowOf, parseJson, readJson, wholeCount,
} from './valores.mjs';

const CRITICOS = {
  'verificador-de-fatos': { vereditos: ['aprovado', 'reprovado', 'duvidas'], limite: VERIFICADOR_MAX_REJEICOES, cede: false },
  'critico-de-roteiro': {
    vereditos: ['aprovado', 'reprovado'],
    limite: CRITICO_DE_ROTEIRO_MAX_REJEICOES,
    cede: true,
    codigos: ['sem-gancho', 'sem-promessa', 'promessa-nao-paga'],
    daNotas: true,
  },
};
// A story claims no fact, so the script of a Ficção Vídeo has one Crítico. It gets one more failure:
// a line or a scene that breaks a rule she wrote in the Kit, the series or a character's sheet.
const CRITICO_DA_FICCAO = 'critico-de-roteiro';
const CODIGO_DA_FICCAO = 'quebra-de-regra';
const INPUTS = ['critico', 'veredito', 'motivos', 'notas', 'custo'];

function digestOfFile(dir, name) {
  const file = path.join(dir, name);
  return fs.statSync(file, { throwIfNoEntry: false })?.isFile() ? digestOf(fs.readFileSync(file, 'utf8')) : null;
}

function digestOfPromise(dir) {
  const { record } = readVideoRecord({ dir });
  const aposta = record ? apostaOf(record) : null;
  return aposta ? digestOf(JSON.stringify(aposta)) : null;
}

const fingerprintOf = (dir) => ({ roteiro: digestOfFile(dir, ROTEIRO), dossie: digestOfFile(dir, DOSSIE), promessa: digestOfPromise(dir) });

function fictionFingerprintOf(dir) {
  const { script } = readScript(dir);
  return { roteiro: script ? scriptFingerprint(script) : null, dossie: null, promessa: null };
}

const usesFictionCode = ({ veredito, motivos }) => veredito === 'reprovado' && motivos.some((motivo) => motivo.startsWith(`${CODIGO_DA_FICCAO}:`));

function rejectionCodeProblem(critico, kept) {
  const { codigos: own = [] } = CRITICOS[critico];
  const codigos = critico === CRITICO_DA_FICCAO ? [...own, CODIGO_DA_FICCAO] : own;
  const withoutCode = kept.find((motivo) => !codigos.some((codigo) => motivo.startsWith(`${codigo}:`)));
  if (codigos.length === 0 || !withoutCode) return null;
  return `every reason of a rejection of ${critico} starts with the code of its failure and a colon (${codigos.join(', ')}), then the quoted sentence: "${withoutCode}" does not; anything else is a comment, and a comment never rejects`;
}

function notasProblem(critico, notas) {
  if (notas === undefined) return null;
  return CRITICOS[critico].daNotas ? marksProblem(notas) : `${critico} gives no notas`;
}

function readTurn(text) {
  const { value: input, problem: notJson } = parseJson(text);
  if (notJson) return { problem: notJson };
  if (!isObject(input) || !isObject(input.custo)) {
    return { problem: `must be a JSON object with ${INPUTS.join(', ')} (custo is {tokens, segundos})` };
  }
  const unknown = Object.keys(input).find((key) => !INPUTS.includes(key));
  if (unknown) return { problem: `${unknown} is not an input of registrar-veredito (${INPUTS.join(', ')})` };
  const { critico, veredito, motivos = [] } = input;
  if (!Object.hasOwn(CRITICOS, critico)) return { problem: `critico must be one of: ${[...Object.keys(CRITICOS), ESPECTADOR].join(', ')}` };
  const { vereditos } = CRITICOS[critico];
  if (!vereditos.includes(veredito)) return { problem: `veredito of ${critico} must be one of: ${vereditos.join(', ')}` };
  if (!Array.isArray(motivos) || !motivos.every((motivo) => typeof motivo === 'string')) return { problem: 'motivos must be a list of text' };
  const kept = motivos.map((motivo) => motivo.trim()).filter(Boolean);
  if (veredito === 'reprovado' && kept.length === 0) return { problem: 'a rejection needs its reasons (motivos)' };
  const codeProblem = veredito === 'reprovado' ? rejectionCodeProblem(critico, kept) : null;
  if (codeProblem) return { problem: codeProblem };
  if (veredito === 'duvidas' && kept.length === 0) return { problem: 'doubts need their reasons (motivos): what she is asked' };
  const issue = notasProblem(critico, input.notas) ?? costProblem(input.custo);
  if (issue) return { problem: issue };
  const { tokens, segundos } = input.custo;
  return {
    critico, veredito, motivos: kept, ...(input.notas && { notas: weighedMarks(input.notas) }), custo: { tokens, segundos },
  };
}

const isTurn = (turn) => isObject(turn)
  && typeof turn.critico === 'string'
  && typeof turn.veredito === 'string'
  && Array.isArray(turn.motivos)
  && isObject(turn.impressao)
  && typeof turn.impressao.roteiro === 'string'
  && (turn.impressao.dossie === null || typeof turn.impressao.dossie === 'string')
  && wholeCount(turn.rejeicoesSeguidas)
  && typeof turn.escalado === 'boolean';

function readTurns(dir) {
  const file = path.join(dir, ROTEIRO_VEREDITOS);
  if (!fs.existsSync(file)) return { turnos: [] };
  const saved = readJson(file);
  if (!isObject(saved) || !Array.isArray(saved.turnos) || !saved.turnos.every(isTurn)) return { problem: `${ROTEIRO_VEREDITOS} is damaged` };
  return { turnos: saved.turnos };
}

function verdictRefusal(turnos, current, criticos) {
  for (const critico of criticos) {
    const last = turnos.findLast((turn) => turn.critico === critico);
    if (!last) return { reason: 'no-verdict', critico };
    const mudou = ['roteiro', 'dossie', 'promessa'].filter((part) => (last.impressao[part] ?? null) !== current[part]);
    if (mudou.length > 0) return { reason: 'verdict-outdated', critico, mudou };
    if (last.veredito === 'reprovado' && last.cedeu !== true) return { reason: 'verdict-rejected', critico, motivos: last.motivos };
    if (last.veredito === 'duvidas') return { reason: 'verdict-doubts', critico, motivos: last.motivos };
  }
  return null;
}

const openPointReasonsOf = (turn) => (turn?.cedeu === true && turn.veredito === 'reprovado' ? turn.motivos : []);

function judgementOf(dir, current, criticos) {
  const { turnos, problem } = readTurns(dir);
  if (problem) return { refusal: { reason: 'invalid-turns', message: problem }, pontoEmAberto: [] };
  return {
    refusal: verdictRefusal(turnos, current, criticos),
    pontoEmAberto: criticos.flatMap((critico) => openPointReasonsOf(turnos.findLast((turn) => turn.critico === critico))),
  };
}

export const scriptJudgement = (dir) => judgementOf(dir, fingerprintOf(dir), Object.keys(CRITICOS));

export const fictionJudgement = (dir) => judgementOf(dir, fictionFingerprintOf(dir), [CRITICO_DA_FICCAO]);

export function registrarVeredito(folder, projetoNome, videoNome, turnText) {
  const { critico, etapa } = parseJson(turnText).value ?? {};
  if (critico === ESPECTADOR) {
    return (etapa === ETAPA_DA_OPINIAO ? registrarOpiniaoDoEspectador : registrarDoEspectador)(folder, projetoNome, videoNome, turnText);
  }
  const input = readTurn(turnText);
  if (input.problem) return { recorded: false, reason: 'invalid-turn', message: input.problem };
  const {
    projeto, video, dir, tipo, refusal,
  } = findVideoOfAnyKind(folder, projetoNome, videoNome);
  if (refusal) return { recorded: false, ...refusal };
  const isFiction = tem(tipo, 'historia');
  if (!isFiction && !tem(tipo, 'dossie')) return { recorded: false, reason: semRecurso(tipo, 'dossie'), projeto, video };
  if (isFiction && input.critico !== CRITICO_DA_FICCAO) return { recorded: false, reason: 'not-for-ficcao', projeto, video, critico: input.critico };
  if (!isFiction && usesFictionCode(input)) return { recorded: false, reason: 'invalid-turn', message: `${CODIGO_DA_FICCAO} is a failure of a Ficção script only` };
  const impressao = isFiction ? fictionFingerprintOf(dir) : fingerprintOf(dir);
  if (impressao.roteiro === null) return { recorded: false, reason: 'no-roteiro', projeto, video };
  if (!isFiction && impressao.dossie === null) return { recorded: false, reason: 'no-dossie', projeto, video };
  const { turnos, problem } = readTurns(dir);
  if (problem) return { recorded: false, reason: 'invalid-turns', projeto, video, message: problem };

  const previous = turnos.findLast((turn) => turn.critico === input.critico);
  const { limite, cede } = CRITICOS[input.critico];
  const { rejeicoesSeguidas, escalado, cedeu } = afterTurn(previous, { rejeitado: input.veredito === 'reprovado', limite, cede });
  const record = {
    critico: input.critico,
    veredito: input.veredito,
    motivos: input.motivos,
    ...(input.notas && { notas: input.notas }),
    custo: input.custo,
    impressao,
    rejeicoesSeguidas,
    escalado,
    cedeu,
    registradoEm: nowOf().toISOString(),
    versaoDoPlugin: pluginVersion(),
  };
  const { data, message } = addTurnToInternalCounters(dir, input.custo);
  if (!data) return { recorded: false, reason: 'invalid-document', projeto, video, message };
  fs.writeFileSync(path.join(dir, ROTEIRO_VEREDITOS), `${JSON.stringify({ turnos: [...turnos, record] }, null, 2)}\n`);
  return {
    recorded: true,
    projeto,
    video,
    critico: input.critico,
    veredito: input.veredito,
    motivos: input.motivos,
    ...marksAnswer(record, turnos.filter((turn) => turn.critico === input.critico)),
    rejeicoesSeguidas,
    escalado,
    cedeu,
    pontoEmAberto: openPointReasonsOf(record),
    proximo: nextStep(record),
    status: data.status,
    gate: data.gate ?? null,
    turnosInternos: data.turnosInternos,
    tokensInternos: data.tokensInternos,
    segundosInternos: data.segundosInternos,
  };
}

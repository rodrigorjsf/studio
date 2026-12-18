import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { apostaOf } from './aposta.mjs';
import { nfc } from './estado.mjs';
import { DOSSIE, ROTEIRO, ROTEIRO_VEREDITOS } from './layout.mjs';
import { CRITICO_DE_ROTEIRO_MAX_REJEICOES, VERIFICADOR_MAX_REJEICOES } from './limites.mjs';
import { pluginVersion } from './versao-do-plugin.mjs';
import { findVideo, readVideoRecord, updateVideoRecord } from './video.mjs';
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
  },
};
const INPUTS = ['critico', 'veredito', 'motivos', 'custo'];

const digestOf = (text) => crypto.createHash('sha256').update(nfc(text).replace(/\r\n/g, '\n')).digest('hex');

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

function rejectionCodeProblem(critico, kept) {
  const { codigos = [] } = CRITICOS[critico];
  const withoutCode = kept.find((motivo) => !codigos.some((codigo) => motivo.startsWith(`${codigo}:`)));
  if (codigos.length === 0 || !withoutCode) return null;
  return `every reason of a rejection of ${critico} starts with the code of its failure and a colon (${codigos.join(', ')}), then the quoted sentence: "${withoutCode}" does not; anything else is a comment, and a comment never rejects`;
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
  if (!Object.hasOwn(CRITICOS, critico)) return { problem: `critico must be one of: ${Object.keys(CRITICOS).join(', ')}` };
  const { vereditos } = CRITICOS[critico];
  if (!vereditos.includes(veredito)) return { problem: `veredito of ${critico} must be one of: ${vereditos.join(', ')}` };
  if (!Array.isArray(motivos) || !motivos.every((motivo) => typeof motivo === 'string')) return { problem: 'motivos must be a list of text' };
  const kept = motivos.map((motivo) => motivo.trim()).filter(Boolean);
  if (veredito === 'reprovado' && kept.length === 0) return { problem: 'a rejection needs its reasons (motivos)' };
  const codeProblem = veredito === 'reprovado' ? rejectionCodeProblem(critico, kept) : null;
  if (codeProblem) return { problem: codeProblem };
  if (veredito === 'duvidas' && kept.length === 0) return { problem: 'doubts need their reasons (motivos): what she is asked' };
  const { tokens, segundos } = input.custo;
  if (!wholeCount(tokens) || !wholeCount(segundos)) return { problem: 'custo.tokens and custo.segundos must be whole numbers, 0 or more' };
  return { critico, veredito, motivos: kept, custo: { tokens, segundos } };
}

const isTurn = (turn) => isObject(turn)
  && typeof turn.critico === 'string'
  && typeof turn.veredito === 'string'
  && Array.isArray(turn.motivos)
  && isObject(turn.impressao)
  && typeof turn.impressao.roteiro === 'string'
  && typeof turn.impressao.dossie === 'string'
  && wholeCount(turn.rejeicoesSeguidas)
  && typeof turn.escalado === 'boolean';

function readTurns(dir) {
  const file = path.join(dir, ROTEIRO_VEREDITOS);
  if (!fs.existsSync(file)) return { turnos: [] };
  const saved = readJson(file);
  if (!isObject(saved) || !Array.isArray(saved.turnos) || !saved.turnos.every(isTurn)) return { problem: `${ROTEIRO_VEREDITOS} is damaged` };
  return { turnos: saved.turnos };
}

function verdictRefusal(dir, turnos) {
  const current = fingerprintOf(dir);
  for (const critico of Object.keys(CRITICOS)) {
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

export function scriptJudgement(dir) {
  const { turnos, problem } = readTurns(dir);
  if (problem) return { refusal: { reason: 'invalid-turns', message: problem }, pontoEmAberto: [] };
  return {
    refusal: verdictRefusal(dir, turnos),
    pontoEmAberto: Object.keys(CRITICOS).flatMap((critico) => openPointReasonsOf(turnos.findLast((turn) => turn.critico === critico))),
  };
}

function nextStep({ veredito, escalado, cedeu }) {
  if (veredito === 'aprovado') return 'aprovar';
  if (veredito === 'duvidas') return 'responder';
  if (cedeu) return 'seguir';
  return escalado ? 'escalar' : 'corrigir';
}

export function registrarVeredito(folder, projetoNome, videoNome, turnText) {
  const input = readTurn(turnText);
  if (input.problem) return { recorded: false, reason: 'invalid-turn', message: input.problem };
  const {
    projeto, video, dir, tipo, refusal,
  } = findVideo(folder, projetoNome, videoNome);
  if (refusal) return { recorded: false, ...refusal };
  if (tipo !== 'narrado') return { recorded: false, reason: 'not-narrado', projeto, video };
  const impressao = fingerprintOf(dir);
  if (impressao.roteiro === null) return { recorded: false, reason: 'no-roteiro', projeto, video };
  if (impressao.dossie === null) return { recorded: false, reason: 'no-dossie', projeto, video };
  const { turnos, problem } = readTurns(dir);
  if (problem) return { recorded: false, reason: 'invalid-turns', projeto, video, message: problem };

  const previous = turnos.findLast((turn) => turn.critico === input.critico);
  const rejeitado = input.veredito === 'reprovado';
  const rejeicoesSeguidas = rejeitado ? (previous && !previous.escalado ? previous.rejeicoesSeguidas : 0) + 1 : 0;
  const { limite, cede } = CRITICOS[input.critico];
  const atLimit = rejeitado && rejeicoesSeguidas >= limite;
  const escalado = atLimit && !cede;
  const cedeu = cede && (previous?.cedeu === true || atLimit);
  const record = {
    critico: input.critico,
    veredito: input.veredito,
    motivos: input.motivos,
    custo: input.custo,
    impressao,
    rejeicoesSeguidas,
    escalado,
    cedeu,
    registradoEm: nowOf().toISOString(),
    versaoDoPlugin: pluginVersion(),
  };
  const { data, message } = updateVideoRecord(dir, (current) => {
    current.turnosInternos = (current.turnosInternos ?? 0) + 1;
    current.tokensInternos = (current.tokensInternos ?? 0) + input.custo.tokens;
    current.segundosInternos = (current.segundosInternos ?? 0) + input.custo.segundos;
  });
  if (!data) return { recorded: false, reason: 'invalid-document', projeto, video, message };
  fs.writeFileSync(path.join(dir, ROTEIRO_VEREDITOS), `${JSON.stringify({ turnos: [...turnos, record] }, null, 2)}\n`);
  return {
    recorded: true,
    projeto,
    video,
    critico: input.critico,
    veredito: input.veredito,
    motivos: input.motivos,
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

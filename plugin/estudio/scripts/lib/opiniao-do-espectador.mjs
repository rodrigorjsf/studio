import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import {
  CODIGOS_DO_ESPECTADOR, ESPECTADOR, ETAPA_DA_OPINIAO, OPINION_PLACE, placedProblem, planoToJudge, secondProblemOf, secondsOutsideProblem, unfitForVerdict,
} from './espectador.mjs';
import { nfc, versions } from './estado.mjs';
import {
  OPINIAO_DO_ESPECTADOR, REVISAO, VERSION_NAME, matches,
} from './layout.mjs';
import { lockOf } from './narracao-estagio.mjs';
import { locateRender, rendersIn } from './pacote.mjs';
import { addCostToInternalCounters, costProblem } from './turnos.mjs';
import {
  isObject, isText, nowOf, parseJson, readJson, wholeCount,
} from './valores.mjs';
import { findVideo } from './video.mjs';

const SCHEMA_VERSION = 1;
const SECONDS_PER_MINUTE = 60;
const INPUTS = ['render', 'pontos', 'comentarios', 'semAssistir', 'custo'];
const POINT_PARTS = ['codigo', OPINION_PLACE, 'motivo'];
const POINT = { noun: 'point', place: OPINION_PLACE, placeProblem: secondProblemOf('Vídeo', 'point') };
export const RENDER_OF_A_VERSION = 'render must be an MP4 in a version folder of the Vídeo, such as revisao/v01/render.mp4';

const recordFileOf = (dir, versao) => path.join(dir, REVISAO, versao, OPINIAO_DO_ESPECTADOR);

export function versionOf(relative) {
  const [folder, versao, name, ...rest] = relative.split('/');
  const isRender = typeof name === 'string' && rest.length === 0 && name.toLowerCase().endsWith('.mp4');
  return folder === REVISAO && matches(VERSION_NAME, versao) && isRender ? versao : null;
}

export function locateVersionRender(dir, render) {
  const located = locateRender(dir, render);
  if (located.reason) return located;
  const relative = nfc(located.relative);
  const versao = versionOf(relative);
  return versao ? { file: located.file, relative, versao } : { reason: 'not-a-version-render', file: located.file };
}

export function judgedRender(dir) {
  const { plano, reason } = planoToJudge(dir);
  if (reason) return { reason };
  const lock = lockOf(dir);
  return lock ? { plano, duracaoSeg: lock.duracaoSeg } : { reason: 'narracao-not-locked' };
}

export const momentOf = (segundo) => `${Math.floor(segundo / SECONDS_PER_MINUTE)}:${String(segundo % SECONDS_PER_MINUTE).padStart(2, '0')}`;

const sceneAt = (cenas, segundo) => Math.max(cenas.findLastIndex(({ inicio }) => inicio <= segundo), 0) + 1;

export function pointsShapeProblem(pontos) {
  if (!Array.isArray(pontos)) return `pontos must be a list of points {${POINT_PARTS.join(', ')}}: an empty list when no viewer would leave`;
  return pontos.map((point, index) => placedProblem(point, `pontos[${index}]`, POINT)).find(Boolean) ?? null;
}

export const pointsOutsideProblem = (pontos, length) => secondsOutsideProblem(pontos, 'Vídeo', length);

function readTurn(text) {
  const { value: input, problem: notJson } = parseJson(text);
  if (notJson) return { problem: notJson };
  if (!isObject(input)) return { problem: `must be a JSON object with ${INPUTS.join(', ')}` };
  const unknown = Object.keys(input).find((key) => ![...INPUTS, 'critico', 'etapa'].includes(key));
  if (unknown) return { problem: `${unknown} is not an input of the opinion on a render (${INPUTS.join(', ')})` };
  const {
    render, pontos, comentarios = [], semAssistir = false, custo,
  } = input;
  if (!isText(render)) return { problem: 'render must be the path of the version\'s render inside the Vídeo folder, such as revisao/v01/render.mp4' };
  const pointsIssue = pointsShapeProblem(pontos);
  if (pointsIssue) return { problem: pointsIssue };
  if (typeof semAssistir !== 'boolean') return { problem: 'semAssistir must be true or false' };
  if (!Array.isArray(comentarios) || !comentarios.every(isText)) return { problem: 'comentarios must be a list of text' };
  const costIssue = costProblem(custo);
  if (costIssue) return { problem: costIssue };
  return {
    render: render.trim(),
    pontos: pontos.map(({ codigo, segundo, motivo }) => ({ codigo, segundo, motivo: motivo.trim() })).sort((first, second) => first.segundo - second.segundo),
    comentarios: comentarios.map((comment) => comment.trim()),
    semAssistir,
    custo: { tokens: custo.tokens, segundos: custo.segundos },
  };
}

const isPoint = (point) => isObject(point)
  && CODIGOS_DO_ESPECTADOR.includes(point.codigo)
  && wholeCount(point.segundo)
  && Number.isInteger(point.cena) && point.cena >= 1
  && isText(point.motivo);

const isOpinion = (opinion) => isObject(opinion)
  && typeof opinion.render === 'string'
  && typeof opinion.sha256 === 'string'
  && typeof opinion.registradoEm === 'string'
  && typeof opinion.semAssistir === 'boolean'
  && Array.isArray(opinion.pontos) && opinion.pontos.every(isPoint)
  && Array.isArray(opinion.comentarios) && opinion.comentarios.every(isText);

function readRecord(dir, versao) {
  const file = recordFileOf(dir, versao);
  if (!fs.existsSync(file)) return { opinioes: [] };
  const saved = readJson(file);
  const wellFormed = isObject(saved) && saved.schemaVersion === SCHEMA_VERSION && Array.isArray(saved.opinioes) && saved.opinioes.every(isOpinion);
  return wellFormed ? { opinioes: saved.opinioes } : { opinioes: [], problem: `${REVISAO}/${versao}/${OPINIAO_DO_ESPECTADOR} is damaged` };
}

function opinionOf(dir, renderRelative) {
  const recorded = versions(dir).flatMap((versao) => readRecord(dir, versao).opinioes.map((opinion) => ({ ...opinion, versao })));
  if (recorded.length === 0) return null;
  const sha256 = sha256Of(path.join(dir, ...renderRelative.split('/')));
  const ofThisBytes = recorded.filter((opinion) => opinion.sha256 === sha256);
  const own = ofThisBytes.find(({ render }) => render === renderRelative);
  const [latest] = [...ofThisBytes].sort((first, second) => second.registradoEm.localeCompare(first.registradoEm) || first.render.localeCompare(second.render));
  return own ?? latest ?? null;
}

export function currentOpinion(dir, renderRelative) {
  const found = opinionOf(dir, renderRelative);
  if (!found) return null;
  const { versao, ...opinion } = found;
  return { ...opinion, herdadaDe: versao === versionOf(renderRelative) ? null : versao };
}

export function shownOpinions(dir, versao) {
  const folderRelative = `${REVISAO}/${versao}`;
  return rendersIn(dir, folderRelative).flatMap((name) => {
    const found = currentOpinion(dir, `${folderRelative}/${name}`);
    if (!found) return [];
    return [{
      arquivo: name,
      semAssistir: found.semAssistir,
      herdadaDe: found.herdadaDe,
      pontos: found.pontos.map(({ codigo, segundo, cena, motivo }) => ({
        codigo, segundo, momento: momentOf(segundo), cena, motivo,
      })),
      comentarios: found.comentarios,
    }];
  });
}

const opinionFrom = (input, located, judged) => ({
  render: located.relative,
  sha256: sha256Of(located.file),
  duracaoSeg: judged.duracaoSeg,
  semAssistir: input.semAssistir,
  pontos: input.pontos.map(({ codigo, segundo, motivo }) => ({
    codigo, segundo, cena: sceneAt(judged.plano.cenas, segundo), motivo,
  })),
  comentarios: input.comentarios,
  custo: input.custo,
  registradoEm: nowOf().toISOString(),
});

const answerOf = (found, versao, opinion, data) => ({
  recorded: true,
  projeto: found.projeto,
  video: found.video,
  critico: ESPECTADOR,
  etapa: ETAPA_DA_OPINIAO,
  versao,
  render: opinion.render,
  semAssistir: opinion.semAssistir,
  pontos: opinion.pontos,
  comentarios: opinion.comentarios,
  proximo: 'abrir-revisao',
  status: data.status,
  gate: data.gate ?? null,
  turnosInternos: data.turnosInternos,
  tokensInternos: data.tokensInternos,
  segundosInternos: data.segundosInternos,
});

export function registrarOpiniaoDoEspectador(folder, projetoNome, videoNome, turnText) {
  const input = readTurn(turnText);
  if (input.problem) return { recorded: false, reason: 'invalid-turn', message: input.problem };
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { recorded: false, ...found.refusal };
  const refuse = (reason, extra = {}) => ({
    recorded: false, reason, projeto: found.projeto, video: found.video, ...extra,
  });
  const unfit = unfitForVerdict(found, ETAPA_DA_OPINIAO);
  if (unfit) {
    const { reason, ...extra } = unfit;
    return refuse(reason, extra);
  }
  const located = locateVersionRender(found.dir, input.render);
  if (located.reason === 'not-a-version-render') return refuse('invalid-turn', { message: RENDER_OF_A_VERSION });
  if (located.reason) return refuse(located.reason, { render: located.file });
  const judged = judgedRender(found.dir);
  if (judged.reason) return refuse(judged.reason);
  const outside = pointsOutsideProblem(input.pontos, judged.duracaoSeg);
  if (outside) return refuse('invalid-turn', { message: outside });
  const { opinioes, problem } = readRecord(found.dir, located.versao);
  if (problem) return refuse('invalid-turns', { message: problem });

  const { data, message } = addCostToInternalCounters(found.dir, input.custo);
  if (!data) return refuse('invalid-document', { message });
  const opinion = opinionFrom(input, located, judged);
  const opinionsToWrite = [...opinioes.filter((own) => own.render !== opinion.render), opinion];
  fs.writeFileSync(recordFileOf(found.dir, located.versao), `${JSON.stringify({ schemaVersion: SCHEMA_VERSION, opinioes: opinionsToWrite }, null, 2)}\n`);
  return answerOf(found, located.versao, opinion, data);
}

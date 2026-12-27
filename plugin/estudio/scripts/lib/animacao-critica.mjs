// `registrar-critica-3d`: keeps what the Crítico de 3D said of a draft or of a clip with the file it
// watched, and answers what comes next for each shot.
import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { standingOfShot } from './animacao-andamento.mjs';
import { animationShot, animationStage } from './animacao-cena.mjs';
import { measuredAgain } from './animacao-numeros.mjs';
import { learnRefused } from './animacao-padroes.mjs';
import { isAnimation } from './animacao-plano.mjs';
import {
  measuredProblem, POINT_NUMBERS, pointNumbersProblem, withHighlight, withReading,
} from './animacao-pontos.mjs';
import {
  addToRegistro, earlierPointsOf, ETAPA_CLIPE, CODES_OF_LOOK, ETAPAS, FRACO, GRAVE, looksOf, progressOf, ETAPA_RASCUNHO, readRegistro,
} from './animacao-rodadas.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { addCostToInternalCounters, costProblem } from './turnos.mjs';
import {
  isNonNegativeNumber, isObject, isText, nowOf, parseJsonObject,
} from './valores.mjs';

const FIELDS = ['etapa', 'olhar', 'veredito', 'arquivos', 'pontos', 'naoConferido', 'custo'];
const POINT_FIELDS = ['cena', 'segundo', 'codigo', 'peso', 'onde', 'ponto', ...POINT_NUMBERS];
const CODES = Object.values(CODES_OF_LOOK).flat();

const LISTS = { [ETAPA_RASCUNHO]: 'rascunhos', [ETAPA_CLIPE]: 'animacoes' };

// The path of a file as the registry has it, from the Vídeo folder, however the Crítico wrote it.
const insideVideo = (dir, file) => path.relative(dir, path.resolve(dir, file)).split(path.sep).join('/');

// The drawing of `etapa` that `file` is, untouched since it was made, or undefined.
const drawingAt = (dir, registro, etapa, file) => registro[LISTS[etapa]].findLast((entry) => (
  entry.arquivo === insideVideo(dir, file) && fs.existsSync(videoPath(dir, entry.arquivo)) && sha256Of(videoPath(dir, entry.arquivo)) === entry.sha256));

const lastFileOf = (registro, shot, etapa) => progressOf(registro, shot)[etapa === ETAPA_RASCUNHO ? 'rascunhos' : 'clips'].at(-1)?.arquivo;

function pointProblem(point, cenas) {
  if (!isObject(point) || !cenas.includes(point.cena) || !isText(point.ponto)) return 'pontos must list each defect with its cena (the shot of one of arquivos), codigo, peso and ponto';
  if (!CODES.includes(point.codigo)) return `the codigo of a point must be one of: ${CODES.join(', ')}`;
  if (![GRAVE, FRACO].includes(point.peso)) return `the peso of a point must be ${GRAVE} (a viewer would notice it, or it says something false) or ${FRACO} (only a professional would)`;
  if (point.segundo !== undefined && !isNonNegativeNumber(point.segundo)) return 'segundo must be a second of the shot, 0 or more';
  if (point.onde !== undefined && !isText(point.onde)) return 'onde must say, in words, where in the picture the defect is';
  const unknown = Object.keys(point).find((key) => !POINT_FIELDS.includes(key));
  if (unknown) return `${unknown} is not a field of a point (${POINT_FIELDS.join(', ')})`;
  const wrong = pointNumbersProblem(point, point.peso === GRAVE);
  return wrong && `cena ${point.cena}, ${point.codigo}: ${wrong}`;
}

function againstTheMeasures(point, drawing, { document, registro, olhar }) {
  const progress = progressOf(registro, { ...document.cenas[point.cena - 1], cena: point.cena });
  return measuredProblem(point, { medidas: drawing.medidas, before: earlierPointsOf(progress, drawing, olhar) }, point.peso === GRAVE);
}

// What is wrong with the JSON of the judgement, or null.
function critiqueProblem({
  etapa, olhar, veredito, arquivos, pontos, naoConferido, custo,
}, { dir, document, registro }) {
  if (!ETAPAS.includes(etapa)) return `etapa must be one of: ${ETAPAS.join(', ')}`;
  if (!Object.hasOwn(CODES_OF_LOOK, olhar)) return `olhar must be one of: ${Object.keys(CODES_OF_LOOK).join(', ')}`;
  if (!Array.isArray(arquivos) || arquivos.length === 0 || !arquivos.every(isText)) return 'arquivos must list the files that were judged, as andamento-das-animacoes names them';
  const drawings = arquivos.map((file) => drawingAt(dir, registro, etapa, file));
  const unknown = arquivos.find((_, index) => !isAnimation(document.cenas[(drawings[index]?.cena ?? 0) - 1]));
  if (unknown !== undefined) return `${unknown} is not a ${etapa} that animar drew for a shot of this Plano, or it changed since`;
  const cenas = drawings.map(({ cena }) => cena);
  if (new Set(cenas).size !== cenas.length) return 'arquivos must have one file for each shot';
  const otherLook = cenas.find((cena) => !looksOf(document.cenas[cena - 1].nivel).includes(olhar));
  if (otherLook !== undefined) return `cena ${otherLook} is ${document.cenas[otherLook - 1].nivel}: it is judged with ${looksOf(document.cenas[otherLook - 1].nivel).join(', ')}`;
  if (!Array.isArray(pontos)) return 'pontos must be a list, empty when there is no defect';
  const wrong = pontos.map((point) => pointProblem(point, cenas)).find(Boolean)
    ?? pontos.map((point) => againstTheMeasures(point, drawings.find(({ cena }) => cena === point.cena), { document, registro, olhar })).find(Boolean);
  if (wrong) return wrong;
  const expected = pontos.some(({ peso }) => peso === GRAVE) ? 'reprovado' : 'aprovado';
  if (veredito !== expected) return `veredito must be ${expected}: a shot is reprovado when a point weighs ${GRAVE}, and aprovado when none does`;
  if (!Array.isArray(naoConferido) || !naoConferido.every(isText)) return 'naoConferido must list, in words, what the judgement could not check';
  return custo === undefined ? null : costProblem(custo);
}

// A judgement that is well written and comes too late: of a file drawn again since, or said twice.
function lateRefusal({ etapa, olhar }, drawings, { document, registro }) {
  for (const {
    cena, arquivo, sha256, execucao,
  } of drawings) {
    const ultimo = lastFileOf(registro, { ...document.cenas[cena - 1], cena }, etapa);
    if (ultimo !== arquivo) return { reason: 'not-the-last-file', cena, arquivo, ultimo: ultimo ?? null, message: `${arquivo} is not the last ${etapa} of cena ${cena}, so what was said of it holds no more: do what andamento-das-animacoes says` };
    if (registro.criticas.some((said) => said.olhar === olhar && said.cenas.some((judged) => judged.sha256 === sha256 && judged.execucao === execucao))) {
      return { reason: 'already-judged', cena, arquivo, message: `the look ${olhar} already judged ${arquivo}, and its first answer stands: do what andamento-das-animacoes says` };
    }
  }
  return null;
}

export function registrarCritica3d(folder, projetoNome, videoNome, critiqueText) {
  const stage = animationStage(folder, projetoNome, videoNome);
  if (stage.refusal) return { recorded: false, ...stage.refusal };
  const { projeto, video, dir } = stage;
  const refuse = (refusal) => ({ recorded: false, projeto, video, ...refusal });
  const refuseText = (message) => refuse({ reason: 'invalid-critique', message });
  const { value, problem } = parseJsonObject(critiqueText, FIELDS.join(', '));
  if (problem) return refuseText(problem);
  const unknown = Object.keys(value).find((key) => !FIELDS.includes(key));
  if (unknown) return refuseText(`${unknown} is not a field of the judgement (${FIELDS.join(', ')})`);
  const registro = readRegistro(dir);
  if (registro.refusal) return refuse(registro.refusal);
  const critique = { naoConferido: [], ...value };
  const judged = { ...stage, registro };
  const wrong = critiqueProblem(critique, judged);
  if (wrong) return refuseText(wrong);
  const {
    etapa, olhar, veredito, arquivos, pontos, naoConferido, custo,
  } = critique;
  const drawings = arquivos.map((file) => drawingAt(dir, registro, etapa, file));
  const late = lateRefusal(critique, drawings, judged);
  if (late) return refuse(late);
  addToRegistro(dir, 'criticas', {
    etapa,
    olhar,
    veredito,
    cenas: drawings.map(({
      cena, arquivo, sha256, execucao,
    }) => ({
      cena, arquivo, sha256, execucao,
    })),
    pontos: pontos.map((point) => withHighlight(point, drawings.find(({ cena }) => cena === point.cena).medidas)),
    naoConferido,
    ...(custo && { custo }),
    em: nowOf().toISOString(),
  });
  if (custo) addCostToInternalCounters(dir, custo);
  for (const drawing of drawings) {
    const { cena, arquivo, medidas } = drawing;
    const graves = pontos.filter((point) => point.cena === cena && point.peso === GRAVE).map((point) => withReading(point, medidas));
    learnRefused(dir, measuredAgain(dir, animationShot(stage, cena), drawing).contexto, graves, { video, cena, versao: arquivo });
  }
  const updated = readRegistro(dir);
  return {
    recorded: true, projeto, video, etapa, olhar, veredito, proximosPassos: drawings.map(({ cena }) => ({ cena, ...standingOfShot(stage, updated, cena).passo })),
  };
}

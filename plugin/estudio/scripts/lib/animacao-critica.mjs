// `registrar-critica-3d`: keeps what the Crítico de 3D said of a draft or of a clip with the file it
// watched, and answers what comes next for each shot.
import { standingOfShot } from './animacao-andamento.mjs';
import { animationStage } from './animacao-cena.mjs';
import { isAnimation } from './animacao-plano.mjs';
import {
  addToRegistro, CODES_OF_LOOK, ETAPAS, FRACO, GRAVE, looksOf, progressOf, RASCUNHO, readRegistro,
} from './animacao-rodadas.mjs';
import { addCostToInternalCounters, costProblem } from './turnos.mjs';
import {
  isNonNegativeNumber, isObject, isText, nowOf, parseJsonObject,
} from './valores.mjs';

const FIELDS = ['etapa', 'olhar', 'veredito', 'cenas', 'pontos', 'naoConferido', 'custo'];
const CODES = Object.values(CODES_OF_LOOK).flat();

const latestFile = (registro, shot, etapa) => progressOf(registro, shot)[etapa === RASCUNHO ? 'rascunhos' : 'clips'].at(-1);

function pointProblem(point, cenas) {
  if (!isObject(point) || !cenas.includes(point.cena) || !isText(point.ponto)) return 'pontos must list each defect with its cena (one of cenas), codigo, peso and ponto';
  if (!CODES.includes(point.codigo)) return `the codigo of a point must be one of: ${CODES.join(', ')}`;
  if (![GRAVE, FRACO].includes(point.peso)) return `the peso of a point must be ${GRAVE} (a viewer would notice it, or it says something false) or ${FRACO} (only a professional would)`;
  if (point.segundo !== undefined && !isNonNegativeNumber(point.segundo)) return 'segundo must be a second of the shot, 0 or more';
  return point.onde === undefined || isText(point.onde) ? null : 'onde must say, in words, where in the picture the defect is';
}

function critiqueProblem({
  etapa, olhar, veredito, cenas, pontos, naoConferido, custo,
}, planned, registro) {
  if (!ETAPAS.includes(etapa)) return `etapa must be one of: ${ETAPAS.join(', ')}`;
  if (!Object.hasOwn(CODES_OF_LOOK, olhar)) return `olhar must be one of: ${Object.keys(CODES_OF_LOOK).join(', ')}`;
  if (!Array.isArray(cenas) || cenas.length === 0 || new Set(cenas).size !== cenas.length) return 'cenas must list the shots that were judged, each once';
  const unknown = cenas.find((cena) => !isAnimation(planned[cena - 1]) || !latestFile(registro, { ...planned[cena - 1], cena }, etapa));
  if (unknown !== undefined) return `cena ${unknown} has no ${etapa} to judge`;
  const otherLook = cenas.find((cena) => !looksOf(planned[cena - 1].nivel).includes(olhar));
  if (otherLook !== undefined) return `cena ${otherLook} is ${planned[otherLook - 1].nivel}: it is judged with ${looksOf(planned[otherLook - 1].nivel).join(', ')}`;
  if (!Array.isArray(pontos)) return 'pontos must be a list, empty when there is no defect';
  const wrong = pontos.map((point) => pointProblem(point, cenas)).find(Boolean);
  if (wrong) return wrong;
  const expected = pontos.some(({ peso }) => peso === GRAVE) ? 'reprovado' : 'aprovado';
  if (veredito !== expected) return `veredito must be ${expected}: a shot is reprovado when a point weighs ${GRAVE}, and aprovado when none does`;
  if (!Array.isArray(naoConferido) || !naoConferido.every(isText)) return 'naoConferido must list, in words, what the judgement could not check';
  return custo === undefined ? null : costProblem(custo);
}

export function registrarCritica3d(folder, projetoNome, videoNome, critiqueText) {
  const stage = animationStage(folder, projetoNome, videoNome);
  if (stage.refusal) return { recorded: false, ...stage.refusal };
  const { projeto, video, dir, document } = stage;
  const refuse = (message) => ({
    recorded: false, projeto, video, reason: 'invalid-critique', message,
  });
  const { value, problem } = parseJsonObject(critiqueText, FIELDS.join(', '));
  if (problem) return refuse(problem);
  const unknown = Object.keys(value).find((key) => !FIELDS.includes(key));
  if (unknown) return refuse(`${unknown} is not a field of the judgement (${FIELDS.join(', ')})`);
  const critique = { naoConferido: [], ...value };
  const registro = readRegistro(dir);
  const wrong = critiqueProblem(critique, document.cenas, registro);
  if (wrong) return refuse(wrong);
  const {
    etapa, olhar, veredito, cenas, pontos, naoConferido, custo,
  } = critique;
  const shots = cenas.map((cena) => ({ ...document.cenas[cena - 1], cena }));
  addToRegistro(dir, 'criticas', {
    etapa,
    olhar,
    veredito,
    cenas: shots.map((shot) => {
      const { arquivo, sha256, execucao } = latestFile(registro, shot, etapa);
      return {
        cena: shot.cena, arquivo, sha256, execucao,
      };
    }),
    pontos,
    naoConferido,
    em: nowOf().toISOString(),
  });
  if (custo) addCostToInternalCounters(dir, custo);
  const updated = readRegistro(dir);
  return {
    recorded: true, projeto, video, etapa, olhar, veredito, proximosPassos: cenas.map((cena) => ({ cena, ...standingOfShot(stage, updated, cena).passo })),
  };
}

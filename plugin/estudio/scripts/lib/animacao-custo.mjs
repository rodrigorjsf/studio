// What the 3D shots of a Vídeo cost (ADR 0036): each drawing, judgement and run of the Animador 3D is kept
// with its time or its tokens, so what made a shot slow is read from the registry instead of guessed.
import { animationStage } from './animacao-cena.mjs';
import { isAnimation } from './animacao-plano.mjs';
import { addToRegistro, progressOf, readRegistro } from './animacao-rodadas.mjs';
import { costProblem } from './turnos.mjs';
import { isPositiveCount, nowOf, parseJsonObject } from './valores.mjs';

const FIELDS = ['cenas', 'custo'];

const totalOf = (list, valueOf) => Math.round(list.reduce((total, entry) => total + (valueOf(entry) ?? 0), 0));
const renderSeconds = (list) => totalOf(list, ({ segundosDeRender }) => segundosDeRender);
const costOf = (list) => ({ tokens: totalOf(list, ({ custo }) => custo?.tokens), segundos: totalOf(list, ({ custo }) => custo?.segundos) });

export const spentOn = ({
  provas, ensaios, rascunhos, animacoes, trabalhos, criticas,
}) => ({
  segundosDeRender: {
    provas: renderSeconds(provas), ensaios: renderSeconds(ensaios), rascunhos: renderSeconds(rascunhos), clipes: renderSeconds(animacoes),
  },
  animador: costOf(trabalhos),
  criticos: costOf(criticas),
});

function lastDrawingOf(registro, shot) {
  const { rascunhos, clips } = progressOf(registro, shot);
  return [...rascunhos, ...clips].sort((one, other) => String(one.feitaEm).localeCompare(String(other.feitaEm))).at(-1)?.arquivo ?? null;
}

// `registrar-animador-3d`: what one run of the Animador 3D cost, beside the last thing it drew.
export function registrarAnimador3d(folder, projetoNome, videoNome, text) {
  const stage = animationStage(folder, projetoNome, videoNome);
  if (stage.refusal) return { recorded: false, ...stage.refusal };
  const {
    projeto, video, dir, document,
  } = stage;
  const refuse = (refusal) => ({ recorded: false, projeto, video, ...refusal });
  const { value, problem } = parseJsonObject(text, 'cenas (the numbers of the shots it worked on) and custo ({"tokens": n, "segundos": n})');
  if (problem) return refuse({ reason: 'invalid-cost', message: problem });
  const { cenas, custo } = value;
  const unknown = Object.keys(value).find((key) => !FIELDS.includes(key));
  if (unknown) return refuse({ reason: 'invalid-cost', message: `${unknown} is not a field of the cost (${FIELDS.join(', ')})` });
  if (!Array.isArray(cenas) || cenas.length === 0 || !cenas.every((cena) => isPositiveCount(cena) && isAnimation(document.cenas[cena - 1]))) {
    return refuse({ reason: 'invalid-cost', message: 'cenas must list the numbers of the animacao shots the Animador 3D worked on, like [12, 31]' });
  }
  const wrong = costProblem(custo);
  if (wrong) return refuse({ reason: 'invalid-cost', message: wrong });
  const registro = readRegistro(dir);
  if (registro.refusal) return refuse(registro.refusal);
  addToRegistro(dir, 'trabalhos', {
    cenas: cenas.map((cena) => ({ cena, arquivo: lastDrawingOf(registro, { ...document.cenas[cena - 1], cena }) })),
    custo,
    em: nowOf().toISOString(),
  });
  return { recorded: true, projeto, video, gasto: spentOn(readRegistro(dir)) };
}

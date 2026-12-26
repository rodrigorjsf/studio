import { isNumber } from './gatilho.mjs';
import { isObject } from './valores.mjs';

// Five marks from 0 to 10 a Crítico gives a whole script or a Short, and what each weighs. The
// Crítico only marks; the studio does the sum, so two verdicts can be compared. The marks advise:
// a rejection still comes from its codes alone.
export const PESOS_DAS_NOTAS = {
  gancho: 0.3, entenderSozinho: 0.25, emocao: 0.2, valor: 0.15, desfecho: 0.1,
};
const CRITERIA = Object.keys(PESOS_DAS_NOTAS);
const HIGHEST_MARK = 10;

export function marksProblem(notas) {
  if (!isObject(notas)) return `notas must be {${CRITERIA.join(', ')}}, each a number from 0 to ${HIGHEST_MARK}`;
  const unknown = Object.keys(notas).find((criterion) => !CRITERIA.includes(criterion));
  if (unknown) return `notas.${unknown} is not one of the five marks (${CRITERIA.join(', ')})`;
  const wrong = CRITERIA.find((criterion) => !(isNumber(notas[criterion]) && notas[criterion] >= 0 && notas[criterion] <= HIGHEST_MARK));
  return wrong ? `notas.${wrong} must be a number from 0 to ${HIGHEST_MARK}` : null;
}

const lostIn = (notas) => (criterion) => PESOS_DAS_NOTAS[criterion] * (HIGHEST_MARK - notas[criterion]);

// The weighted total and the mark that costs it the most: what to improve first.
export function weighedMarks(notas) {
  const total = CRITERIA.reduce((sum, criterion) => sum + PESOS_DAS_NOTAS[criterion] * notas[criterion], 0);
  const lost = lostIn(notas);
  const worst = CRITERIA.reduce((most, criterion) => (lost(criterion) > lost(most) ? criterion : most));
  return {
    ...Object.fromEntries(CRITERIA.map((criterion) => [criterion, notas[criterion]])),
    total: Math.round(total * 10) / 10,
    melhorarPrimeiro: lost(worst) > 0 ? worst : null,
  };
}

// The marks of a turn as its answer shows them, beside the total of the turn before it that had
// any, so the Diretor sees whether the correction made the text better.
export function marksAnswer(turn, before) {
  if (!turn.notas) return {};
  return { notas: turn.notas, totalAnterior: before.findLast(({ notas }) => isObject(notas))?.notas.total ?? null };
}

export const marksSchema = {
  type: 'object',
  properties: Object.fromEntries(CRITERIA.map((criterion) => [criterion, { type: 'number' }])),
  required: CRITERIA,
};

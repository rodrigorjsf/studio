import { round } from './plano-narrado.mjs';
import { dayShifted } from './valores.mjs';

const RATE_PLACES = 3;

export const NO_CAUSE_NOTICE = 'The days before and after are shown side by side. Nothing here says the change caused any difference: other things change at the same time.';

export function daysFromTo(from, to) {
  const days = [];
  for (let day = from; day <= to; day = dayShifted(day, 1)) days.push(day);
  return days;
}

export function totalOf(days) {
  const rated = days.filter(({ impressoes, ctr }) => ctr !== null && impressoes > 0);
  const weight = rated.reduce((sum, { impressoes }) => sum + impressoes, 0);
  const clicks = rated.reduce((sum, { impressoes, ctr }) => sum + impressoes * ctr, 0);
  return {
    dias: days.length,
    impressoes: days.length === 0 ? null : days.reduce((sum, { impressoes }) => sum + impressoes, 0),
    ctrPonderado: weight === 0 ? null : round(clicks / weight, RATE_PLACES),
  };
}

export const missingDaysOf = (held, from, to) => daysFromTo(from, to).filter((day) => !held.some(({ dia }) => dia === day));

function windowOf(held, from, to) {
  if (from > to) return { de: null, ate: null, ...totalOf([]), faltam: [] };
  return {
    de: from,
    ate: to,
    ...totalOf(held.filter(({ dia }) => dia >= from && dia <= to)),
    faltam: missingDaysOf(held, from, to),
  };
}

const neighbourDay = (days, day, side) => (side === 'before' ? days.filter((other) => other < day).at(-1) : days.find((other) => other > day)) ?? null;

export function beforeAndAfterOf(held, changes, { de, ate }) {
  const changeDays = [...new Set(changes.map(({ em }) => em))].sort();
  return changes.map(({ mudou, em }) => {
    const previous = neighbourDay(changeDays, em, 'before');
    const next = neighbourDay(changeDays, em, 'after');
    const day = held.find(({ dia }) => dia === em) ?? null;
    return {
      mudou,
      em,
      antes: windowOf(held, previous === null ? de : dayShifted(previous, 1), dayShifted(em, -1)),
      diaDaMudanca: day,
      depois: windowOf(held, dayShifted(em, 1), next === null ? ate : dayShifted(next, -1)),
      aviso: NO_CAUSE_NOTICE,
    };
  });
}

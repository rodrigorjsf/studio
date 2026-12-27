// The numbers of a point of the Crítico de 3D (ADR 0037). "Still too bright" sends the Animador 3D looking
// for how much; `medido`, `alvo` and `unidade` say it, and a point whose `parametro` the studio measures
// closes by itself when the measure enters `alvo`. What has no measure (whether the shot is understood,
// whether the fact is right) stays in words.
import { colourDistance, rgbOf } from './animacao-medidas.mjs';
import { isHex, isValue } from './animacao-padroes.mjs';
import { isText } from './valores.mjs';

export const POINT_NUMBERS = ['parametro', 'medido', 'alvo', 'unidade', 'semMedida'];
const MEASURABLE = ['escala', 'tempo', 'movimento', 'camera', 'ruido', 'luz', 'cor', 'composicao'];
const NEAR_TARGET = 0.05;
const NEAR_COLOUR = 5;
const SAME_READING = 0.1;

const isEnd = (end) => end === null || (typeof end === 'number' && Number.isFinite(end));
const isRange = (alvo) => Array.isArray(alvo) && alvo.length === 2 && alvo.every(isEnd) && alvo.some((end) => end !== null) && (alvo.includes(null) || alvo[0] <= alvo[1]);

// Whether a value answers the target: inside the range, or close to the one number or colour it names.
export function reaches(valor, alvo) {
  if (isRange(alvo)) return typeof valor === 'number' && (alvo[0] === null || valor >= alvo[0]) && (alvo[1] === null || valor <= alvo[1]);
  if (isHex(alvo)) return isHex(valor) && colourDistance(rgbOf(valor), rgbOf(alvo)) <= NEAR_COLOUR;
  return typeof valor === 'number' && Math.abs(valor - alvo) <= Math.abs(alvo) * NEAR_TARGET;
}

// The studio's own measure of a point's parameter, the one nearest to its second.
function readingOf({ parametro, segundo = 0 }, medidas = []) {
  const known = medidas.filter((medida) => medida.parametro === parametro && isValue(medida.valor));
  return known.sort((one, other) => Math.abs((one.segundo ?? segundo) - segundo) - Math.abs((other.segundo ?? segundo) - segundo))[0]?.valor;
}

const isSameReading = (one, other) => (isHex(one) ? reaches(one, other) : typeof other === 'number' && Math.abs(one - other) <= Math.max(1, Math.abs(one) * SAME_READING));

// What is wrong with the numbers of a point, or null.
export function pointNumbersProblem(point, isGrave) {
  const {
    codigo, parametro, medido, alvo, unidade, semMedida,
  } = point;
  if (semMedida !== undefined && !isText(semMedida)) return 'semMedida must say, in words, why the defect has no number';
  if ([parametro, medido, alvo, unidade].every((field) => field === undefined)) {
    return isGrave && MEASURABLE.includes(codigo) && semMedida === undefined
      ? `a grave point of ${codigo} needs its numbers: medido (what the picture has), alvo (what it must have: a number or [least, most], with null for an open end) and unidade; or semMedida, saying why it has none` : null;
  }
  if (parametro !== undefined && !isText(parametro)) return 'parametro must be the name of the measure, as numeros-da-cena has it';
  if (!isValue(medido)) return 'medido must be what you measured: a number, or a colour as #RRGGBB';
  if (!isRange(alvo) && !(isValue(alvo) && isHex(alvo) === isHex(medido))) return 'alvo must be what the picture must have: a number or [least, most] with null for an open end, or a colour as #RRGGBB when medido is one';
  if (!isText(unidade)) return 'unidade must name the unit of medido and alvo';
  return reaches(medido, alvo) ? `medido (${medido}) already answers alvo (${JSON.stringify(alvo)}), so there is nothing to cure: correct one of them` : null;
}

// Why a point does not stand against what the studio measured in the same file, or null: it reads another
// value, or asks again for what an earlier judgement asked and got.
export function measuredProblem(point, { medidas, before }, isGrave) {
  const { cena, parametro, medido } = point;
  const reading = isText(parametro) ? readingOf(point, medidas) : undefined;
  if (reading === undefined) return null;
  if (!isSameReading(reading, medido)) return `cena ${cena}: the studio measured ${parametro} ${reading} in this file and medido says ${medido}: use the studio's number (numeros-da-cena), or leave parametro out and say what you measured`;
  const asked = before.findLast((earlier) => earlier.parametro === parametro);
  return isGrave && asked && reaches(reading, asked.alvo)
    ? `cena ${cena}: ${parametro} is ${reading}, inside the ${JSON.stringify(asked.alvo)} that was asked before, so that point is closed: say what is still wrong by another measure, or in words with semMedida` : null;
}

// The points of the last judgement the studio can measure, beside what this drawing has.
export const measuredPoints = (points, medidas) => points.flatMap((point) => {
  const agora = isText(point.parametro) ? readingOf(point, medidas) : undefined;
  return agora === undefined ? [] : [{
    parametro: point.parametro, ...(point.segundo !== undefined && { segundo: point.segundo }), antes: point.medido, alvo: point.alvo, unidade: point.unidade, agora, fechado: reaches(agora, point.alvo),
  }];
});

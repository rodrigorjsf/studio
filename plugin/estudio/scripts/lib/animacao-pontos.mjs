// The numbers of a point of the Crítico de 3D (ADR 0037). "Still too bright" sends the Animador 3D looking
// for how much; `medido`, `alvo` and `unidade` say it, and a point whose `parametro` the studio measures
// closes by itself when the measure enters `alvo`. What has no measure (whether the shot is understood,
// whether the fact is right) stays in words.
import { colourDistance, rgbOf } from './animacao-medidas.mjs';
import { isHex, isValue } from './animacao-padroes.mjs';
import { foldedText, isText } from './valores.mjs';

export const POINT_NUMBERS = ['parametro', 'medido', 'alvo', 'unidade', 'semMedida'];
const MEASURABLE = ['escala', 'tempo', 'movimento', 'camera', 'ruido', 'luz', 'cor', 'composicao'];
const NEAR_TARGET = 0.05;
const NEAR_COLOUR = 5;
const SAME_READING = 0.1;
const FINEST_READING = 0.05;
const SAME_MOMENT = 0.15;
const HIGHLIGHT = /^destaque\./;

const isEnd = (end) => end === null || (typeof end === 'number' && Number.isFinite(end));
const isRange = (alvo) => Array.isArray(alvo) && alvo.length === 2 && alvo.every(isEnd) && alvo.some((end) => end !== null) && (alvo.includes(null) || alvo[0] <= alvo[1]);

// Whether a value answers the target: inside the range, or close to the one number or colour it names.
export function reaches(valor, alvo) {
  if (isRange(alvo)) return typeof valor === 'number' && (alvo[0] === null || valor >= alvo[0]) && (alvo[1] === null || valor <= alvo[1]);
  if (isHex(alvo)) return isHex(valor) && colourDistance(rgbOf(valor), rgbOf(alvo)) <= NEAR_COLOUR;
  return typeof valor === 'number' && Math.abs(valor - alvo) <= Math.abs(alvo) * NEAR_TARGET;
}

// What the studio measured of the thing a point is about, or undefined when it measured nothing of it. Each
// highlight is another thing, told by its second and, when two have the same one, by its `onde`; a recorded
// point keeps the one it was about (`destaque`). Of the rest the nearest second counts. What the Animador 3D
// wrote of its own scripts (`declarado`) is no measure.
function measureOf({
  parametro, segundo, onde, destaque,
}, medidas = []) {
  const known = medidas.filter((medida) => medida.parametro === parametro && !medida.declarado);
  const isFar = ({ segundo: at }) => Math.abs((at ?? segundo ?? 0) - (segundo ?? at ?? 0));
  const nearest = (list) => list.sort((one, other) => isFar(one) - isFar(other))[0];
  if (!HIGHLIGHT.test(parametro)) return nearest(known);
  if (destaque !== undefined) return nearest(known.filter((medida) => medida.onde === destaque));
  const ofItsMoment = known.filter((medida) => isFar(medida) <= SAME_MOMENT);
  return ofItsMoment.length === 1 ? ofItsMoment[0] : ofItsMoment.find((medida) => isText(onde) && foldedText(medida.onde) === foldedText(onde));
}

const isSameReading = (one, other) => (isHex(one) ? isHex(other) && reaches(one, other) : typeof other === 'number' && Math.abs(one - other) <= Math.max(FINEST_READING, Math.abs(one) * SAME_READING));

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
  if (!(isRange(alvo) && !isHex(medido)) && !(isValue(alvo) && isHex(alvo) === isHex(medido))) return 'alvo must be what the picture must have: a number or [least, most] with null for an open end, or a colour as #RRGGBB when medido is one';
  if (!isText(unidade)) return 'unidade must name the unit of medido and alvo';
  return reaches(medido, alvo) ? `medido (${medido}) already answers alvo (${JSON.stringify(alvo)}), so there is nothing to cure: correct one of them, and give alvo as [least, most] when a difference this small matters` : null;
}

// Why a point does not stand against what the studio measured in the same file, or null: it reads another
// value, asks for what the picture already has, or asks again for what an earlier judgement asked and got.
export function measuredProblem(point, { medidas, before }, isGrave) {
  const {
    cena, parametro, medido, alvo,
  } = point;
  const measure = isText(parametro) ? measureOf(point, medidas) : undefined;
  if (!isValue(measure?.valor)) return null;
  const reading = measure.valor;
  if (!isSameReading(reading, medido)) return `cena ${cena}: the studio measured ${parametro} ${reading} in this file and medido says ${medido}: use the studio's number (numeros-da-cena), or leave parametro out and say what you measured`;
  if (reaches(reading, alvo)) return `cena ${cena}: the studio measured ${parametro} ${reading}, which already answers alvo (${JSON.stringify(alvo)}): correct alvo, or say what is wrong by another measure or in words`;
  const asked = before.findLast((earlier) => earlier.parametro === parametro && measureOf(earlier, medidas) === measure);
  return isGrave && asked && reaches(reading, asked.alvo)
    ? `cena ${cena}: ${parametro} is ${reading}, inside the ${JSON.stringify(asked.alvo)} that was asked before, so that point is closed: say what is still wrong by another measure, or in words with semMedida` : null;
}

// The points the studio can measure, beside what this drawing has. A highlight that is not seen any more
// (`agora` null) is no point cured.
export const measuredPoints = (points, medidas) => points.flatMap((point) => {
  const measure = isText(point.parametro) ? measureOf(point, medidas) : undefined;
  if (!measure) return [];
  const { segundo, onde } = point;
  return [{
    parametro: point.parametro, ...(segundo !== undefined && { segundo }), ...(onde && { onde }), antes: point.medido, alvo: point.alvo, unidade: point.unidade, agora: measure.valor, fechado: reaches(measure.valor, point.alvo),
  }];
});

// A point as it is recorded: with the highlight it is about, whatever the numbers of the shot say later.
export function withHighlight(point, medidas) {
  const measure = isText(point.parametro) && HIGHLIGHT.test(point.parametro) ? measureOf(point, medidas) : undefined;
  return measure ? { ...point, destaque: measure.onde } : point;
}

// A point with the studio's number in the place of the one that was read by eye.
export const withReading = (point, medidas) => ({ ...point, medido: (isText(point.parametro) ? measureOf(point, medidas)?.valor : undefined) ?? point.medido });

// What each kind of defect puts in doubt when its point names no measure.
const DOUBTED = {
  luz: /^(claridade|estouro|preto|sol|ceu|exposicao|luz)\b/,
  cor: /^destaque\.|cor$/i,
  leitura: /^destaque\./,
  camera: /^(lente|distancia|altura|movimento)\b/,
  composicao: /^(lente|distancia|altura|destaque)\b/,
  movimento: /^(movimento|branco)\b/,
};
const OF_THE_SCRIPTS = ['cor', 'escala', 'fisica', 'geometria', 'material', 'movimento', 'tempo'];

// Whether a finished shot still has a point on this value, which is then no value to start the next one from.
export const isDoubted = (medida, points) => points.some(({ codigo, parametro }) => (isText(parametro)
  ? parametro === medida.parametro
  : DOUBTED[codigo]?.test(medida.parametro) || (medida.declarado === true && OF_THE_SCRIPTS.includes(codigo))));

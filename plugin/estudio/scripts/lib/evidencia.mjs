import { EVIDENCE_RECORD } from './registro.mjs';
import { isObject } from './valores.mjs';

const OUTLIER_FIELDS = {
  titulo: 'outlierTitulo', canal: 'outlierCanal', multiplicador: 'outlierMultiplicador', inscritos: 'outlierInscritos',
};
const REQUIRED_OUTLIER_FIELDS = ['titulo', 'canal', 'multiplicador'];
const PIECES = ['outlier', 'volume', 'concorrencia'];

const fieldOf = (key) => EVIDENCE_RECORD.find(([name]) => name === key);
const validValue = (record, key) => (record[key] != null && fieldOf(key)[1](record[key]) ? record[key] : null);

export function evidenceOf(record) {
  const outlier = Object.fromEntries(Object.entries(OUTLIER_FIELDS).map(([name, key]) => [name, validValue(record, key)]));
  return {
    outlier: REQUIRED_OUTLIER_FIELDS.every((name) => outlier[name] !== null) ? outlier : null,
    volume: validValue(record, 'volume'),
    concorrencia: validValue(record, 'concorrencia'),
  };
}

export function validationOf(evidence) {
  const faltam = PIECES.filter((piece) => evidence[piece] === null);
  if (faltam.length === 0) return { validacao: 'validado', faltam };
  return { validacao: faltam.length === PIECES.length ? 'sem validação' : 'parcial', faltam };
}

function outlierProblem(outlier) {
  if (!isObject(outlier)) return 'outlier must be an object with titulo, canal, multiplicador and, when known, inscritos';
  const unknown = Object.keys(outlier).find((name) => !Object.hasOwn(OUTLIER_FIELDS, name));
  if (unknown) return `outlier.${unknown} is not a field of the outlier (${Object.keys(OUTLIER_FIELDS).join(', ')})`;
  for (const [name, key] of Object.entries(OUTLIER_FIELDS)) {
    const [, check, rule] = fieldOf(key);
    if ((name in outlier || REQUIRED_OUTLIER_FIELDS.includes(name)) && !check(outlier[name])) return `outlier.${name} ${rule}`;
  }
  return null;
}

export const derivedFieldProblem = (input) => ('validacao' in input
  ? 'validacao is derived by the command from the evidence (outlier, volume, concorrencia) and is never an input'
  : null);

export function evidenceProblem(input) {
  if ('outlier' in input) {
    const problem = outlierProblem(input.outlier);
    if (problem) return problem;
  }
  for (const key of ['volume', 'concorrencia']) {
    const [, check, rule] = fieldOf(key);
    if (key in input && !check(input[key])) return `${key} ${rule}`;
  }
  return null;
}

export const evidenceFromInput = ({ outlier, volume, concorrencia }) => ({
  outlier: outlier === undefined ? null : Object.fromEntries(Object.keys(OUTLIER_FIELDS).map((name) => [name, outlier[name] ?? null])),
  volume: volume ?? null,
  concorrencia: concorrencia ?? null,
});

export const recordFieldsOf = ({ outlier, volume, concorrencia }) => ({
  ...Object.fromEntries(Object.entries(OUTLIER_FIELDS).map(([name, key]) => [key, outlier?.[name] ?? null])),
  volume,
  concorrencia,
});

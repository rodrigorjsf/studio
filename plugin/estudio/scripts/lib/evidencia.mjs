import {
  EVIDENCE_ORIGIN_RECORD, EVIDENCE_PIECES, EVIDENCE_RECORD, EVIDENCE_SOURCE_RULE, isEvidenceSource,
} from './registro.mjs';
import { isIsoDate, isObject, nowOf } from './valores.mjs';

const OUTLIER_FIELDS = {
  titulo: 'outlierTitulo', canal: 'outlierCanal', multiplicador: 'outlierMultiplicador', inscritos: 'outlierInscritos',
};
const REQUIRED_OUTLIER_FIELDS = ['titulo', 'canal', 'multiplicador'];
const PIECES = EVIDENCE_PIECES;
const ORIGIN_FIELDS = ['fonte', 'em'];

const fieldOf = (key) => [...EVIDENCE_RECORD, ...EVIDENCE_ORIGIN_RECORD].find(([name]) => name === key);
const validValue = (record, key) => (record[key] != null && fieldOf(key)[1](record[key]) ? record[key] : null);

function originOf(record, piece) {
  const fonte = validValue(record, `${piece}Origem`);
  return fonte === null ? null : { fonte, em: validValue(record, `${piece}Em`) };
}

export function evidenceOf(record) {
  const outlier = Object.fromEntries(Object.entries(OUTLIER_FIELDS).map(([name, key]) => [name, validValue(record, key)]));
  const pieces = {
    outlier: REQUIRED_OUTLIER_FIELDS.every((name) => outlier[name] !== null) ? outlier : null,
    volume: validValue(record, 'volume'),
    concorrencia: validValue(record, 'concorrencia'),
  };
  return {
    ...pieces,
    origem: Object.fromEntries(PIECES.map((piece) => [piece, pieces[piece] === null ? null : originOf(record, piece)])),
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

export const EVIDENCE_FIELDS = [...PIECES, 'origem'];

export const isEvidenceKey = (key) => key === 'validacao' || key === 'origem' || PIECES.includes(key);

const ORIGIN_RULE = `origem must be an object whose keys are pieces of the evidence this request carries (${PIECES.join(', ')}), each with fonte and, when known, em`;

function originProblem(origem, input) {
  if (!isObject(origem)) return ORIGIN_RULE;
  for (const [piece, origin] of Object.entries(origem)) {
    if (!PIECES.includes(piece)) return `origem.${piece} is not a piece of the evidence (${PIECES.join(', ')})`;
    if (input[piece] === undefined) return `origem.${piece} describes a ${piece} that this request does not carry`;
    if (!isObject(origin)) return `origem.${piece} must be an object with fonte and, when known, em`;
    const other = Object.keys(origin).find((name) => !ORIGIN_FIELDS.includes(name));
    if (other) return `origem.${piece}.${other} is not a field of an origin (${ORIGIN_FIELDS.join(', ')})`;
    if (!isEvidenceSource(origin.fonte)) return `origem.${piece}.fonte ${EVIDENCE_SOURCE_RULE}`;
    if ('em' in origin && !isIsoDate(origin.em)) return `origem.${piece}.em must be a date (ISO), when the ${piece} was read or pasted`;
  }
  return null;
}

function evidenceProblem(input) {
  if ('validacao' in input) return 'validacao is derived by the command from the evidence (outlier, volume, concorrencia) and is never an input';
  if ('outlier' in input) {
    const problem = outlierProblem(input.outlier);
    if (problem) return problem;
  }
  for (const key of ['volume', 'concorrencia']) {
    const [, check, rule] = fieldOf(key);
    if (key in input && !check(input[key])) return `${key} ${rule}`;
  }
  if ('origem' in input) return originProblem(input.origem, input);
  return null;
}

const originsFromInput = (origem = {}) => {
  const now = nowOf().toISOString();
  return Object.fromEntries(PIECES.map((piece) => [piece, origem[piece] ? { fonte: origem[piece].fonte, em: origem[piece].em ?? now } : null]));
};

const evidenceFromInput = ({ outlier, volume, concorrencia, origem }) => ({
  outlier: outlier === undefined ? null : Object.fromEntries(Object.keys(OUTLIER_FIELDS).map((name) => [name, outlier[name] ?? null])),
  volume: volume ?? null,
  concorrencia: concorrencia ?? null,
  origem: originsFromInput(origem),
});

const recordFieldsOf = ({ outlier, volume, concorrencia }) => ({
  ...Object.fromEntries(Object.entries(OUTLIER_FIELDS).map(([name, key]) => [key, outlier?.[name] ?? null])),
  volume,
  concorrencia,
});

const originFieldsOf = (origem) => Object.fromEntries(PIECES.flatMap((piece) => [
  [`${piece}Origem`, origem[piece]?.fonte ?? null],
  [`${piece}Em`, origem[piece]?.em ?? null],
]));

export const readsVidiq = (origem) => Object.values(origem).some((origin) => origin?.fonte === 'vidiq');

export function evidenceInput(input) {
  const problem = evidenceProblem(input);
  if (problem) return { problem };
  const evidence = evidenceFromInput(input);
  return { evidence, recordFields: recordFieldsOf(evidence), originFields: originFieldsOf(evidence.origem) };
}

// The standards of a Projeto's 3D shots, in numbers (ADR 0037): the light, the camera, the materials and the
// movement that approved shots had, kept in `projetos/<projeto>/padroes-3d.json` so the next one starts from
// them instead of from an adjective. Each standard has:
//
//   parametro, unidade, contexto   what it is, and in which shots it holds (`nivel`, `luz`, `plano`, `assunto`,
//                                  `motor`): every key it has must be that of the shot
//   padrao, faixaAprovada          the value to start from, and the lowest and highest already approved
//   reprovados                     the values the Crítico de 3D refused, each with its code and its words
//   origem                         the shots it comes from
//
// Only a shot that entered a Plano gives a value to `faixaAprovada`, which says what was tried and passed,
// never where the limit is.
import fs from 'node:fs';
import path from 'node:path';
import { writeAtomically } from '../../mcp/outputs.mjs';
import { colourDistance, rgbOf } from './animacao-medidas.mjs';
import { PADROES_3D } from './layout.mjs';
import {
  foldedText, isObject, isText, medianOf, nowOf, readJson,
} from './valores.mjs';

const SCHEMA_VERSION = 1;
const SAME_COLOUR = 3;
const HEX = /^#[0-9a-f]{6}$/i;
export const isHex = (value) => typeof value === 'string' && HEX.test(value);
export const isValue = (value) => isHex(value) || (typeof value === 'number' && Number.isFinite(value));

export const DENTRO = 'dentro';
const NUNCA_USADO = 'nunca-usado';
export const REPROVADO = 'reprovado';

const fileOf = (dir) => path.join(dir, '..', '..', PADROES_3D);

const isStandard = (entry) => isObject(entry) && isText(entry.parametro) && isObject(entry.contexto) && [entry.reprovados ?? [], entry.origem ?? []].every((list) => Array.isArray(list) && list.every(isObject));

// The standards of the Projeto of this Vídeo, or {problem} when the file is there and cannot be read.
export function readPadroes(dir) {
  const file = fileOf(dir);
  if (!fs.existsSync(file)) return { document: { schemaVersion: SCHEMA_VERSION, padroes: [] } };
  const document = readJson(file);
  return isObject(document) && Array.isArray(document.padroes) && document.padroes.every(isStandard) ? { document }
    : { problem: `${PADROES_3D} of the Projeto is damaged: put back a good copy of it, because it holds the values that were approved` };
}

const sameWords = (one, other) => foldedText(String(one)) === foldedText(String(other));
const holdsIn = (shot) => ({ contexto }) => Object.entries(contexto).every(([key, value]) => shot[key] !== undefined && sameWords(shot[key], value));
// The standard of a parameter that says the most about this shot.
const standardFor = (padroes, parametro, contexto) => padroes.filter((entry) => entry.parametro === parametro && holdsIn(contexto)(entry))
  .sort((one, other) => Object.keys(other.contexto).length - Object.keys(one.contexto).length)[0];

// The standards that may hold in a shot, whatever it does not say of itself yet.
export const standardsFor = ({ padroes }, contexto) => padroes.filter((entry) => Object.entries(entry.contexto).every(([key, value]) => contexto[key] === undefined || sameWords(contexto[key], value)));

const isIn = (value, [least, most]) => (least === null || value >= least) && (most === null || value <= most);
const isRange = (range) => Array.isArray(range) && range.length === 2 && range.every((end) => end === null || typeof end === 'number');
const areColours = (...values) => values.every(isHex);
const isSameColour = (one, other) => colourDistance(rgbOf(one), rgbOf(other)) <= SAME_COLOUR;

// Whether a value goes as far as one that was refused, on its side of the standard.
function isRefused(valor, { padrao, faixaAprovada, reprovados = [] }) {
  if (isHex(valor)) return reprovados.some((refused) => areColours(refused.valor) && isSameColour(valor, refused.valor));
  const middle = typeof padrao === 'number' ? padrao : isRange(faixaAprovada) && faixaAprovada[0];
  return reprovados.some((refused) => typeof refused.valor === 'number' && (typeof middle === 'number'
    ? (refused.valor > middle && valor >= refused.valor) || (refused.valor < middle && valor <= refused.valor)
    : valor === refused.valor));
}

function situationOf(valor, standard) {
  const { padrao, faixaAprovada } = standard;
  const isApproved = isHex(valor) ? areColours(padrao) && isSameColour(valor, padrao) : valor === padrao || (isRange(faixaAprovada) && isIn(valor, faixaAprovada));
  if (isApproved) return DENTRO;
  return isRefused(valor, standard) ? REPROVADO : NUNCA_USADO;
}

// Each measure beside the standard it answers to. One with no standard yet goes as it is.
export function compared({ padroes }, contexto, medidas) {
  return medidas.map((medida) => {
    const standard = standardFor(padroes, medida.parametro, contexto);
    if (!standard || !isValue(medida.valor)) return medida;
    const { padrao, faixaAprovada } = standard;
    return {
      ...medida, padrao, ...(faixaAprovada && { faixaAprovada }), situacao: situationOf(medida.valor, standard),
    };
  });
}

// What a new standard is about: the light of a picture, the framing of a camera, or the shot as a whole.
const CONTEXT_OF = [
  [/^destaque\./, ['nivel']],
  [/^(claridade|estouro|preto|sol|ceu|exposicao)\b/, ['nivel', 'luz']],
  [/^(lente|distancia|altura|movimento|luz)\b/, ['nivel', 'plano']],
  [/^/, ['nivel', 'luz', 'assunto']],
];
function newStandard({ parametro, unidade }, contexto) {
  const keys = CONTEXT_OF.find(([pattern]) => pattern.test(parametro))[1].filter((key) => contexto[key] !== undefined);
  return {
    parametro, contexto: Object.fromEntries(keys.map((key) => [key, contexto[key]])), unidade, padrao: null, faixaAprovada: null, reprovados: [], origem: [], base: 'aprovado',
  };
}

const placeOf = (padroes, medida, contexto) => {
  const known = standardFor(padroes, medida.parametro, contexto);
  if (known) return { standard: known, isNew: false };
  const standard = newStandard(medida, contexto);
  padroes.push(standard);
  return { standard, isNew: true };
};

function widened(standard, valor, origem) {
  const isSame = (entry) => entry.video === origem.video && entry.cena === origem.cena && entry.valor === valor;
  standard.origem = [...(standard.origem ?? []).filter((entry) => !isSame(entry)), { ...origem, valor }];
  if (isHex(valor)) {
    standard.padrao ??= valor;
    return;
  }
  const [least, most] = isRange(standard.faixaAprovada) ? standard.faixaAprovada : [valor, valor];
  standard.faixaAprovada = [Math.min(least ?? valor, valor), Math.max(most ?? valor, valor)];
  // A standard somebody chose stays; one made here is the middle of what was approved.
  if (standard.origem.every((entry) => typeof entry.valor === 'number')) standard.padrao = medianOf(standard.origem.map((entry) => entry.valor));
}

function save(dir, document) {
  writeAtomically(fileOf(dir), `${JSON.stringify({ ...document, schemaVersion: SCHEMA_VERSION, atualizadoEm: nowOf().toISOString().slice(0, 10) }, null, 2)}\n`, 'the standards of the 3D shots');
}

// Adds the values of a shot that entered the Plano. A parameter the Crítico de 3D still has a point on is
// left out, whatever its weight.
export function learnApproved(dir, { contexto, medidas, comPonto = [] }, origem) {
  const { document, problem } = readPadroes(dir);
  if (problem) return { aviso: problem };
  const values = medidas.filter(({ parametro, valor }) => isValue(valor) && !comPonto.includes(parametro));
  if (values.length === 0) return null;
  const novos = new Set();
  for (const medida of values) {
    const { standard, isNew } = placeOf(document.padroes, medida, contexto);
    if (isNew) novos.add(medida.parametro);
    widened(standard, medida.valor, origem);
  }
  save(dir, document);
  return { arquivo: PADROES_3D, valores: values.length, novos: [...novos] };
}

// Keeps the values of the grave points beside the approved ones, so the same mistake is seen in the numbers
// before it is drawn again.
export function learnRefused(dir, contexto, points, origem) {
  const measured = points.filter(({ parametro, medido }) => isText(parametro) && isValue(medido));
  const { document, problem } = readPadroes(dir);
  if (problem || measured.length === 0) return;
  for (const { parametro, medido, unidade, codigo, ponto, onde } of measured) {
    const { standard } = placeOf(document.padroes, { parametro, unidade }, contexto);
    const refused = {
      valor: medido, codigo, ...origem, palavras: ponto, ...(onde && { onde }),
    };
    standard.reprovados = [...standard.reprovados ?? [], refused];
  }
  save(dir, document);
}

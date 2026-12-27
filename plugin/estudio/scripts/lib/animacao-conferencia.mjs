// Holds the model of the `animacao` shots against the Dossiê, item by item, before it is drawn in motion
// (ADR 0036): a colour copied from an illustration cost one Vídeo seven clips, because the claim that
// contradicts it was only read after they were drawn. `animacoes/<modelo>/conferencia.json` has:
//
//   itens   one per part and aspect of the model: what the Dossiê says (`dossie`, with its `afirmacao`)
//           or what else it was taken from (`base`), beside what the model has (`modelo`)
//   fora    the claims on how a thing looks that the model does not show, each with the reason
//
// The file is no part of the model, so writing in it leaves a judged draft as it was.
import fs from 'node:fs';
import path from 'node:path';
import {
  aspectsSaidIn, COR, MATERIAL, mayBeTheColourOf, MEDIDA, QUANTIDADE,
} from './animacao-afirmacoes.mjs';
import { modelFiles, modelFolder } from './animacao-cena.mjs';
import { DOSSIE } from './layout.mjs';
import { videoPath } from './narracao-estagio.mjs';
import {
  isObject, isText, readJson, wholeCount,
} from './valores.mjs';

export const conferenceFile = (modelo) => `${modelFolder(modelo)}/conferencia.json`;

const EPOCA = 'epoca';
// Every model has these four; its materials are named when a claim speaks of them.
const REQUIRED = [COR, MEDIDA, QUANTIDADE, EPOCA];
const ASPECTS = [...REQUIRED, MATERIAL];
const AMOUNTS = [MEDIDA, QUANTIDADE];
const MEASURE_TOLERANCE = 0.05;
const ROUNDING = 1e-9;
const HEX = /^#[0-9a-f]{6}$/i;

const claimsOf = (dir) => new Map((readJson(videoPath(dir, DOSSIE))?.afirmacoes ?? []).filter((claim) => isText(claim?.id) && isText(claim.frase)).map(({ id, frase }) => [id, frase]));

// The scripts of the model as one text, and the names of the pictures beside them.
function modelOf(dir, modelo) {
  const files = modelFiles(dir, modelo, { withShots: true });
  const scripts = files.filter((file) => file.endsWith('.py')).map((file) => fs.readFileSync(videoPath(dir, file), 'utf8')).join('\n').toLowerCase();
  return { scripts, texturas: files.filter((file) => !file.endsWith('.py')).map((file) => path.posix.basename(file)) };
}

const isAmount = (aspecto, value) => (aspecto === QUANTIDADE ? wholeCount(value) : typeof value === 'number' && Number.isFinite(value));
// [20, 30], or with one end open: [20, null] is "more than 20".
const isRange = (aspecto, value) => Array.isArray(value) && value.length === 2 && value.some((end) => end !== null)
  && value.every((end) => end === null || isAmount(aspecto, end)) && (value.includes(null) || value[0] <= value[1]);
function shownRange([least, most]) {
  if (most === null) return `${least} or more`;
  return least === null ? `${most} or less` : `${least} to ${most}`;
}

function amountProblem({
  aspecto, unidade, dossie, modelo,
}, isFromDossie) {
  if (!isAmount(aspecto, modelo)) return `modelo must be ${aspecto === QUANTIDADE ? 'a whole number' : 'a number'}, as the model has it`;
  if (aspecto === MEDIDA && !isText(unidade)) return 'unidade must name the unit of the size, the same for the Dossiê and the model';
  if (!isFromDossie) return null;
  if (!isAmount(aspecto, dossie) && !isRange(aspecto, dossie)) return 'dossie must be the number the claim gives, or its [least, most] with null for an end it leaves open';
  const [least, most] = Array.isArray(dossie) ? dossie : [dossie, dossie];
  const slack = (end) => (aspecto === MEDIDA ? Math.abs(end) * MEASURE_TOLERANCE + ROUNDING : 0);
  const isEnough = least === null || modelo >= least - slack(least);
  if (isEnough && (most === null || modelo <= most + slack(most))) return null;
  return `the Dossiê says ${Array.isArray(dossie) ? shownRange(dossie) : dossie}${isText(unidade) ? ` ${unidade}` : ''} and the model has ${modelo}: correct the model`;
}

const COLOUR_NEEDED = 'modelo must be the colour the scripts have, as #RRGGBB, the name of a colour of the Kit, or the picture beside the model that gives it';
function colourProblem({ modelo, afirmacao }, { scripts, texturas, cores, claims }) {
  if (texturas.includes(modelo)) return null;
  if (!isText(modelo)) return COLOUR_NEEDED;
  const hex = HEX.test(modelo) ? modelo : Object.hasOwn(cores, modelo) && cores[modelo];
  if (!hex) return COLOUR_NEEDED;
  if (!scripts.includes(modelo.toLowerCase())) return `${modelo} is in no script of the model: write the colour the scripts have`;
  const frase = claims.get(afirmacao);
  return frase === undefined || mayBeTheColourOf(frase, hex) ? null : `the Dossiê says "${frase}" and the model has ${hex}: correct the model`;
}

function wordProblem(item, isFromDossie, context) {
  const { aspecto, dossie, modelo } = item;
  if (isFromDossie && !isText(dossie)) return 'dossie must say, in words, what the claim says of it';
  if (aspecto === COR) return colourProblem(item, context);
  return isText(modelo) ? null : `modelo must say, in words, what the model shows (${aspecto})`;
}

function itemProblem(item, context) {
  if (!isObject(item) || !isText(item.parte)) return 'an item needs its parte: the part of the model it is about';
  const { parte, aspecto, afirmacao } = item;
  const where = `${parte} (${aspecto})`;
  if (!ASPECTS.includes(aspecto)) return `${parte}: aspecto must be one of: ${ASPECTS.join(', ')}`;
  const isFromDossie = isText(afirmacao);
  if (isFromDossie && !context.claims.has(afirmacao)) return `${where}: the Dossiê has no claim ${afirmacao}`;
  if (!isFromDossie && !isText(item.base)) return `${where}: name the claim it comes from (afirmacao), or say in base what it was taken from (a photograph, the thing beside it, a guess)`;
  const problem = AMOUNTS.includes(aspecto) ? amountProblem(item, isFromDossie) : wordProblem(item, isFromDossie, context);
  return problem && `${where}: ${problem}`;
}

function problemsOf({ itens, fora }, context) {
  if (!Array.isArray(itens)) return ['itens must list the parts of the model, each with its aspecto, what the Dossiê says and what the model has'];
  if (!isObject(fora) || !Object.values(fora).every(isText)) return ['fora must be an object: each claim the model does not show, with the reason'];
  const missing = REQUIRED.filter((aspecto) => !itens.some((item) => item?.aspecto === aspecto));
  return [
    ...itens.map((item) => itemProblem(item, context)).filter(Boolean),
    ...Object.keys(fora).filter((id) => !context.claims.has(id)).map((id) => `fora: the Dossiê has no claim ${id}`),
    ...missing.map((aspecto) => `no item says the ${aspecto} of anything in the model`),
  ];
}

// The claims on how a thing looks that nothing answers. One that names a colour is answered by a colour,
// and any other by one of what it says; a number may be a size or a count, whichever the words suggest.
const answersOf = (said) => (said.some((aspecto) => AMOUNTS.includes(aspecto)) ? [...new Set([...said, ...AMOUNTS])] : said);
function unansweredOf({ itens, fora }, claims) {
  return [...claims].flatMap(([afirmacao, frase]) => {
    const said = aspectsSaidIn(frase);
    const aspectos = said.includes(COR) ? [COR] : answersOf(said);
    const isAnswered = Object.hasOwn(fora, afirmacao) || itens.some((item) => item?.afirmacao === afirmacao && aspectos.includes(item.aspecto));
    return aspectos.length === 0 || isAnswered ? [] : [{ afirmacao, aspectos, frase }];
  });
}

// Why the shots of a model may not be drawn in motion yet, or null.
export function conferenceRefusal(dir, { modelo }, cores) {
  const arquivo = conferenceFile(modelo);
  const claims = claimsOf(dir);
  const read = readJson(videoPath(dir, arquivo));
  const conference = isObject(read) ? { fora: {}, ...read } : null;
  const problemas = conference ? problemsOf(conference, { claims, cores, ...modelOf(dir, modelo) }) : [];
  const itens = Array.isArray(conference?.itens) ? conference.itens : [];
  const faltam = unansweredOf({ itens, fora: isObject(conference?.fora) ? conference.fora : {} }, claims);
  if (conference && problemas.length === 0 && faltam.length === 0) return null;
  return {
    reason: 'model-not-checked', modelo, arquivo, problemas, faltam, message: `hold the model against the Dossiê before it is drawn in motion: ${arquivo} has every part with what the Dossiê says and what the model has, and answers each claim in faltam with one of its aspectos, or in fora`,
  };
}

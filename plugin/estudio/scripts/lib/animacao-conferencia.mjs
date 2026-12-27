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
import { modelFiles, modelFolder } from './animacao-cena.mjs';
import { DOSSIE } from './layout.mjs';
import { videoPath } from './narracao-estagio.mjs';
import {
  foldedText, isObject, isText, readJson, wholeCount,
} from './valores.mjs';

export const conferenceFile = (modelo) => `${modelFolder(modelo)}/conferencia.json`;

const COR = 'cor';
const MEDIDA = 'medida';
const QUANTIDADE = 'quantidade';
const EPOCA = 'epoca';
const ASPECTS = [COR, MEDIDA, QUANTIDADE, EPOCA];
const MEASURE_TOLERANCE = 0.05;
const HEX = /^#[0-9a-f]{6}$/i;

const NUMBER = '(?:\\d[\\d.,]*|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|duzentos|trezentos|quinhentos|mil)';
// What is counted and is no part of a thing: times, people, money, and the small words after a number.
const NOT_A_PART = ['anos', 'dias', 'meses', 'horas', 'minutos', 'segundos', 'semanas', 'vezes', 'pessoas', 'mortos', 'mortes', 'vitimas', 'vidas', 'feridos', 'criancas', 'mulheres', 'homens', 'filhos', 'alunos', 'moradores', 'passageiros', 'tripulantes', 'funcionarios', 'trabalhadores', 'familias', 'reais', 'milhoes', 'depois', 'antes', 'mais', 'das', 'dos', 'nas', 'nos', 'aos'];
// A claim on how a thing looks names a colour, a material, a size or a number of parts.
const LOOKS = [
  /\b(?:branc|pret[ao]|vermelh|azu[li]|verde|amarel|cinza|cinzent|marro[mn]|laranja|alaranjad|bege|dourad|pratead|pintad|cor(?:es)?\b)/,
  /\b(?:madeira|concreto|cimento|ferro|aco|vidro|fibra|tijolo|alvenaria|telha|lona|aluminio|zinco|borracha|pedra|metal|asfalto)s?\b/,
  new RegExp(`\\b(?:${NUMBER}|metade|meio|uma?)(?:\\s+(?:e|de|milhoes|${NUMBER}))*\\s+(?:metros?|m|quilometros?|km|centimetros?|cm|milimetros?|mm|toneladas?|quilos?|kg|andar(?:es)?|pavimentos?|litros?|polegadas?)\\b`),
  new RegExp(`\\b${NUMBER}\\s+(?!(?:${NOT_A_PART.join('|')}|${NUMBER})\\b)[a-z]{3,}s\\b`),
];
const saysHowItLooks = ({ frase }) => LOOKS.some((pattern) => pattern.test(foldedText(frase)));

const claimsOf = (dir) => (readJson(videoPath(dir, DOSSIE))?.afirmacoes ?? []).filter((claim) => isText(claim?.id) && isText(claim.frase));
const scriptsOf = (dir, modelo) => modelFiles(dir, modelo, { withShots: true }).filter((file) => file.endsWith('.py'))
  .map((file) => fs.readFileSync(videoPath(dir, file), 'utf8')).join('\n').toLowerCase();

const isAmount = (aspecto, value) => (aspecto === QUANTIDADE ? wholeCount(value) : typeof value === 'number' && Number.isFinite(value));
const isRange = (aspecto, value) => Array.isArray(value) && value.length === 2 && value.every((end) => isAmount(aspecto, end)) && value[0] <= value[1];

function amountProblem({
  aspecto, unidade, dossie, modelo,
}, isFromDossie) {
  if (!isAmount(aspecto, modelo)) return `modelo must be ${aspecto === QUANTIDADE ? 'a whole number' : 'a number'}, as the model has it`;
  if (aspecto === MEDIDA && !isText(unidade)) return 'unidade must name the unit of the size, the same for the Dossiê and the model';
  if (!isFromDossie) return null;
  if (!isAmount(aspecto, dossie) && !isRange(aspecto, dossie)) return 'dossie must be the number the claim gives, or its [least, most]';
  const [least, most] = Array.isArray(dossie) ? dossie : [dossie, dossie];
  const slack = aspecto === MEDIDA ? MEASURE_TOLERANCE : 0;
  if (modelo >= least - Math.abs(least) * slack && modelo <= most + Math.abs(most) * slack) return null;
  return `the Dossiê says ${[dossie].flat().join(' to ')}${isText(unidade) ? ` ${unidade}` : ''} and the model has ${modelo}: correct the model`;
}

function wordProblem({ aspecto, dossie, modelo }, isFromDossie, { scripts, cores }) {
  if (isFromDossie && !isText(dossie)) return 'dossie must say, in words, what the claim says of it';
  if (aspecto === EPOCA) return isText(modelo) ? null : 'modelo must say, in words, what the model shows of that time';
  if (HEX.test(modelo)) return scripts.includes(modelo.toLowerCase()) ? null : `${modelo} is in no script of the model: write the colour the scripts have, as #RRGGBB`;
  return isText(modelo) && Object.hasOwn(cores, modelo) ? null : 'modelo must be the colour the scripts have, as #RRGGBB or the name of a colour of the Kit';
}

function itemProblem(item, context) {
  if (!isObject(item) || !isText(item.parte)) return 'an item needs its parte: the part of the model it is about';
  const { parte, aspecto, afirmacao } = item;
  const where = `${parte} (${aspecto})`;
  if (!ASPECTS.includes(aspecto)) return `${parte}: aspecto must be one of: ${ASPECTS.join(', ')}`;
  const isFromDossie = isText(afirmacao);
  if (isFromDossie && !context.ids.has(afirmacao)) return `${where}: the Dossiê has no claim ${afirmacao}`;
  if (!isFromDossie && !isText(item.base)) return `${where}: name the claim it comes from (afirmacao), or say in base what it was taken from (a photograph, the thing beside it, a guess)`;
  const problem = [MEDIDA, QUANTIDADE].includes(aspecto) ? amountProblem(item, isFromDossie) : wordProblem(item, isFromDossie, context);
  return problem && `${where}: ${problem}`;
}

function problemsOf({ itens, fora }, context) {
  if (!Array.isArray(itens)) return ['itens must list the parts of the model, each with its aspecto, what the Dossiê says and what the model has'];
  if (!isObject(fora) || !Object.values(fora).every(isText)) return ['fora must be an object: each claim the model does not show, with the reason'];
  const missing = ASPECTS.filter((aspecto) => !itens.some((item) => item?.aspecto === aspecto));
  return [
    ...itens.map((item) => itemProblem(item, context)).filter(Boolean),
    ...Object.keys(fora).filter((id) => !context.ids.has(id)).map((id) => `fora: the Dossiê has no claim ${id}`),
    ...missing.map((aspecto) => `no item says the ${aspecto} of anything in the model`),
  ];
}

// Why the shots of a model may not be drawn in motion yet, or null.
export function conferenceRefusal(dir, { modelo }, cores) {
  const arquivo = conferenceFile(modelo);
  const claims = claimsOf(dir);
  const read = readJson(videoPath(dir, arquivo));
  const conference = isObject(read) ? { fora: {}, ...read } : null;
  const problemas = conference ? problemsOf(conference, { ids: new Set(claims.map(({ id }) => id)), scripts: scriptsOf(dir, modelo), cores }) : [];
  const itens = Array.isArray(conference?.itens) ? conference.itens : [];
  const answered = new Set([...itens.map((item) => item?.afirmacao), ...Object.keys(isObject(conference?.fora) ? conference.fora : {})]);
  const faltam = claims.filter((claim) => saysHowItLooks(claim) && !answered.has(claim.id)).map(({ id, frase }) => ({ afirmacao: id, frase }));
  if (conference && problemas.length === 0 && faltam.length === 0) return null;
  return {
    reason: 'model-not-checked', modelo, arquivo, problemas, faltam, message: `hold the model against the Dossiê before it is drawn in motion: ${arquivo} has every part with what the Dossiê says and what the model has, and answers each claim in faltam`,
  };
}

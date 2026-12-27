// The numbers of one `animacao` shot (ADR 0037). The Animador 3D writes `animacoes/<modelo>/numeros-NN.json`:
//
//   contexto    in which light and which framing the shot is, so the right standards are compared
//   destaques   what must stand out, and at which second: the studio measures how far it does
//   valores     what only the scripts know (a roughness, an amplitude), under the names of the standards
//   motivos     why a value is outside what was approved
//
// The studio adds what Blender and the pictures say, and keeps it all with the drawing. The file is no part
// of the model, so writing in it leaves a judged draft as it was.
import fs from 'node:fs';
import path from 'node:path';
import { animationShot, modelFolder, twoDigits } from './animacao-cena.mjs';
import {
  gridOf, highlightMeasure, lightMeasures, namesIn, pictureOfFile, picturesOfFolder, sceneMeasures,
} from './animacao-medidas.mjs';
import {
  compared, isValue, readPadroes, standardsFor,
} from './animacao-padroes.mjs';
import { isAnimation, REALISTA } from './animacao-plano.mjs';
import { measuredPoints } from './animacao-pontos.mjs';
import { lastDrawingOf, progressOf, readRegistro, standingPointsOf } from './animacao-rodadas.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { NARRADO_FPS } from './plano-narrado.mjs';
import { readPlano } from './plano.mjs';
import {
  isNonNegativeNumber, isObject, isText, readJson,
} from './valores.mjs';
import { findVideo } from './video.mjs';

const FIELDS = ['contexto', 'destaques', 'valores', 'motivos'];
const LIGHTS = ['dia', 'nublado', 'entardecer', 'noite', 'estudio', 'interior'];

export const numbersFile = ({ modelo, cena }) => `${modelFolder(modelo)}/numeros-${twoDigits(cena)}.json`;

const isPart = (value) => typeof value === 'number' && value >= 0 && value <= 1;
const isSpot = (part) => isText(part) || (Array.isArray(part) && part.length > 0 && (part.every(isText) || (part.length === 4 && part.every(isPart) && part[2] > 0 && part[3] > 0)));

function highlightProblem(one, { segundos }) {
  if (!isObject(one) || !isSpot(one.objeto)) return 'a highlight needs its objeto: the name it has in the model, a list of names, or its place in the picture as [x, y, width, height], in parts from 0 to 1';
  if (one.contra !== undefined && !isSpot(one.contra)) return 'contra must be what the highlight stands out from, a name of the model or a place in the picture';
  return isNonNegativeNumber(one.segundo) && one.segundo <= segundos ? null : `segundo must be a second of the shot, 0 to ${segundos}, when the highlight is said`;
}

function numbersProblems(numbers, shot) {
  if (!isObject(numbers)) return ['it must be a JSON object with contexto and destaques'];
  const {
    contexto, destaques, valores, motivos,
  } = { destaques: [], valores: [], motivos: {}, ...numbers };
  const unknown = Object.keys(numbers).find((key) => !FIELDS.includes(key));
  return [
    unknown && `${unknown} is not one of its fields (${FIELDS.join(', ')})`,
    !LIGHTS.includes(contexto?.luz) && `contexto.luz must be one of: ${LIGHTS.join(', ')}`,
    !isText(contexto?.plano) && 'contexto.plano must say what is framed, in the words the standards use when one fits ("barco inteiro")',
    contexto?.assunto !== undefined && !isText(contexto.assunto) && 'contexto.assunto must say what the shot is about, in words ("mar agitado")',
    ...(Array.isArray(destaques) ? destaques.map((one) => highlightProblem(one, shot)) : ['destaques must be a list']),
    shot.nivel !== REALISTA && Array.isArray(destaques) && destaques.length === 0 && 'destaques must name at least one thing the viewer has to see, with its segundo: a maquette is refused most often because it does not stand out',
    !(Array.isArray(valores) && valores.every((value) => isObject(value) && isText(value.parametro) && isValue(value.valor) && isText(value.unidade))) && 'valores must list {parametro, valor (a number or #RRGGBB), unidade}',
    !(isObject(motivos) && Object.values(motivos).every(isText)) && 'motivos must be an object: each parametro outside what was approved, with the reason',
  ].filter(Boolean);
}

// The numbers of a shot, or {problemas} when they are missing or wrong.
export function readNumbers(dir, shot) {
  const numbers = readJson(videoPath(dir, numbersFile(shot)));
  const problemas = numbers === undefined ? ['it is not there, or it is not valid JSON'] : numbersProblems(numbers, shot);
  return problemas.length > 0 ? { problemas } : { numbers: { destaques: [], valores: [], motivos: {}, ...numbers } };
}

// Why a shot may not be drawn in motion yet, or null.
export function numbersRefusal(dir, shot) {
  const { problemas } = readNumbers(dir, shot);
  if (!problemas) return null;
  const arquivo = numbersFile(shot);
  return {
    reason: 'numbers-not-written', cena: shot.cena, arquivo, problemas, message: `write ${arquivo} before the shot is drawn in motion: its light and its framing (contexto) and what must stand out, with its second (destaques), so the studio measures it before the Crítico de 3D does`,
  };
}

const contextOf = (shot, numbers) => ({ nivel: shot.nivel, ...(shot.desenho && { motor: shot.desenho.motor }), ...numbers?.contexto });

const frameAt = (segundo, { noQuadro }) => Math.min(noQuadro, 1 + Math.round(segundo * NARRADO_FPS));
const secondOf = (frame) => Math.round(((frame - 1) / NARRADO_FPS) * 1000) / 1000;

// What Blender is asked to say of the scene, for the frames that are drawn.
export function askedOfBlender({ dir, tamanho }, shot, frames) {
  const { numbers } = readNumbers(dir, shot);
  const drawn = new Set(frames);
  const nearest = (frame) => (drawn.has(frame) ? frame : frames.find((other) => Math.abs(other - frame) <= 1));
  const destaques = (numbers?.destaques ?? []).map((one) => ({ ...one, quadro: nearest(frameAt(one.segundo, shot)) })).filter(({ quadro }) => quadro !== undefined);
  return {
    numbers,
    destaques,
    medir: {
      grade: gridOf(tamanho),
      quadros: [...new Set([frames[0], frames.at(-1)])],
      destaques: destaques.map(({ objeto, contra, quadro }) => ({ quadro, objeto: namesIn(objeto), contra: namesIn(contra) })),
    },
  };
}

// Every measure of a drawing beside its standard: what Blender said of the scene (`numeros`), what the
// pictures show (`pasta` with one file for each of `frames`, or the `arquivos` of stills) and what the
// Animador 3D wrote.
export function measuresOf(context, shot, {
  asked, numeros, pasta, arquivos, frames, fps,
}) {
  const { dir, ffmpeg, tamanho } = context;
  const { numbers, destaques } = asked;
  const pictures = pasta ? picturesOfFolder(ffmpeg, pasta, { tamanho, quadros: frames.length }) : arquivos.map((file) => pictureOfFile(ffmpeg, videoPath(dir, file), tamanho));
  const seen = pictures.filter(Boolean);
  const contexto = contextOf(shot, numbers);
  const highlights = destaques.flatMap((one, index) => {
    const picture = pictures[frames.indexOf(one.quadro)];
    return picture ? [highlightMeasure(picture, one, { mascara: numeros?.mascaras?.[index], tamanho })] : [];
  });
  const { document } = readPadroes(dir);
  const medidas = compared(document ?? { padroes: [] }, contexto, [
    ...lightMeasures(seen, {
      tamanho, segundos: frames.map(secondOf), fps, isRealistic: shot.nivel === REALISTA,
    }),
    ...highlights,
    ...sceneMeasures(numeros, NARRADO_FPS),
    ...(numbers?.valores ?? []),
  ]).map((medida) => ({ ...medida, ...(numbers?.motivos[medida.parametro] && { motivo: numbers.motivos[medida.parametro] }) }));
  return { contexto, medidas };
}

const shownStandard = ({
  parametro, contexto, unidade, padrao, faixaAprovada, reprovados = [], nota,
}) => ({
  parametro, contexto, unidade, padrao, ...(faixaAprovada && { faixaAprovada }), ...(reprovados.length > 0 && { reprovados: [...new Set(reprovados.map(({ valor }) => JSON.stringify(valor)))].map((valor) => JSON.parse(valor)) }), ...(nota && { nota }),
});

// `numeros-da-cena`: the standards that hold in a shot, what its last drawing measured, and which points of
// the Crítico de 3D the measures close. The Animador 3D reads it before it builds, the Crítico before it
// judges.
export function numerosDaCena(folder, projetoNome, videoNome, cenaText) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { checked: false, ...found.refusal };
  const { projeto, video, dir } = found;
  const refuse = (refusal) => ({ checked: false, projeto, video, ...refusal });
  const { data: document, reason } = readPlano(dir);
  if (reason) return refuse({ reason });
  const cena = Number(cenaText);
  if (!isAnimation(document.cenas?.[cena - 1])) return refuse({ reason: 'not-animacao-shot', cena: cenaText });
  const registro = readRegistro(dir);
  if (registro.refusal) return refuse(registro.refusal);
  const { document: padroes, problem } = readPadroes(dir);
  if (problem) return refuse({ reason: 'invalid-padroes', message: problem });
  const shot = animationShot({ dir, document }, cena);
  const progress = progressOf(registro, shot);
  const last = lastDrawingOf(progress);
  const { numbers, problemas } = readNumbers(dir, shot);
  const arquivo = numbersFile(shot);
  const contexto = { ...(last?.contexto ?? {}), ...contextOf(shot, numbers) };
  return {
    checked: true,
    projeto,
    video,
    cena,
    contexto,
    numeros: { arquivo, ...(problemas && { falta: problemas }) },
    padroes: standardsFor(padroes, contexto).map(shownStandard),
    ...(last && { desenho: last.arquivo, medidas: last.medidas ?? [], pontos: measuredPoints(standingPointsOf(progress, last), last.medidas) }),
  };
}

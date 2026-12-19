import fs from 'node:fs';
import path from 'node:path';
import { readInput } from './creditos.mjs';
import { CURVA_DE_RETENCAO, PLANO } from './layout.mjs';
import { RETENCAO_DIFERENCA_DO_ARQUIVO_SEGUNDOS, RETENCAO_NOVA_TENTATIVA_DIAS, LEITURA_CONFERIR_APOS_DIAS } from './limites.mjs';
import { narradoShotReference } from './plano-narrado.mjs';
import {
  comparisonOf, dropsOf, isAudienceList, isRelativeList, missingPartsOf, openingOf, sceneAt, scenesOf,
} from './retencao.mjs';
import { videoPath } from './narracao-estagio.mjs';
import {
  isIsoDate, isObject, isPositiveNumber, nowOf, readJson,
} from './valores.mjs';
import { findVideo, readVideoRecord } from './video.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;
const SCHEMA_VERSION = 1;
export const READ_CURVE = 'lida';
export const FEW_VIEWS = 'poucas-visualizacoes';
const SITUATIONS = [READ_CURVE, FEW_VIEWS];
const CURVE_FIELDS = ['audiencia', 'relativa', 'duracaoPublicadaSeg'];
const INPUT_FIELDS = [...CURVE_FIELDS, 'poucasVisualizacoes', 'em'];
const OWN_CALCULATION = ['abertura', 'quedas', 'comparacao'];
const RAW_FIELDS = ['audiencia', 'relativa'];

const refuse = (reason, extra = {}) => ({ recorded: false, reason, ...extra });

const summaryOf = (stored) => Object.fromEntries(Object.entries(stored).filter(([key]) => !RAW_FIELDS.includes(key)));

const isStoredCurve = (stored) => isObject(stored)
  && SITUATIONS.includes(stored.situacao)
  && (stored.situacao === FEW_VIEWS
    ? isIsoDate(stored.tentadaEm) && isIsoDate(stored.tentarDeNovoApos)
    : isIsoDate(stored.lidaEm) && isAudienceList(stored.audiencia) && Array.isArray(stored.quedas));

const storedCurveOf = (dir) => {
  const stored = readJson(videoPath(dir, CURVA_DE_RETENCAO));
  return isStoredCurve(stored) ? stored : null;
};

export function retentionOf(dir) {
  const stored = storedCurveOf(dir);
  return stored ? summaryOf(stored) : null;
}

export function forgetRetention(dir) {
  const file = videoPath(dir, CURVA_DE_RETENCAO);
  if (!fs.existsSync(file)) return false;
  fs.rmSync(file);
  return true;
}

export const NO_CURVE = 'sem-curva';

export function retentionDue(dir, now, { numbersRead }) {
  const stored = storedCurveOf(dir);
  if (!stored) return numbersRead ? { motivo: NO_CURVE, desde: null } : null;
  if (stored.situacao === FEW_VIEWS) {
    return now.getTime() >= Date.parse(stored.tentarDeNovoApos) ? { motivo: FEW_VIEWS, desde: stored.tentadaEm } : null;
  }
  return Date.parse(stored.lidaEm) <= now.getTime() - LEITURA_CONFERIR_APOS_DIAS * DAY_MS ? { motivo: 'a-conferir', desde: stored.lidaEm } : null;
}

function inputProblem(input) {
  const hasCurve = CURVE_FIELDS.some((key) => key in input);
  if ('poucasVisualizacoes' in input) {
    if (input.poucasVisualizacoes !== true) return 'poucasVisualizacoes must be true';
    return hasCurve ? `poucasVisualizacoes goes alone: a Vídeo with too few views has no ${CURVE_FIELDS.join(', ')}` : null;
  }
  const missing = CURVE_FIELDS.find((key) => !(key in input));
  if (missing) return `${missing} is missing: give ${CURVE_FIELDS.join(', ')}, or poucasVisualizacoes`;
  if (!isAudienceList(input.audiencia)) return 'audiencia must be a list of 100 numbers, 0 or more, one for each hundredth of the Vídeo, null for a part YouTube did not give';
  if (!isRelativeList(input.relativa)) return 'relativa must be a list of 100 numbers from 0 to 1, one for each hundredth of the Vídeo, null for a part YouTube did not give';
  if (!isPositiveNumber(input.duracaoPublicadaSeg)) return 'duracaoPublicadaSeg must be the length of the published Vídeo in seconds, a number above 0';
  return null;
}

function videoRefusal(found, record) {
  if (found.tipo !== 'narrado') return refuse('not-narrado');
  return record.url == null ? refuse('not-published', { message: 'a curve is read for a Vídeo she already published: record its link first' }) : null;
}

function sceneSourceOf(dir, publishedSeconds) {
  const reference = narradoShotReference(dir);
  if (reference.reason) return { entregaSeg: null, reason: reference.reason };
  const sameLength = Math.abs(reference.duracao - publishedSeconds) <= RETENCAO_DIFERENCA_DO_ARQUIVO_SEGUNDOS;
  if (!sameLength) return { entregaSeg: reference.duracao, reason: 'comprimento-diferente' };
  const scenes = scenesOf(readJson(path.join(dir, PLANO)));
  if (scenes.length === 0) return { entregaSeg: reference.duracao, reason: 'no-plano' };
  return { entregaSeg: reference.duracao, scenes, palavras: reference.palavras };
}

function messageOf({ faltam, source }) {
  const told = ['The curve is recorded with its drops. The calculation of the drops is the studio\'s own, made from the values YouTube gave: say so when you tell her.'];
  if (faltam.length > 0) told.push(`YouTube gave no value for part ${faltam.join(', ')}: say which parts are missing, no drop is calculated across them.`);
  if (source.reason === 'comprimento-diferente') told.push(`The published file lasts ${source.publishedSeconds} s and the Entrega lasts ${source.entregaSeg} s: tell her the file she published is not the one the studio delivered, and name no scene.`);
  else if (source.reason) told.push(`No scene is named (${source.reason}): tell her the seconds only.`);
  return told.join(' ');
}

function readCurve(dir, input, readAt) {
  const publishedSeconds = input.duracaoPublicadaSeg;
  const source = sceneSourceOf(dir, publishedSeconds);
  const quedas = dropsOf(input.audiencia, input.relativa, publishedSeconds)
    .map((drop) => ({ ...drop, cena: source.scenes ? sceneAt(source.scenes, source.palavras, drop.segundo) : null }));
  const faltam = missingPartsOf(input.audiencia);
  const stored = {
    schemaVersion: SCHEMA_VERSION,
    situacao: READ_CURVE,
    fonte: READ_CURVE,
    lidaEm: readAt,
    arquivoPublicado: {
      duracaoSeg: publishedSeconds,
      entregaSeg: source.entregaSeg,
      igual: source.entregaSeg === null ? null : source.reason !== 'comprimento-diferente',
    },
    motivoSemCena: source.reason ?? null,
    faltam,
    abertura: openingOf(input.audiencia, publishedSeconds),
    quedas,
    comparacao: comparisonOf(input.relativa),
    calculadoPeloEstudio: OWN_CALCULATION,
    audiencia: input.audiencia,
    relativa: input.relativa,
  };
  return { stored, message: messageOf({ faltam, source: { ...source, publishedSeconds } }) };
}

function fewViews(readAt) {
  const stored = {
    schemaVersion: SCHEMA_VERSION,
    situacao: FEW_VIEWS,
    tentadaEm: readAt,
    tentarDeNovoApos: new Date(Date.parse(readAt) + RETENCAO_NOVA_TENTATIVA_DIAS * DAY_MS).toISOString(),
  };
  return { stored, message: `YouTube gives no retention curve until a Vídeo has enough views. Tell her it is not available yet; the studio tries again after ${RETENCAO_NOVA_TENTATIVA_DIAS} days (conferir-leituras lists the Vídeo then).` };
}

export function registrarRetencao(folder, projetoNome, videoNome, inputText) {
  const { input, problem } = readInput(inputText, INPUT_FIELDS, []);
  const invalid = problem ?? (input && inputProblem(input)) ?? (input && 'em' in input && !isIsoDate(input.em) ? 'em must be a date (ISO), when the curve was read' : null);
  if (invalid) return refuse('invalid-input', { message: invalid });
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return refuse(found.refusal.reason, found.refusal);
  const { projeto, video, dir } = found;
  const { record, refusal: unreadable } = readVideoRecord(found);
  if (unreadable) return refuse(unreadable.reason, unreadable);
  const blocked = videoRefusal(found, record);
  if (blocked) return { ...blocked, projeto, video };

  const readAt = input.em ?? nowOf().toISOString();
  const { stored, message } = input.poucasVisualizacoes === true ? fewViews(readAt) : readCurve(dir, input, readAt);
  fs.writeFileSync(videoPath(dir, CURVA_DE_RETENCAO), `${JSON.stringify(stored, null, 2)}\n`);
  return {
    recorded: true, projeto, video, curvaDeRetencao: summaryOf(stored), message,
  };
}

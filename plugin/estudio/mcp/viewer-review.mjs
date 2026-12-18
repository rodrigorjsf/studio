import fs from 'node:fs';
import path from 'node:path';
import { apostaOf } from '../scripts/lib/aposta.mjs';
import {
  CODIGOS_DO_ESPECTADOR, VEREDITOS_DO_ESPECTADOR, placeProblem, planoToJudge, reasonsProblem,
} from '../scripts/lib/espectador.mjs';
import { parseFrontmatter } from '../scripts/lib/frontmatter.mjs';
import { kitOfVideo } from '../scripts/lib/kit.mjs';
import { NARRACAO_REGISTRO, PALAVRAS, VIDEO_DOC } from '../scripts/lib/layout.mjs';
import { isObject, isText, readJson } from '../scripts/lib/valores.mjs';
import { isShort, statusOf } from '../scripts/lib/video.mjs';
import {
  AGY_LABEL, AGY_MODEL, NO_TOOLS, agyCost, agyReadiness, prepareWorkFolder, promptWithInputs, refusedToolsNote, runAgyTask,
} from './antigravity.mjs';
import { refuseInput, requireVideoFolder } from './outputs.mjs';
import { Refusal } from './refusal.mjs';

export const VIEWER_STAGES = ['plano'];

const PERSONA_FILE = new URL('../agents/critico-do-espectador.md', import.meta.url);
const WORK_FOLDER_PREFIX = 'estudio-espectador-';
const AGY_TIME_LIMIT_MS = 600000;

const VERDICT_SCHEMA = {
  type: 'object',
  properties: {
    veredito: { type: 'string', enum: VEREDITOS_DO_ESPECTADOR },
    resumo: { type: 'string' },
    motivos: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          codigo: { type: 'string', enum: CODIGOS_DO_ESPECTADOR },
          cena: { type: 'integer' },
          motivo: { type: 'string' },
        },
        required: ['codigo', 'cena', 'motivo'],
      },
    },
    comentarios: { type: 'array', items: { type: 'string' } },
  },
  required: ['veredito', 'resumo', 'motivos', 'comentarios'],
};

const wordsDuring = (palavras, { inicio, fim }) => palavras.filter(({ s }) => s >= inicio && s < fim).map(({ w }) => w).join(' ');

function shotOf(cena, index, palavras) {
  return {
    cena: index + 1,
    inicio: cena.inicio,
    fim: cena.fim,
    tipo: cena.tipo,
    visual: cena.visual,
    texto: cena.texto ?? null,
    narracao: wordsDuring(palavras, cena),
  };
}

const PLANO_REFUSALS = {
  'no-plano': 'The Vídeo folder has no plano.json, so there is no Plano to judge.',
  'invalid-plano': 'The Plano of the Vídeo is damaged or lists no shots, so there is nothing to judge.',
};

function requireAskable(record, folder) {
  if (!fs.existsSync(path.join(folder, NARRACAO_REGISTRO))) throw new Refusal('not-narrado', 'The Vídeo folder holds no locked Narração, so it is not a Narrado Vídeo and has no Plano of a shot list to judge.');
  if (isShort(record)) throw new Refusal('short-video', 'A Short\'s Plano is not judged by the Crítico do espectador.');
  const status = statusOf(record);
  if (status !== 'Planejamento') throw new Refusal('not-planejamento', `The Vídeo is in ${status}: only a Vídeo in Planejamento is asked for a verdict on its Plano.`, { status });
}

function recordOf(folder) {
  try {
    return parseFrontmatter(fs.readFileSync(path.join(folder, VIDEO_DOC), 'utf8'));
  } catch {
    throw new Refusal('invalid-document', 'The folder has no readable video.md, so it is not the folder of a Vídeo.');
  }
}

function inputsOf(folder, etapa) {
  const record = recordOf(folder);
  requireAskable(record, folder);
  const { plano, reason } = planoToJudge(folder);
  if (reason) throw new Refusal(reason, PLANO_REFUSALS[reason]);
  const palavras = readJson(path.join(folder, PALAVRAS));
  if (!Array.isArray(palavras)) throw new Refusal('no-transcricao', 'The Vídeo folder has no transcription of its Narração, so the words over each shot are unknown.');
  const aposta = apostaOf(record);
  const registro = readJson(path.join(folder, NARRACAO_REGISTRO));
  return {
    etapa,
    tema: record.tema ?? null,
    foco: record.foco ?? null,
    aposta: aposta && { promessa: aposta.promessa, titulos: aposta.titulos, frase: aposta.frase },
    duracaoSeg: registro?.duracaoSeg ?? plano.cenas.at(-1).fim,
    template: kitOfVideo(folder)?.canal?.template ?? null,
    cenas: plano.cenas.map((cena, index) => shotOf(cena, index, palavras)),
  };
}

function requestOf(args) {
  const { folder, etapa } = args;
  requireVideoFolder(folder);
  if (!VIEWER_STAGES.includes(etapa)) throw refuseInput(`etapa must be one of: ${VIEWER_STAGES.join(', ')}.`);
  return { folder, etapa };
}

function agyTimeLimitMs(environment) {
  const configured = Number(environment.ESTUDIO_AGY_TIMEOUT_MS);
  return configured > 0 ? configured : AGY_TIME_LIMIT_MS;
}

function verdictOf(output, sceneCount) {
  if (!isObject(output) || !VEREDITOS_DO_ESPECTADOR.includes(output.veredito) || !isText(output.resumo)) return null;
  const { motivos, comentarios } = output;
  if (!Array.isArray(comentarios) || !comentarios.every(isText)) return null;
  if (reasonsProblem(output.veredito, motivos) !== null || placeProblem(motivos, 'plano', sceneCount) !== null) return null;
  return {
    veredito: output.veredito, resumo: output.resumo.trim(), motivos, comentarios: comentarios.map((comment) => comment.trim()),
  };
}

const unreadable = (deniedTools) => ({
  reason: 'unreadable',
  message: `${AGY_LABEL} answered without a verdict the studio can read${refusedToolsNote(deniedTools ?? [])}.`,
});

async function askAgy({ binary, prompt, workFolder, environment, sceneCount }) {
  const startedAt = Date.now();
  const outcome = await runAgyTask({
    binary, prompt, schema: VERDICT_SCHEMA, folder: workFolder, tools: NO_TOOLS, timeLimitMs: agyTimeLimitMs(environment), environment,
  });
  if (outcome.output === undefined) return { reason: outcome.reason, message: outcome.message };
  const verdict = verdictOf(outcome.output, sceneCount);
  if (!verdict) return unreadable(outcome.deniedTools);
  return { verdict, segundos: Math.round((Date.now() - startedAt) / 1000) };
}

const claudeJudges = ({ reason, message }, workFolder, inputs) => ({
  ok: true,
  instrumento: 'claude',
  semAssistir: true,
  reason,
  message: `${message} A Claude agent judges instead, from the same inputs, and its verdict advises and never blocks: spawn the Crítico do espectador on the folder, and record its verdict with semAssistir true.`,
  etapa: inputs.etapa,
  folder: workFolder,
});

export async function judgeAsViewer(args, environment) {
  const { folder, etapa } = requestOf(args);
  const inputs = inputsOf(folder, etapa);
  const prompt = promptWithInputs(PERSONA_FILE, inputs);
  const workFolder = prepareWorkFolder(inputs, { prefix: WORK_FOLDER_PREFIX });
  const agy = await agyReadiness(environment);
  if (!agy.ready) return claudeJudges(agy, workFolder, inputs);
  const asked = await askAgy({
    binary: agy.binary, prompt, workFolder, environment, sceneCount: inputs.cenas.length,
  });
  if (!asked.verdict) return claudeJudges(asked, workFolder, inputs);
  fs.rmSync(workFolder, { recursive: true, force: true });
  return {
    ok: true,
    instrumento: 'agy',
    model: AGY_MODEL,
    semAssistir: false,
    etapa,
    ...asked.verdict,
    custo: { tokens: 0, segundos: asked.segundos },
    cost: agyCost(),
  };
}

import fs from 'node:fs';
import path from 'node:path';
import { apostaOf } from '../scripts/lib/aposta.mjs';
import {
  CODIGOS_DO_ESPECTADOR, VEREDITOS_DO_ESPECTADOR, placeProblem, planoToJudge, reasonsProblem,
} from '../scripts/lib/espectador.mjs';
import { parseFrontmatter } from '../scripts/lib/frontmatter.mjs';
import { kitOfVideo } from '../scripts/lib/kit.mjs';
import {
  NARRACAO_REGISTRO, PALAVRAS, PLANO, VIDEO_DOC,
} from '../scripts/lib/layout.mjs';
import { measuresOf } from '../scripts/lib/medidas.mjs';
import { firstMinuteOf, previewIsJoined, readPreview } from '../scripts/lib/previa.mjs';
import { runTool } from '../scripts/lib/programa.mjs';
import { BUILDING } from '../scripts/lib/revisao.mjs';
import { isObject, isText, readJson } from '../scripts/lib/valores.mjs';
import { isShort, statusOf } from '../scripts/lib/video.mjs';
import {
  AGY_LABEL, AGY_MODEL, NO_TOOLS, agyCost, agyReadiness, prepareWorkFolder, promptWithInputs, refusedToolsNote, runAgyTask,
} from './antigravity.mjs';
import { refuseInput, requireVideoFolder } from './outputs.mjs';
import { ffmpegProgram } from './programs.mjs';
import { Refusal } from './refusal.mjs';
import { agyCopyOf } from './review-copy.mjs';
import { withoutKeys } from './services.mjs';

export const VIEWER_STAGES = ['plano', 'previa'];

const PREVIEW_VIDEO = 'video.mp4';
const FRAME_FOLDER = 'quadros';
const FRAME_PATTERN = 'quadro-%02d.jpg';
const FRAME_EVERY_SECONDS = 3;
const FRAME_WIDTH = 640;
const MEASURES_FOLDER = 'medidas';

const PERSONA_FILE = new URL('../agents/critico-do-espectador.md', import.meta.url);
const WORK_FOLDER_PREFIX = 'estudio-espectador-';
const AGY_TIME_LIMIT_MS = 600000;

const PLACE_OF_STAGE = { plano: 'cena', previa: 'segundo' };

const verdictSchemaOf = (etapa) => ({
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
          [PLACE_OF_STAGE[etapa]]: { type: 'integer' },
          motivo: { type: 'string' },
        },
        required: ['codigo', PLACE_OF_STAGE[etapa], 'motivo'],
      },
    },
    comentarios: { type: 'array', items: { type: 'string' } },
    ...(etapa === 'previa' && { watched: { type: 'boolean' } }),
  },
  required: ['veredito', 'resumo', 'motivos', 'comentarios', ...(etapa === 'previa' ? ['watched'] : [])],
});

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

const REQUIRED_STAGE_STATUS = {
  plano: (status) => (status === 'Planejamento' ? null : { reason: 'not-planejamento', message: `The Vídeo is in ${status}: only a Vídeo in Planejamento is asked for a verdict on its Plano.` }),
  previa: (status) => (BUILDING.has(status) ? null : { reason: 'not-building', message: `The Vídeo is in ${status}: only a Vídeo being built is asked for a verdict on its preview.` }),
};

function requireAskable(record, folder, etapa) {
  if (!fs.existsSync(path.join(folder, NARRACAO_REGISTRO))) throw new Refusal('not-narrado', 'The Vídeo folder holds no locked Narração, so it is not a Narrado Vídeo and has no shot list or preview to judge.');
  if (isShort(record)) throw new Refusal('short-video', 'A Short is not judged by the Crítico do espectador at the Plano or at the preview.');
  const status = statusOf(record);
  const wrong = REQUIRED_STAGE_STATUS[etapa](status);
  if (wrong) throw new Refusal(wrong.reason, wrong.message, { status });
}

function recordOf(folder) {
  try {
    return parseFrontmatter(fs.readFileSync(path.join(folder, VIDEO_DOC), 'utf8'));
  } catch {
    throw new Refusal('invalid-document', 'The folder has no readable video.md, so it is not the folder of a Vídeo.');
  }
}

function requireCurrentPreview(folder) {
  const preview = readPreview(folder);
  if (!preview) throw new Refusal('no-previa', 'The Vídeo has no preview yet: plan it with previa-do-render, render it and join it with juntar-previa first.');
  const estudio = path.resolve(folder, '..', '..', '..', '..');
  if (firstMinuteOf(estudio, folder)?.resumo !== preview.impressao.resumo) throw new Refusal('stale-previa', 'The first minute changed since the preview was made: plan and render the preview again.');
  if (!previewIsJoined(folder, preview)) throw new Refusal('previa-not-ready', 'The preview is planned but its file is not joined yet: render it and join it with juntar-previa first.');
  return preview;
}

function judgedWork(folder, etapa) {
  if (etapa === 'plano') {
    const { plano, reason } = planoToJudge(folder);
    if (reason) throw new Refusal(reason, PLANO_REFUSALS[reason]);
    return { shots: plano.cenas, limit: plano.cenas.length, lasts: readJson(path.join(folder, NARRACAO_REGISTRO))?.duracaoSeg ?? plano.cenas.at(-1).fim };
  }
  const preview = requireCurrentPreview(folder);
  const { cenas } = readJson(path.join(folder, PLANO));
  return {
    shots: cenas.filter((cena) => cena.inicio < preview.duracaoSeg), limit: preview.duracaoSeg, lasts: preview.duracaoSeg, preview,
  };
}

function inputsOf(folder, etapa) {
  const record = recordOf(folder);
  requireAskable(record, folder, etapa);
  const { shots, limit, lasts, preview } = judgedWork(folder, etapa);
  const palavras = readJson(path.join(folder, PALAVRAS));
  if (!Array.isArray(palavras)) throw new Refusal('no-transcricao', 'The Vídeo folder has no transcription of its Narração, so the words over each shot are unknown.');
  const aposta = apostaOf(record);
  return {
    limit,
    previewFile: preview && path.join(folder, ...preview.arquivo.split('/')),
    inputs: {
      etapa,
      tema: record.tema ?? null,
      foco: record.foco ?? null,
      aposta: aposta && { promessa: aposta.promessa, titulos: aposta.titulos, frase: aposta.frase },
      duracaoSeg: lasts,
      template: kitOfVideo(folder)?.canal?.template ?? null,
      cenas: shots.map((cena, index) => shotOf(cena, index, palavras)),
      ...(preview && { video: PREVIEW_VIDEO }),
    },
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

function verdictOf(output, { etapa, limit }) {
  if (!isObject(output) || !VEREDITOS_DO_ESPECTADOR.includes(output.veredito) || !isText(output.resumo)) return null;
  const { motivos, comentarios } = output;
  if (!Array.isArray(comentarios) || !comentarios.every(isText)) return null;
  if (reasonsProblem(output.veredito, motivos, etapa) !== null || placeProblem(motivos, etapa, limit) !== null) return null;
  return {
    veredito: output.veredito, resumo: output.resumo.trim(), motivos, comentarios: comentarios.map((comment) => comment.trim()),
  };
}

const unreadable = (deniedTools) => ({
  reason: 'unreadable',
  message: `${AGY_LABEL} answered without a verdict the studio can read${refusedToolsNote(deniedTools ?? [])}.`,
});

const unwatched = (summary) => ({
  reason: 'unwatched',
  message: `${AGY_LABEL} could not open or watch the preview, so it gave no verdict: ${String(summary ?? '').replace(/\s+/g, ' ').trim().slice(0, 300)}`,
});

function placePreview(previewFile, workFolder) {
  const copy = path.join(workFolder, PREVIEW_VIDEO);
  try {
    fs.linkSync(previewFile, copy);
  } catch {
    fs.copyFileSync(previewFile, copy);
  }
}

async function askAgy({
  binary, prompt, workFolder, environment, etapa, limit, previewFile,
}) {
  const startedAt = Date.now();
  const copy = etapa === 'previa' ? await agyCopyOf({ renderFile: previewFile, durationSeconds: limit, environment }) : null;
  if (copy?.tooLarge) return { reason: 'too-large', message: copy.tooLarge };
  try {
    if (copy) placePreview(copy.file, workFolder);
    const outcome = await runAgyTask({
      binary, prompt, schema: verdictSchemaOf(etapa), folder: workFolder, tools: NO_TOOLS, timeLimitMs: agyTimeLimitMs(environment), environment,
    });
    if (outcome.output === undefined) return { reason: outcome.reason, message: outcome.message };
    if (etapa === 'previa' && outcome.output?.watched === false) return unwatched(outcome.output.resumo);
    const verdict = etapa === 'previa' && outcome.output?.watched !== true ? null : verdictOf(outcome.output, { etapa, limit });
    if (!verdict) return unreadable(outcome.deniedTools);
    return { verdict, segundos: Math.round((Date.now() - startedAt) / 1000) };
  } finally {
    copy?.discard();
  }
}

function watchedThroughFramesAndMeasures({ previewFile, workFolder, environment }) {
  const ffmpeg = ffmpegProgram('ffmpeg', environment);
  const ffprobe = ffmpegProgram('ffprobe', environment);
  if (!ffmpeg || !ffprobe) return { quadros: [], medidas: null };
  placePreview(previewFile, workFolder);
  const video = path.join(workFolder, PREVIEW_VIDEO);
  fs.mkdirSync(path.join(workFolder, FRAME_FOLDER), { recursive: true });
  const drawn = runTool(ffmpeg, [
    '-v', 'error', '-y', '-i', video, '-an', '-vf', `fps=1/${FRAME_EVERY_SECONDS},scale=${FRAME_WIDTH}:-2`, path.join(workFolder, FRAME_FOLDER, FRAME_PATTERN),
  ], { encoding: 'utf8', env: withoutKeys(environment) });
  const measured = measuresOf({ ffmpeg, ffprobe, file: video });
  fs.rmSync(video, { force: true });
  fs.rmSync(path.join(workFolder, MEASURES_FOLDER), { recursive: true, force: true });
  const frames = drawn.status === 0 ? fs.readdirSync(path.join(workFolder, FRAME_FOLDER)).sort() : [];
  return {
    quadros: frames.map((name, index) => ({ segundo: index * FRAME_EVERY_SECONDS, arquivo: `${FRAME_FOLDER}/${name}` })),
    medidas: measured && {
      pretos: measured.picture?.pretos ?? [],
      congelados: measured.picture?.congelados ?? [],
      silencios: measured.audio?.silencios ?? [],
      loudnessIntegrado: measured.audio?.loudnessIntegrado ?? null,
    },
  };
}

function claudeJudges({ reason, message }, workFolder, { inputs, previewFile, environment }) {
  const { video, ...forClaude } = inputs;
  const claudeInputs = inputs.etapa === 'previa'
    ? { ...forClaude, ...watchedThroughFramesAndMeasures({ previewFile, workFolder, environment }) }
    : inputs;
  prepareWorkFolder(claudeInputs, { keptFolder: workFolder });
  return {
    ok: true,
    instrumento: 'claude',
    semAssistir: true,
    reason,
    message: `${message} A Claude agent judges instead, from the same inputs, and its verdict advises and never blocks: spawn the Crítico do espectador on the folder, and record its verdict with semAssistir true.`,
    etapa: inputs.etapa,
    folder: workFolder,
  };
}

export async function judgeAsViewer(args, environment) {
  const { folder, etapa } = requestOf(args);
  const { inputs, limit, previewFile } = inputsOf(folder, etapa);
  const prompt = promptWithInputs(PERSONA_FILE, inputs);
  const workFolder = prepareWorkFolder(inputs, { prefix: WORK_FOLDER_PREFIX });
  const fallback = (why) => claudeJudges(why, workFolder, { inputs, previewFile, environment });
  const agy = await agyReadiness(environment);
  if (!agy.ready) return fallback(agy);
  const asked = await askAgy({
    binary: agy.binary, prompt, workFolder, environment, etapa, limit, previewFile,
  });
  if (!asked.verdict) {
    fs.rmSync(path.join(workFolder, PREVIEW_VIDEO), { force: true });
    return fallback(asked);
  }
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

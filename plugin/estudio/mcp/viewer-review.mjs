import fs from 'node:fs';
import path from 'node:path';
import { apostaOf } from '../scripts/lib/aposta.mjs';
import {
  CODIGOS_DO_ESPECTADOR, VEREDITOS_DO_ESPECTADOR, placeProblem, planoToJudge, reasonsProblem, stageStatusRefusal,
} from '../scripts/lib/espectador.mjs';
import { nfc } from '../scripts/lib/estado.mjs';
import { parseFrontmatter } from '../scripts/lib/frontmatter.mjs';
import { kitOfVideo } from '../scripts/lib/kit.mjs';
import {
  NARRACAO_REGISTRO, PALAVRAS, PLANO, VIDEO_DOC,
} from '../scripts/lib/layout.mjs';
import { measuresOf } from '../scripts/lib/medidas.mjs';
import { lockOf } from '../scripts/lib/narracao-estagio.mjs';
import {
  currentOpinion, pointsOutsideProblem, pointsShapeProblem, versionOf,
} from '../scripts/lib/opiniao-do-espectador.mjs';
import { locateRender } from '../scripts/lib/pacote.mjs';
import { estudioOfVideoFolder } from '../scripts/lib/pastas.mjs';
import { currentPreview } from '../scripts/lib/previa.mjs';
import { runTool, scaledTimeLimitMs } from '../scripts/lib/programa.mjs';
import { isObject, isText, readJson } from '../scripts/lib/valores.mjs';
import { isShort, statusOf } from '../scripts/lib/video.mjs';
import {
  AGY_LABEL, AGY_MODEL, AGY_VIDEO_NAME, AGY_WATCH_TIME_LIMIT, NO_TOOLS, agyCost, agyReadiness, placeVideoForAgy, prepareWorkFolder, promptWithInputs, refusedToolsNote, runAgyTask,
} from './antigravity.mjs';
import { refuseInput, requireVideoFolder } from './outputs.mjs';
import { ffmpegProgram } from './programs.mjs';
import { Refusal } from './refusal.mjs';
import { agyCopyOf } from './review-copy.mjs';
import { withoutKeys } from './services.mjs';

export const VIEWER_STAGES = ['plano', 'previa', 'render'];

const FRAME_FOLDER = 'quadros';
const FRAME_PATTERN = 'quadro-%02d.jpg';
const FRAME_EVERY_SECONDS = 3;
const MOST_FRAMES = 100;
const FRAME_WIDTH = 640;
const MEASURES_FOLDER = 'medidas';

const PERSONA_FILE = new URL('../agents/critico-do-espectador.md', import.meta.url);
const WORK_FOLDER_PREFIX = 'estudio-espectador-';
const AGY_TIME_LIMIT_MS = 600000;

const STAGES = {
  plano: { place: 'cena', list: 'motivos', watchesVideo: false, advises: false },
  previa: { place: 'segundo', list: 'motivos', watchesVideo: true, advises: false },
  render: { place: 'segundo', list: 'pontos', watchesVideo: true, advises: true },
};

const verdictSchemaOf = (etapa) => {
  const {
    place, list, watchesVideo, advises,
  } = STAGES[etapa];
  return {
    type: 'object',
    properties: {
      ...(!advises && { veredito: { type: 'string', enum: VEREDITOS_DO_ESPECTADOR } }),
      resumo: { type: 'string' },
      [list]: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            codigo: { type: 'string', enum: CODIGOS_DO_ESPECTADOR },
            [place]: { type: 'integer' },
            motivo: { type: 'string' },
          },
          required: ['codigo', place, 'motivo'],
        },
      },
      comentarios: { type: 'array', items: { type: 'string' } },
      ...(watchesVideo && { watched: { type: 'boolean' } }),
    },
    required: [...(advises ? [] : ['veredito']), 'resumo', list, 'comentarios', ...(watchesVideo ? ['watched'] : [])],
  };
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

const STATUS_REFUSALS = {
  'not-planejamento': (status) => `The Vídeo is in ${status}: only a Vídeo in Planejamento is asked for a verdict on its Plano.`,
  'not-building': (status) => `The Vídeo is in ${status}: only a Vídeo being built is asked for a verdict on its preview or an opinion on its render.`,
};

const PREVIEW_REFUSALS = {
  'no-previa': 'The Vídeo has no preview yet: plan it with previa-do-render, render it and join it with juntar-previa first.',
  'stale-previa': 'The first minute changed since the preview was made: plan and render the preview again.',
  'previa-not-ready': 'The preview is planned but its file is not joined yet: render it and join it with juntar-previa first.',
};

function requireAskable(record, folder, etapa) {
  if (!fs.existsSync(path.join(folder, NARRACAO_REGISTRO))) throw new Refusal('not-narrado', 'The Vídeo folder holds no locked Narração, so it is not a Narrado Vídeo and has no shot list or preview to judge.');
  if (isShort(record)) throw new Refusal('short-video', 'A Short is not judged by the Crítico do espectador at the Plano, at the preview or on its render.');
  const wrong = stageStatusRefusal(etapa, statusOf(record));
  if (wrong) throw new Refusal(wrong.reason, STATUS_REFUSALS[wrong.reason](wrong.status), { status: wrong.status });
}

function recordOf(folder) {
  try {
    return parseFrontmatter(fs.readFileSync(path.join(folder, VIDEO_DOC), 'utf8'));
  } catch {
    throw new Refusal('invalid-document', 'The folder has no readable video.md, so it is not the folder of a Vídeo.');
  }
}

function requireCurrentPreview(folder) {
  const { preview, joined, reason } = currentPreview(estudioOfVideoFolder(folder), folder);
  const refused = reason ?? (joined ? null : 'previa-not-ready');
  if (refused) throw new Refusal(refused, PREVIEW_REFUSALS[refused]);
  return preview;
}

function judgedWork(folder, etapa, render) {
  if (etapa === 'plano') {
    const { plano, reason } = planoToJudge(folder);
    if (reason) throw new Refusal(reason, PLANO_REFUSALS[reason]);
    return { shots: plano.cenas, limit: plano.cenas.length, lasts: readJson(path.join(folder, NARRACAO_REGISTRO))?.duracaoSeg ?? plano.cenas.at(-1).fim };
  }
  if (etapa === 'render') {
    const { plano, reason } = planoToJudge(folder);
    if (reason) throw new Refusal(reason, PLANO_REFUSALS[reason]);
    const lock = lockOf(folder);
    if (!lock) throw new Refusal('narracao-not-locked', 'The Narração of the Vídeo is not locked, so the length of the Vídeo is not known.');
    return {
      shots: plano.cenas, limit: lock.duracaoSeg, lasts: lock.duracaoSeg, videoFile: render.file,
    };
  }
  const preview = requireCurrentPreview(folder);
  const { cenas } = readJson(path.join(folder, PLANO));
  return {
    shots: cenas.filter((cena) => cena.inicio < preview.duracaoSeg),
    limit: preview.duracaoSeg,
    lasts: preview.duracaoSeg,
    videoFile: path.join(folder, ...preview.arquivo.split('/')),
  };
}

function inputsOf(folder, etapa, render) {
  const record = recordOf(folder);
  requireAskable(record, folder, etapa);
  const {
    shots, limit, lasts, videoFile,
  } = judgedWork(folder, etapa, render);
  const palavras = readJson(path.join(folder, PALAVRAS));
  if (!Array.isArray(palavras)) throw new Refusal('no-transcricao', 'The Vídeo folder has no transcription of its Narração, so the words over each shot are unknown.');
  const aposta = apostaOf(record);
  return {
    limit,
    videoFile,
    inputs: {
      etapa,
      tema: record.tema ?? null,
      foco: record.foco ?? null,
      aposta: aposta && { promessa: aposta.promessa, titulos: aposta.titulos, frase: aposta.frase },
      duracaoSeg: lasts,
      template: kitOfVideo(folder)?.canal?.template ?? null,
      cenas: shots.map((cena, index) => shotOf(cena, index, palavras)),
      ...(videoFile && { video: AGY_VIDEO_NAME }),
    },
  };
}

const RENDER_OF_A_VERSION = 'The render must be the path of the MP4 of a version inside the Vídeo folder, such as revisao/v01/render.mp4.';

function renderOf(folder, render) {
  if (typeof render !== 'string' || path.extname(render).toLowerCase() !== '.mp4') throw refuseInput(RENDER_OF_A_VERSION);
  const located = locateRender(folder, render);
  if (located.reason === 'no-render') throw new Refusal('no-render', 'There is no render at that path in the Vídeo folder.');
  if (located.reason || !versionOf(nfc(located.relative))) throw refuseInput(RENDER_OF_A_VERSION);
  return { file: located.file, relative: nfc(located.relative) };
}

function requestOf(args) {
  const { folder, etapa } = args;
  requireVideoFolder(folder);
  if (!VIEWER_STAGES.includes(etapa)) throw refuseInput(`etapa must be one of: ${VIEWER_STAGES.join(', ')}.`);
  return { folder, etapa, render: etapa === 'render' ? renderOf(folder, args.render) : null };
}

function agyTimeLimitMs(environment, { etapa, limit }) {
  const configured = Number(environment.ESTUDIO_AGY_TIMEOUT_MS);
  if (configured > 0) return configured;
  return etapa === 'render' ? scaledTimeLimitMs(AGY_WATCH_TIME_LIMIT, limit) : AGY_TIME_LIMIT_MS;
}

function listProblem(output, { etapa, limit }) {
  const { advises, list } = STAGES[etapa];
  if (advises) return pointsShapeProblem(output[list]) ?? pointsOutsideProblem(output[list], limit);
  return reasonsProblem(output.veredito, output[list], etapa) ?? placeProblem(output[list], etapa, limit);
}

function verdictOf(output, { etapa, limit }) {
  const { advises, list } = STAGES[etapa];
  if (!isObject(output) || !isText(output.resumo)) return null;
  if (!advises && !VEREDITOS_DO_ESPECTADOR.includes(output.veredito)) return null;
  const { comentarios } = output;
  if (!Array.isArray(comentarios) || !comentarios.every(isText)) return null;
  if (listProblem(output, { etapa, limit }) !== null) return null;
  return {
    ...(!advises && { veredito: output.veredito }),
    resumo: output.resumo.trim(),
    [list]: output[list],
    comentarios: comentarios.map((comment) => comment.trim()),
  };
}

const unreadable = (deniedTools) => ({
  reason: 'unreadable',
  message: `${AGY_LABEL} answered without a verdict the studio can read${refusedToolsNote(deniedTools ?? [])}.`,
});

const unwatched = (summary) => ({
  reason: 'unwatched',
  message: `${AGY_LABEL} could not open or watch the video, so it gave no verdict: ${String(summary ?? '').replace(/\s+/g, ' ').trim().slice(0, 300)}`,
});

async function askAgy({
  binary, prompt, workFolder, environment, etapa, limit, videoFile,
}) {
  const startedAt = Date.now();
  const copy = STAGES[etapa].watchesVideo ? await agyCopyOf({ renderFile: videoFile, durationSeconds: limit, environment }) : null;
  if (copy?.tooLarge) return { reason: 'too-large', message: copy.tooLarge };
  try {
    if (copy) placeVideoForAgy(copy.file, workFolder);
    const outcome = await runAgyTask({
      binary, prompt, schema: verdictSchemaOf(etapa), folder: workFolder, tools: NO_TOOLS, timeLimitMs: agyTimeLimitMs(environment, { etapa, limit }), environment,
    });
    if (outcome.output === undefined) return { reason: outcome.reason, message: outcome.message };
    const { watchesVideo } = STAGES[etapa];
    if (watchesVideo && outcome.output?.watched === false) return unwatched(outcome.output.resumo);
    const verdict = watchesVideo && outcome.output?.watched !== true ? null : verdictOf(outcome.output, { etapa, limit });
    if (!verdict) return unreadable(outcome.deniedTools);
    return { verdict, segundos: Math.round((Date.now() - startedAt) / 1000) };
  } finally {
    copy?.discard();
  }
}

const frameEverySeconds = (seconds) => Math.max(FRAME_EVERY_SECONDS, Math.ceil(seconds / MOST_FRAMES));

function watchedThroughFramesAndMeasures({
  videoFile, workFolder, environment, seconds,
}) {
  const ffmpeg = ffmpegProgram('ffmpeg', environment);
  const ffprobe = ffmpegProgram('ffprobe', environment);
  if (!ffmpeg || !ffprobe) return { quadros: [], medidas: null };
  placeVideoForAgy(videoFile, workFolder);
  const video = path.join(workFolder, AGY_VIDEO_NAME);
  const everySeconds = frameEverySeconds(seconds);
  fs.mkdirSync(path.join(workFolder, FRAME_FOLDER), { recursive: true });
  const drawn = runTool(ffmpeg, [
    '-v', 'error', '-y', '-i', video, '-an', '-vf', `fps=1/${everySeconds},scale=${FRAME_WIDTH}:-2`, path.join(workFolder, FRAME_FOLDER, FRAME_PATTERN),
  ], { encoding: 'utf8', env: withoutKeys(environment) });
  const measured = measuresOf({ ffmpeg, ffprobe, file: video });
  fs.rmSync(video, { force: true });
  fs.rmSync(path.join(workFolder, MEASURES_FOLDER), { recursive: true, force: true });
  const frames = drawn.status === 0 ? fs.readdirSync(path.join(workFolder, FRAME_FOLDER)).sort() : [];
  return {
    quadros: frames.map((name, index) => ({ segundo: index * everySeconds, arquivo: `${FRAME_FOLDER}/${name}` })),
    medidas: measured && {
      pretos: measured.picture?.pretos ?? [],
      congelados: measured.picture?.congelados ?? [],
      silencios: measured.audio?.silencios ?? [],
      loudnessIntegrado: measured.audio?.loudnessIntegrado ?? null,
    },
  };
}

function claudeJudges({ reason, message }, workFolder, {
  inputs, videoFile, environment, render,
}) {
  const { video, ...forClaude } = inputs;
  const claudeInputs = STAGES[inputs.etapa].watchesVideo
    ? { ...forClaude, ...watchedThroughFramesAndMeasures({ videoFile, workFolder, environment, seconds: inputs.duracaoSeg }) }
    : inputs;
  prepareWorkFolder(claudeInputs, { keptFolder: workFolder });
  return {
    ok: true,
    instrumento: 'claude',
    semAssistir: true,
    reason,
    message: `${message} A Claude agent judges instead, from the same inputs, and its verdict advises and never blocks: spawn the Crítico do espectador on the folder, and record its verdict with semAssistir true.`,
    etapa: inputs.etapa,
    ...(render && { render: render.relative }),
    folder: workFolder,
  };
}

const alreadyJudged = (etapa, render, opinion) => ({
  ok: true,
  etapa,
  jaJulgado: true,
  render: render.relative,
  semAssistir: false,
  herdadaDe: opinion.herdadaDe,
  pontos: opinion.pontos,
  comentarios: opinion.comentarios,
});

export async function judgeAsViewer(args, environment) {
  const { folder, etapa, render } = requestOf(args);
  const { inputs, limit, videoFile } = inputsOf(folder, etapa, render);
  const kept = render && currentOpinion(folder, render.relative);
  if (kept && !kept.semAssistir) return alreadyJudged(etapa, render, kept);
  const prompt = promptWithInputs(PERSONA_FILE, inputs);
  const workFolder = prepareWorkFolder(inputs, { prefix: WORK_FOLDER_PREFIX });
  const fallback = (why) => claudeJudges(why, workFolder, {
    inputs, videoFile, environment, render,
  });
  const agy = await agyReadiness(environment);
  if (!agy.ready) return fallback(agy);
  const asked = await askAgy({
    binary: agy.binary, prompt, workFolder, environment, etapa, limit, videoFile,
  });
  if (!asked.verdict) {
    fs.rmSync(path.join(workFolder, AGY_VIDEO_NAME), { force: true });
    return fallback(asked);
  }
  fs.rmSync(workFolder, { recursive: true, force: true });
  return {
    ok: true,
    instrumento: 'agy',
    model: AGY_MODEL,
    semAssistir: false,
    etapa,
    ...(render && { render: render.relative }),
    ...asked.verdict,
    custo: { tokens: 0, segundos: asked.segundos },
    cost: agyCost(),
  };
}

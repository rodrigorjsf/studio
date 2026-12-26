import fs from 'node:fs';
import path from 'node:path';
import { apostaOf } from '../scripts/lib/aposta.mjs';
import {
  CODIGOS_DO_ESPECTADOR, ETAPAS_DO_ESPECTADOR, VEREDITOS_DO_ESPECTADOR, givesMarks, outsideProblem, placeOfStage, planoToJudge, reasonsProblem, shortReferenceOf, unfitRecordForVerdict,
} from '../scripts/lib/espectador.mjs';
import { isReuse } from '../scripts/lib/imagem-repetida.mjs';
import { kitOfVideo } from '../scripts/lib/kit.mjs';
import {
  NARRACAO_REGISTRO, PALAVRAS, ROTEIRO,
} from '../scripts/lib/layout.mjs';
import { SHORT_MAX_SECONDS } from '../scripts/lib/limites.mjs';
import { measuresOf } from '../scripts/lib/medidas.mjs';
import { wordsOfStretch } from '../scripts/lib/narracao-estagio.mjs';
import { marksProblem, marksSchema } from '../scripts/lib/notas-de-retencao.mjs';
import {
  RENDER_OF_A_VERSION, currentOpinion, judgedRender, locateVersionRender, pointsOutsideProblem, pointsShapeProblem,
} from '../scripts/lib/opiniao-do-espectador.mjs';
import { estudioOfVideoFolder } from '../scripts/lib/pastas.mjs';
import { isStage } from '../scripts/lib/palco.mjs';
import { currentPreview } from '../scripts/lib/previa.mjs';
import { runTool, scaledTimeLimitMs } from '../scripts/lib/programa.mjs';
import { isObject, isText, readJson } from '../scripts/lib/valores.mjs';
import { isShort, readVideoRecord } from '../scripts/lib/video.mjs';
import { lookOf } from '../scripts/lib/visuais.mjs';
import {
  AGY_LABEL, AGY_MODEL, AGY_VIDEO_NAME, AGY_WATCH_TIME_LIMIT, NO_TOOLS, agyCost, agyReadiness, placeVideoForAgy, prepareWorkFolder, promptWithInputs, refusedToolsNote, runAgyTask,
} from './antigravity.mjs';
import { refuseInput, requireVideoFolder } from './outputs.mjs';
import { ffmpegProgram } from './programs.mjs';
import { Refusal } from './refusal.mjs';
import { agyCopyOf } from './review-copy.mjs';
import { withoutKeys } from './services.mjs';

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
  plano: {
    findings: 'motivos', watchesVideo: false, advises: false, work: planoWork,
  },
  previa: {
    findings: 'motivos', watchesVideo: true, advises: false, work: previewWork,
  },
  curto: {
    findings: 'motivos', watchesVideo: false, advises: false, inputs: shortInputs,
  },
  render: {
    findings: 'pontos',
    watchesVideo: true,
    advises: true,
    takesRender: true,
    work: renderWork,
    timeLimitMs: (seconds) => scaledTimeLimitMs(AGY_WATCH_TIME_LIMIT, seconds),
  },
};

const verdictSchemaOf = (etapa) => {
  const { findings, watchesVideo, advises } = STAGES[etapa];
  const place = placeOfStage(etapa);
  return {
    type: 'object',
    properties: {
      ...(!advises && { veredito: { type: 'string', enum: VEREDITOS_DO_ESPECTADOR } }),
      resumo: { type: 'string' },
      [findings]: {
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
      ...(givesMarks(etapa) && { notas: marksSchema }),
      ...(watchesVideo && { watched: { type: 'boolean' } }),
    },
    required: [...(advises ? [] : ['veredito']), 'resumo', findings, 'comentarios', ...(givesMarks(etapa) ? ['notas'] : []), ...(watchesVideo ? ['watched'] : [])],
  };
};

const wordsDuring = (palavras, { inicio, fim }) => palavras.filter(({ s }) => s >= inicio && s < fim).map(({ w }) => w).join(' ');

// A declared reuse that no longer shows the earlier picture is not told as one.
function shotOf(cenas, index, palavras) {
  const cena = cenas[index];
  return {
    cena: index + 1,
    inicio: cena.inicio,
    fim: cena.fim,
    tipo: cena.tipo,
    visual: cena.visual,
    ...(cena.funcao ? { funcao: cena.funcao, aparencia: lookOf(cena) } : {}),
    ...(isStage(cena) ? { entende: cena.entende } : {}),
    texto: cena.texto ?? null,
    ...(cena.mudanca !== undefined && { mudanca: cena.mudanca }),
    ...(isReuse(cenas, index + 1) && { reaproveitamento: cena.reaproveitamento }),
    narracao: wordsDuring(palavras, cena),
  };
}

const PLANO_REFUSALS = {
  'no-plano': 'The Vídeo folder has no plano.json, so there is no Plano to judge.',
  'invalid-plano': 'The Plano of the Vídeo is damaged or lists no shots, so there is nothing to judge.',
  'narracao-not-locked': 'The Narração of the Vídeo is not locked, so the length of the Vídeo is not known.',
};

const ASKABLE_REFUSALS = {
  'not-curto': () => 'Only a Short is judged at the stage curto: this Vídeo is a long Vídeo, judged at its Plano, its preview and its render.',
  'short-video': () => 'A Short is not judged by the Crítico do espectador at the Plano, at the preview or on its render.',
  finished: (status) => `The Short is ${status}: a finished Short is not asked for a verdict.`,
  'not-planejamento': (status) => `The Vídeo is in ${status}: only a Vídeo in Planejamento is asked for a verdict on its Plano.`,
  'not-building': (status) => `The Vídeo is in ${status}: only a Vídeo being built is asked for a verdict on its preview or an opinion on its render.`,
};

const PREVIEW_REFUSALS = {
  'no-previa': 'The Vídeo has no preview yet: plan it with previa-do-render, render it and join it with juntar-previa first.',
  'stale-previa': 'The first minute changed since the preview was made: plan and render the preview again.',
  'previa-not-ready': 'The preview is planned but its file is not joined yet: render it and join it with juntar-previa first.',
};

function requireAskable(record, folder, etapa) {
  const unfit = unfitRecordForVerdict(record, etapa);
  if (unfit) throw new Refusal(unfit.reason, ASKABLE_REFUSALS[unfit.reason](unfit.status), unfit.status ? { status: unfit.status } : {});
  if (!isShort(record) && !fs.existsSync(path.join(folder, NARRACAO_REGISTRO))) {
    throw new Refusal('not-narrado', 'The Vídeo folder holds no locked Narração, so it is not a Narrado Vídeo and has no shot list or preview to judge.');
  }
}

function recordOf(folder) {
  const { record, refusal } = readVideoRecord({ dir: folder });
  if (refusal) throw new Refusal('invalid-document', 'The folder has no readable video.md, so it is not the folder of a Vídeo.');
  return record;
}

function requireCurrentPreview(folder) {
  const {
    preview, minute, joined, reason,
  } = currentPreview(estudioOfVideoFolder(folder), folder);
  const refused = reason ?? (joined ? null : 'previa-not-ready');
  if (refused) throw new Refusal(refused, PREVIEW_REFUSALS[refused]);
  return { preview, shots: minute.shots };
}

function planoWork(folder) {
  const { plano, reason } = planoToJudge(folder);
  if (reason) throw new Refusal(reason, PLANO_REFUSALS[reason]);
  return { shots: plano.cenas, limit: plano.cenas.length, lasts: readJson(path.join(folder, NARRACAO_REGISTRO))?.duracaoSeg ?? plano.cenas.at(-1).fim };
}

function renderWork(folder, render) {
  const { plano, duracaoSeg, reason } = judgedRender(folder);
  if (reason) throw new Refusal(reason, PLANO_REFUSALS[reason]);
  return {
    shots: plano.cenas, limit: duracaoSeg, lasts: duracaoSeg, videoFile: render.file,
  };
}

function previewWork(folder) {
  const { preview, shots } = requireCurrentPreview(folder);
  return {
    shots,
    limit: preview.duracaoSeg,
    lasts: preview.duracaoSeg,
    measured: { paradas: preview.paradas ?? null },
    videoFile: path.join(folder, ...preview.arquivo.split('/')),
  };
}

function stretchWords(longFolder, reference) {
  const palavras = readJson(path.join(longFolder, PALAVRAS));
  if (!Array.isArray(palavras)) throw new Refusal('no-transcricao', 'The long Vídeo has no transcription of its Narração, so the words of the stretch are unknown.');
  return wordsOfStretch(palavras, reference, reference.deSeg).map(({ w, s, e }) => ({ w, s, e }));
}

function shortScript(folder) {
  const file = path.join(folder, ROTEIRO);
  if (!fs.existsSync(file)) throw new Refusal('no-roteiro', 'The Short has no roteiro.md, so there is no script to judge.');
  return fs.readFileSync(file, 'utf8').trim();
}

function shortInputs(folder, record) {
  const { reference, ownScript, reason } = shortReferenceOf(folder);
  if (reason) throw new Refusal(reason, 'The Short has no narracao/curto.json that says what it tells, so there is nothing to judge.');
  const longFolder = path.join(path.dirname(folder), path.basename(record.videoLongo));
  const { record: long, refusal } = readVideoRecord({ dir: longFolder });
  if (refusal) {
    throw new Refusal(
      'no-video-longo',
      `The Short's videoLongo points to the long Vídeo at ${longFolder}, and that folder has no readable video.md: restore the long Vídeo's video.md, or correct videoLongo in the Short's video.md.`,
      { videoLongo: record.videoLongo, folder: longFolder },
    );
  }
  return {
    limit: SHORT_MAX_SECONDS,
    inputs: {
      etapa: 'curto',
      tema: long.tema ?? null,
      foco: long.foco ?? null,
      promessa: record.promessa ?? null,
      entrega: record.entrega ?? null,
      maximoSeg: SHORT_MAX_SECONDS,
      roteiro: ownScript ? shortScript(folder) : null,
      trecho: ownScript ? null : { gancho: reference.gancho ?? null, palavras: stretchWords(longFolder, reference) },
    },
  };
}

function inputsOf(folder, etapa, render) {
  const record = recordOf(folder);
  const stage = STAGES[etapa];
  requireAskable(record, folder, etapa);
  if (stage.inputs) return stage.inputs(folder, record);
  const {
    shots, limit, lasts, videoFile, measured,
  } = STAGES[etapa].work(folder, render);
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
      cenas: shots.map((_, index) => shotOf(shots, index, palavras)),
      ...measured,
      ...(videoFile && { video: AGY_VIDEO_NAME }),
    },
  };
}

function renderOf(folder, render) {
  if (typeof render !== 'string') throw refuseInput(RENDER_OF_A_VERSION);
  const located = locateVersionRender(folder, render);
  if (located.reason === 'no-render') throw new Refusal('no-render', 'There is no render at that path in the Vídeo folder.');
  if (located.reason) throw refuseInput(RENDER_OF_A_VERSION);
  return located;
}

function requestOf(args) {
  const { folder, etapa } = args;
  requireVideoFolder(folder);
  if (!ETAPAS_DO_ESPECTADOR.includes(etapa)) throw refuseInput(`etapa must be one of: ${ETAPAS_DO_ESPECTADOR.join(', ')}.`);
  return { folder, etapa, render: STAGES[etapa].takesRender ? renderOf(folder, args.render) : null };
}

function agyTimeLimitMs(environment, { etapa, limit }) {
  const configured = Number(environment.ESTUDIO_AGY_TIMEOUT_MS);
  if (configured > 0) return configured;
  return STAGES[etapa].timeLimitMs?.(limit) ?? AGY_TIME_LIMIT_MS;
}

function findingsProblem(output, { etapa, limit }) {
  const { advises, findings } = STAGES[etapa];
  if (advises) return pointsShapeProblem(output[findings]) ?? pointsOutsideProblem(output[findings], limit);
  return reasonsProblem(output.veredito, output[findings], etapa) ?? outsideProblem(output[findings], etapa, limit);
}

function verdictOf(output, { etapa, limit }) {
  const { advises, findings } = STAGES[etapa];
  if (!isObject(output) || !isText(output.resumo)) return null;
  if (!advises && !VEREDITOS_DO_ESPECTADOR.includes(output.veredito)) return null;
  const { comentarios } = output;
  if (!Array.isArray(comentarios) || !comentarios.every(isText)) return null;
  if (findingsProblem(output, { etapa, limit }) !== null) return null;
  return {
    ...(!advises && { veredito: output.veredito }),
    resumo: output.resumo.trim(),
    [findings]: output[findings],
    comentarios: comentarios.map((comment) => comment.trim()),
    // The marks only advise: a verdict without readable ones is still a verdict.
    ...(givesMarks(etapa) && marksProblem(output.notas) === null && { notas: output.notas }),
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
  const recordedOpinion = render && currentOpinion(folder, render.relative);
  if (recordedOpinion && !recordedOpinion.semAssistir) return alreadyJudged(etapa, render, recordedOpinion);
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

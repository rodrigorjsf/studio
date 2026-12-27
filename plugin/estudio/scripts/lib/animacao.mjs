// `animar`: draws the `animacao` shots of a Narrado Vídeo with the Blender of her computer, so what the
// Narração explains is shown moving, at no price. The Animador 3D writes one model per subject
// (`animacoes/<modelo>/modelo.py`) and one short script per shot (`cena-NN.py`). A shot is drawn as
// stills and as a rehearsal of the stretch that changed, to look at while it is built; as a whole draft
// in motion at half size, which the Crítico de 3D judges; and as the clip of the edit, only when
// animacao-rodadas.mjs says its turn came and the model was held against the Dossiê
// (animacao-conferencia.mjs). Whatever is drawn is measured too (animacao-numeros.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { jsonDigestOf, sha256Of } from '../../mcp/file-hash.mjs';
import {
  animationShot, animationStage, executionOf, filesOfShot, missingScripts, modelFolder, orderOf, twoDigits,
} from './animacao-cena.mjs';
import { conferenceRefusal } from './animacao-conferencia.mjs';
import {
  askedOfBlender, measuredAgain, measuresOf, notMeasured, numbersRefusal,
} from './animacao-numeros.mjs';
import {
  contactSheet, encodeClip, framesFolder, numberFrames, runBlender, sourceDigest,
} from './animacao-desenho.mjs';
import { REALISTA } from './animacao-plano.mjs';
import { measuredPoints } from './animacao-pontos.mjs';
import {
  addToRegistro, clipRefusal, draftRefusal, lastDrawingOf, progressOf, readRegistro, SAMPLES_OF_CLIP, standingPointsOf,
} from './animacao-rodadas.mjs';
import { findBlender, freeRamForBlender } from './blender.mjs';
import { kitOfVideo } from './kit.mjs';
import { ANIMACOES } from './layout.mjs';
import { roundMs } from './medidas.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { NARRADO_FPS } from './plano-narrado.mjs';
import { works } from './programa.mjs';
import { anotherRenderMessage, takeRenderLock } from './render-lock.mjs';
import { FRAME_SIZES, compositionOf } from './render-narrado.mjs';
import {
  isFile, isNonNegativeNumber, isPositiveCount, isText, nowOf, parseJsonObject,
} from './valores.mjs';

const CYCLES = 'cycles';
const EEVEE = 'eevee';
// Cycles starts a clip at 48: the first realista shot of a Vídeo was approved with it, in 61 minutes
// against 78 at 96. Grain in the stills, or in the clip, is what asks for more.
const SAMPLES = { [EEVEE]: { rascunho: 16, final: 64 }, [CYCLES]: { rascunho: 24, final: 48 } };
const TEST_SAMPLES = 4;
const PROOF_MOMENTS = [0.02, 0.5, 0.98];
// A rehearsal draws one frame in three, which is enough to see a move and takes a third of the time.
const REHEARSAL_STEP = 3;
const REHEARSAL_FPS = NARRADO_FPS / REHEARSAL_STEP;
const SHORTEST_REHEARSAL_SECONDS = 0.5;
// A scene of land, trees and water took 1.5 GB of a computer with 16 GB.
const FREE_RAM_NEEDED_MB = 2500;
const PROOFS = 'provas';
const DRAFTS = 'rascunhos';
const FIELDS = ['cenas', 'prova', 'inteira', 'ensaio', 'rascunho', 'motor', 'amostras'];

function requestProblem({
  cenas, prova, inteira, ensaio, rascunho, motor, amostras,
}) {
  if (!Array.isArray(cenas) || cenas.length === 0 || !cenas.every(isPositiveCount) || new Set(cenas).size !== cenas.length) {
    return 'cenas must list the numbers of the animacao shots to draw, each once, like [12, 31]';
  }
  const moments = Array.isArray(prova) && prova.length > 0 && prova.every(isNonNegativeNumber);
  if (typeof prova !== 'boolean' && !moments) return 'prova must be true (the start, the middle and the end of each shot) or a list of seconds of the shot';
  if (typeof rascunho !== 'boolean') return 'rascunho must be true (the draft the Crítico de 3D judges) or false';
  if ([prova, ensaio, rascunho].filter(Boolean).length > 1) return 'ask for the stills (prova), for the rehearsal (ensaio) or for the draft (rascunho), one at a time';
  const isStretch = Array.isArray(ensaio) && ensaio.length === 2 && ensaio.every(isNonNegativeNumber) && roundMs(ensaio[1] - ensaio[0]) >= SHORTEST_REHEARSAL_SECONDS;
  if (ensaio !== undefined && (!isStretch || cenas.length > 1)) return `ensaio must be the stretch of one shot that changed, as its first and last second, at least ${SHORTEST_REHEARSAL_SECONDS} s apart, like [1.2, 2.4]`;
  if (typeof inteira !== 'boolean' || (inteira && !prova)) return 'inteira must be true or false, and goes with prova: stills at the size and the samples of the clip';
  if (motor !== undefined && !Object.hasOwn(SAMPLES, motor)) return `motor must be one of: ${Object.keys(SAMPLES).join(', ')}`;
  if (amostras !== undefined && (!SAMPLES_OF_CLIP.includes(amostras) || rascunho || ensaio || (prova && !inteira))) {
    return `amostras must be one of: ${SAMPLES_OF_CLIP.join(', ')}, for the clip or for stills with inteira`;
  }
  return null;
}

function requestOf(text) {
  const { value, problem } = parseJsonObject(text, `cenas (the numbers of the shots) and, when they apply, ${FIELDS.slice(1).join(', ')}`);
  if (problem) return { problem };
  const unknown = Object.keys(value).find((key) => !FIELDS.includes(key));
  if (unknown) return { problem: `${unknown} is not a field of the request (${FIELDS.join(', ')})` };
  const request = {
    prova: false, inteira: false, rascunho: false, ...value,
  };
  return { ...request, problem: requestProblem(request) };
}

// A realista shot is always drawn by Cycles, whose light behaves as the real one; the maquette by
// EEVEE, which takes seconds a shot, unless it is asked otherwise. `before` is what the shot was last
// drawn with: what the Crítico de 3D judged is not drawn next by another engine unasked.
function drawingOf({ nivel }, {
  prova, inteira, ensaio, rascunho, motor, amostras,
}, before) {
  const isHalf = rascunho || Boolean(ensaio) || Boolean(prova && !inteira);
  const engine = nivel === REALISTA ? CYCLES : motor ?? before.motor ?? EEVEE;
  const samples = isHalf ? SAMPLES[engine].rascunho : amostras ?? before.amostras ?? SAMPLES[engine].final;
  const forced = process.env.ESTUDIO_BLENDER_MOTOR;
  return forced ? {
    motor: forced, amostras: TEST_SAMPLES, meia: isHalf, processador: true,
  } : { motor: engine, amostras: samples, meia: isHalf };
}

function drawnBefore(registro, shot) {
  const progress = progressOf(registro, shot);
  return { motor: lastDrawingOf(progress)?.motor, amostras: progress.passo.amostras };
}

const samplesOfClip = ({ desenho: { motor } }) => (process.env.ESTUDIO_BLENDER_MOTOR ? TEST_SAMPLES : SAMPLES[motor].final);

const minutesOfClip = ({ quadros }, secondsPerFrame) => (secondsPerFrame ? Math.ceil((secondsPerFrame * quadros) / 60) : null);

// Stills at the size of the clip have their samples in the name, so two trials can be put side by side.
function proofFrames({
  cena, modelo, noQuadro, desenho: { amostras },
}, { prova, inteira }) {
  const frames = prova === true
    ? PROOF_MOMENTS.map((part) => Math.max(1, Math.round(part * noQuadro)))
    : prova.map((second) => Math.min(noQuadro, 1 + Math.round(second * NARRADO_FPS)));
  const trial = inteira ? `inteira-${amostras}-` : '';
  return [...new Set(frames)].map((frame, index) => [frame, `${modelFolder(modelo)}/${PROOFS}/cena-${twoDigits(cena)}-${trial}${index + 1}.png`]);
}

// Draws, and measures what was drawn: `measured` has the numbers beside their standards, and the points of
// the Crítico de 3D that they close (animacao-numeros.mjs).
function drawMeasured(context, shot, { drawing, frames, pictures }) {
  const asked = askedOfBlender(context, shot, frames);
  const run = runBlender(context, shot, { ...drawing, medir: asked.medir });
  if (run.refusal) return run;
  const measured = () => {
    const { contexto, medidas } = measuresOf(context, shot, {
      asked, numeros: run.numeros, frames, ...pictures,
    });
    const semNumeros = run.semNumeros ?? run.numeros?.semMascara;
    return { contexto, medidas, ...(semNumeros && { semNumeros }) };
  };
  return { ...run, measured };
}

function pointsNow({ dir }, shot, drawing) {
  const pontos = measuredPoints(standingPointsOf(progressOf(readRegistro(dir), shot), drawing), drawing.medidas);
  return pontos.length > 0 && { pontos };
}

function prove(context, shot, { prova, inteira }) {
  const frames = proofFrames(shot, { prova, inteira });
  fs.mkdirSync(videoPath(context.dir, `${modelFolder(shot.modelo)}/${PROOFS}`), { recursive: true });
  const {
    refusal, placa, medida, segundos, measured,
  } = drawMeasured(context, shot, { drawing: { frames }, frames: frames.map(([frame]) => frame), pictures: { arquivos: frames.map(([, arquivo]) => arquivo) } });
  if (refusal) return { refusal };
  const { medidas, semNumeros } = measured();
  addToRegistro(context.dir, 'provas', {
    cena: shot.cena, modelo: shot.modelo, execucao: executionOf(context.dir, shot), imagens: frames.length, inteira, segundosDeRender: segundos, feitaEm: nowOf().toISOString(),
  });
  return {
    cena: shot.cena,
    modelo: shot.modelo,
    segundos: shot.segundos,
    motor: shot.desenho.motor,
    placa,
    segundosDeRender: segundos,
    provas: frames.map(([frame, arquivo]) => ({ segundo: roundMs((frame - 1) / NARRADO_FPS), arquivo })),
    medidas,
    ...(semNumeros && { semNumeros }),
    ...pointsNow(context, shot, { medidas }),
    ...(inteira && { amostras: shot.desenho.amostras, minutosDoClipe: minutesOfClip(shot, medida?.segundosPorQuadro) }),
  };
}

// The stretch that changed, drawn over at each request: it is looked at and never judged.
function rehearse(context, shot, { ensaio }) {
  if (ensaio[1] > shot.segundos + 1 / NARRADO_FPS) return { refusal: { reason: 'invalid-request', cena: shot.cena, message: `cena ${shot.cena} lasts ${shot.segundos} s, so ensaio cannot go to ${ensaio[1]}` } };
  const [de, ate] = ensaio.map((second) => Math.min(shot.noQuadro, 1 + Math.round(second * NARRADO_FPS)));
  const execucao = executionOf(context.dir, shot);
  const pasta = framesFolder(context, jsonDigestOf([sourceDigest(context, shot, execucao), de, ate]));
  fs.rmSync(pasta, { recursive: true, force: true });
  fs.mkdirSync(pasta, { recursive: true });
  try {
    return drawRehearsal(context, shot, {
      ensaio, de, ate, execucao, pasta,
    });
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

function drawRehearsal(context, shot, {
  ensaio, de, ate, execucao, pasta,
}) {
  const { dir } = context;
  const quadros = Math.floor((ate - de) / REHEARSAL_STEP) + 1;
  const {
    refusal, placa, segundos, measured,
  } = drawMeasured(context, shot, {
    drawing: { pasta, trecho: { de, ate, passo: REHEARSAL_STEP } },
    frames: Array.from({ length: quadros }, (_, index) => de + index * REHEARSAL_STEP),
    pictures: { pasta, fps: REHEARSAL_FPS },
  });
  if (refusal) return { refusal };
  numberFrames(pasta);
  const [arquivo, folha] = ['mp4', 'jpg'].map((extension) => `${modelFolder(shot.modelo)}/${PROOFS}/cena-${twoDigits(shot.cena)}-ensaio.${extension}`);
  const encoding = encodeClip(context, { quadros }, { pasta, target: videoPath(dir, arquivo), fps: REHEARSAL_FPS });
  const { momentos, problem = encoding } = encoding ? {} : contactSheet(context, { noQuadro: quadros }, { pasta, target: videoPath(dir, folha), fps: REHEARSAL_FPS });
  if (problem) return { refusal: { reason: 'clip-failed', cena: shot.cena, message: problem } };
  addToRegistro(dir, 'ensaios', {
    cena: shot.cena, modelo: shot.modelo, execucao, trecho: ensaio, segundosDeRender: segundos, feitaEm: nowOf().toISOString(),
  });
  const inicio = (de - 1) / NARRADO_FPS;
  const { medidas, semNumeros } = measured();
  return {
    cena: shot.cena,
    ensaio,
    arquivo,
    folha,
    momentos: momentos.map((moment) => roundMs(inicio + moment)),
    medidas,
    ...(semNumeros && { semNumeros }),
    ...pointsNow(context, shot, { medidas }),
    motor: shot.desenho.motor,
    amostras: shot.desenho.amostras,
    placa,
    segundosDeRender: segundos,
  };
}

function firstFree(dir, nameOf) {
  for (let number = 1; ; number += 1) {
    const name = nameOf(number);
    if (!fs.existsSync(videoPath(dir, name))) return name;
  }
}

const clipName = (dir, { cena, modelo }) => firstFree(dir, (version) => `${ANIMACOES}/${twoDigits(cena)}_${modelo}${version === 1 ? '' : `_v${version}`}.mp4`);
const draftFolder = (dir, { cena, modelo }) => firstFree(dir, (round) => `${modelFolder(modelo)}/${DRAFTS}/cena-${twoDigits(cena)}-r${round}`);

const isWhole = ({ dir }, { arquivo, sha256 }) => isFile(videoPath(dir, arquivo)) && sha256Of(videoPath(dir, arquivo)) === sha256;

function copyScripts(dir, shot, folder) {
  filesOfShot(dir, shot).filter((file) => file.endsWith('.py')).forEach((file) => fs.copyFileSync(videoPath(dir, file), videoPath(dir, `${folder}/${path.posix.basename(file)}`)));
}

// The whole movement: a draft in a folder of its own, with the scripts it came from and one frame at the
// size of the clip, because half the size hides what a viewer sees; or the clip of the edit.
function draw(context, shot, { rascunho }) {
  const { dir, blender } = context;
  const execucao = executionOf(dir, shot);
  const origem = sourceDigest(context, shot, execucao);
  const key = rascunho ? 'rascunhos' : 'animacoes';
  const before = readRegistro(dir)[key].findLast((entry) => entry.cena === shot.cena && entry.origem === origem && isWhole(context, entry));
  if (before) {
    const { medidas } = measuredAgain(dir, shot, before);
    return {
      cena: shot.cena, arquivo: before.arquivo, segundos: shot.segundos, reaproveitada: true, medidas, ...notMeasured(dir, shot, { ...before, medidas }), ...pointsNow(context, shot, before),
    };
  }

  const pasta = framesFolder(context, origem);
  fs.mkdirSync(pasta, { recursive: true });
  const inteiro = rascunho ? { quadro: Math.ceil(shot.noQuadro / 2), arquivo: path.join(pasta, 'inteiro.png'), amostras: samplesOfClip(shot) } : null;
  const {
    refusal, placa, medida, segundos, measured,
  } = drawMeasured(context, shot, {
    drawing: { pasta, inteiro }, frames: Array.from({ length: shot.noQuadro }, (_, index) => index + 1), pictures: { pasta, fps: NARRADO_FPS },
  });
  if (refusal) return { refusal };

  const folder = rascunho ? draftFolder(dir, shot) : null;
  const arquivo = folder ? `${folder}/clipe.mp4` : clipName(dir, shot);
  const folha = folder ? `${folder}/folha.jpg` : `${modelFolder(shot.modelo)}/${PROOFS}/cena-${twoDigits(shot.cena)}-clipe.jpg`;
  const encoding = encodeClip(context, shot, { pasta, target: videoPath(dir, arquivo) });
  const { momentos, problem = encoding } = encoding ? {} : contactSheet(context, shot, { pasta, target: videoPath(dir, folha) });
  if (problem) return { refusal: { reason: 'clip-failed', cena: shot.cena, message: problem } };
  if (folder) {
    fs.copyFileSync(inteiro.arquivo, videoPath(dir, `${folder}/quadro.png`));
    copyScripts(dir, shot, folder);
  }
  const { contexto, medidas, semNumeros } = measured();
  const drawing = { arquivo, sha256: sha256Of(videoPath(dir, arquivo)), execucao };
  addToRegistro(dir, key, {
    cena: shot.cena,
    modelo: shot.modelo,
    nivel: shot.nivel,
    ...drawing,
    origem,
    pedido: orderOf(shot),
    motor: shot.desenho.motor,
    amostras: shot.desenho.amostras,
    placa,
    blender: blender.versao,
    segundosDeRender: segundos,
    contexto,
    medidas,
    ...(semNumeros && { semNumeros }),
    feitaEm: nowOf().toISOString(),
  });
  fs.rmSync(pasta, { recursive: true, force: true });
  return {
    cena: shot.cena,
    arquivo,
    segundos: shot.segundos,
    folha,
    momentos,
    ...(folder && { quadroInteiro: `${folder}/quadro.png`, minutosDoClipe: minutesOfClip(shot, medida?.segundosDoInteiro) }),
    reaproveitada: false,
    medidas,
    ...(semNumeros && { semNumeros }),
    ...notMeasured(dir, shot, { medidas, semNumeros }),
    ...pointsNow(context, shot, { ...drawing, medidas }),
    motor: shot.desenho.motor,
    amostras: shot.desenho.amostras,
    placa,
    segundosDeRender: segundos,
  };
}

function eachShot(shots, drawShot) {
  const cenas = [];
  for (const shot of shots) {
    const drawn = drawShot(shot);
    if (drawn.refusal) return { refusal: { ...drawn.refusal, cenas } };
    cenas.push(drawn);
  }
  return { cenas };
}

function drawAlone(context, shots, request) {
  const lock = takeRenderLock(context.folder);
  if ('owner' in lock) return { refusal: { reason: 'render-running', message: anotherRenderMessage(context.folder, lock.owner) } };
  try {
    return eachShot(shots, (shot) => (request.ensaio ? rehearse : draw)(context, shot, request));
  } finally {
    lock.release();
  }
}

// Stills and rehearsals are how a shot is built, so they are always drawn.
function whyNotDrawn({ dir, registro, cores }, shot, { prova, ensaio, rascunho }) {
  if (prova || ensaio) return null;
  const outOfOrder = (rascunho ? draftRefusal : clipRefusal)(registro, shot, executionOf(dir, shot));
  return outOfOrder ?? conferenceRefusal(dir, shot, cores) ?? numbersRefusal(dir, shot);
}

function shotsOf(stage, { cenas, ...request }, cores) {
  const { dir } = stage;
  const registro = readRegistro(dir);
  if (registro.refusal) return registro;
  const shots = cenas.map((cena) => {
    const shot = animationShot(stage, cena);
    if (shot.refusal) return shot;
    if (shot.nivel === REALISTA && request.motor === EEVEE) return { refusal: { reason: 'invalid-request', cena, message: `a ${REALISTA} shot is always drawn by ${CYCLES}` } };
    const refusal = missingScripts(dir, shot) ?? whyNotDrawn({ dir, registro, cores }, shot, request);
    return refusal ? { refusal } : { ...shot, desenho: drawingOf(shot, request, drawnBefore(registro, shot)) };
  });
  return { shots, refusal: shots.find(({ refusal }) => refusal)?.refusal };
}

function lowMemory(blender) {
  const livre = freeRamForBlender(blender);
  return livre === null || livre >= FREE_RAM_NEEDED_MB ? null : {
    reason: 'low-memory', livreMb: livre, precisaMb: FREE_RAM_NEEDED_MB, message: `this computer has ${livre} MB of memory free and a 3D scene needs ${FREE_RAM_NEEDED_MB} MB: wait for what is running to end, or she closes programs, and ask again`,
  };
}

function fontFileOf(dir, font) {
  const file = isText(font) ? path.join(dir, '..', '..', ...font.split('/')) : null;
  return file && isFile(file) ? file : null;
}

const NO_CARD = 'Blender named no graphics card: say so to the Diretor, because this drawing may have been made by the processor';

export function animar(folder, projetoNome, videoNome, ffmpeg, ffprobe, requestText) {
  const stage = animationStage(folder, projetoNome, videoNome);
  if (stage.refusal) return { drawn: false, ...stage.refusal };
  const { projeto, video, dir, record } = stage;
  const refuse = (refusal) => ({ drawn: false, projeto, video, ...refusal });
  const { problem, ...request } = requestOf(requestText);
  if (problem) return refuse({ reason: 'invalid-request', message: problem });
  const kit = kitOfVideo(dir);
  const cores = kit?.cores ?? {};
  const { shots, refusal: refused } = shotsOf(stage, request, cores);
  if (refused) return refuse(refused);
  if (!works(ffmpeg, '-version') || !works(ffprobe, '-version')) return refuse({ reason: 'no-ffmpeg' });
  const blender = findBlender();
  const noRoom = blender.reason ? blender : lowMemory(blender);
  if (noRoom) return refuse(noRoom);
  const { largura, altura } = FRAME_SIZES[compositionOf(record)];
  const font = kit?.tipografia?.titulo?.arquivo;
  const context = {
    folder, dir, blender, ffmpeg, ffprobe, cores, fonte: fontFileOf(dir, font), tamanho: { largura, altura },
  };
  const result = request.prova ? eachShot(shots, (shot) => prove(context, shot, request)) : drawAlone(context, shots, request);
  if (result.refusal) return refuse(result.refusal);
  const hasNoCard = result.cenas.some(({ placa }) => placa === null);
  return {
    drawn: true, projeto, video, prova: Boolean(request.prova), rascunho: request.rascunho, blender: blender.versao, ...(hasNoCard && { aviso: NO_CARD }), cenas: result.cenas,
  };
}

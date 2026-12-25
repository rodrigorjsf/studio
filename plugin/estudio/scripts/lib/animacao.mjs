// `animar`: draws the `animacao` shots of a Narrado Vídeo with the Blender of her computer, so a
// mechanism the Narração explains is shown moving, at no price. The Motion designer writes one model
// per subject (`animacoes/<modelo>/modelo.py`) and one short script per shot (`cena-NN.py`); the model
// is built once and every shot opens the same one (scripts/blender/animar.py).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsonDigestOf, sha256Of } from '../../mcp/file-hash.mjs';
import { findBlender, pathForBlender } from './blender.mjs';
import { narradoBuildStage } from './construcao-narrado.mjs';
import { kitOfVideo } from './kit.mjs';
import { ANIMACOES, ANIMACOES_REGISTRO, PALAVRAS } from './layout.mjs';
import { roundMs, streamsOf } from './medidas.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { NARRADO_FPS } from './plano-narrado.mjs';
import { checkedPlano, readPlano } from './plano.mjs';
import { runTool, tail, works } from './programa.mjs';
import { anotherRenderMessage, takeRenderLock } from './render-lock.mjs';
import { FRAME_SIZES, compositionOf } from './render-narrado.mjs';
import {
  isFile, isNonNegativeNumber, isObject, isPositiveCount, nowOf, parseJsonObject, readJson,
} from './valores.mjs';
import { findVideo } from './video.mjs';

const RUNNER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'blender', 'animar.py');
const STAGE = path.join(path.dirname(RUNNER), 'palco.py');
const WORK_FOLDER = path.join(os.tmpdir(), 'estudio-animacoes');
const MODEL_SCRIPT = 'modelo.py';
const PROOFS = 'provas';
// The longest arrival of the template that draws the next shot over the end of this one (movimento.tsx).
const LONGEST_ARRIVAL_FRAMES = 18;
const PROOF_MOMENTS = [0.02, 0.5, 0.98];
const REGISTRO_SCHEMA_VERSION = 1;
const LOG_BYTES = 256 * 1024 * 1024;
const EVENT = /^ESTUDIO (\{.*\})\s*$/gm;

const twoDigits = (number) => String(number).padStart(2, '0');
const shotScript = (modelo, cena) => `${ANIMACOES}/${modelo}/cena-${twoDigits(cena)}.py`;
const modelScript = (modelo) => `${ANIMACOES}/${modelo}/${MODEL_SCRIPT}`;

function requestOf(text) {
  const { value, problem } = parseJsonObject(text, 'cenas (the numbers of the shots) and, for stills to look at first, prova');
  if (problem) return { problem };
  const unknown = Object.keys(value).find((key) => !['cenas', 'prova'].includes(key));
  if (unknown) return { problem: `${unknown} is not a field of the request (cenas, prova)` };
  const { cenas, prova = false } = value;
  if (!Array.isArray(cenas) || cenas.length === 0 || !cenas.every(isPositiveCount) || new Set(cenas).size !== cenas.length) {
    return { problem: 'cenas must list the numbers of the animacao shots to draw, each once, like [12, 31]' };
  }
  const moments = Array.isArray(prova) && prova.length > 0 && prova.every(isNonNegativeNumber);
  if (typeof prova !== 'boolean' && !moments) return { problem: 'prova must be true (the start, the middle and the end of each shot) or a list of seconds of the shot' };
  return { cenas, prova };
}

function wordsOfShot(palavras, { inicio, fim }) {
  return palavras.flatMap(({ w, s, e }, indice) => (s >= inicio - 1 / NARRADO_FPS && s < fim
    ? [{ indice, w, s: Math.max(0, roundMs(s - inicio)), e: roundMs(e - inicio) }] : []));
}

const framesOnScreen = ({ inicio, fim }) => Math.round(fim * NARRADO_FPS) - Math.round(inicio * NARRADO_FPS);

function stageOf(folder, projetoNome, videoNome) {
  const stage = narradoBuildStage(folder, projetoNome, videoNome);
  if (stage.refusal) return stage;
  const { projeto, video, dir } = stage;
  const refuse = (reason, extra = {}) => ({ refusal: { reason, projeto, video, ...extra } });
  const { data, reason } = readPlano(dir);
  if (reason) return refuse(reason);
  if (!data.aprovadoEm) return refuse('plano-not-approved');
  const checked = checkedPlano(findVideo(folder, projetoNome, videoNome), data);
  if (!checked.checked) return refuse(checked.reason);
  if (!checked.pronto.plano) return refuse('not-ready', { problemas: checked.problemas.plano });
  return { ...stage, document: data };
}

function shotOf({ dir, document }, cena, { palavras, tail: after }) {
  const planned = document.cenas[cena - 1];
  if (planned?.tipo !== 'animacao') return { refusal: { reason: 'not-animacao-shot', cena, tipo: planned?.tipo ?? null } };
  const missing = [modelScript(planned.modelo), shotScript(planned.modelo, cena)].filter((file) => !isFile(videoPath(dir, file)));
  if (missing.length > 0) return { refusal: { reason: 'script-not-found', cena, arquivos: missing } };
  const onScreen = framesOnScreen(planned);
  return {
    cena, modelo: planned.modelo, segundos: roundMs(onScreen / NARRADO_FPS), quadros: onScreen + after, noQuadro: onScreen, palavras: wordsOfShot(palavras, planned),
  };
}

const sourceDigest = (context, shot) => jsonDigestOf([
  sha256Of(RUNNER), sha256Of(STAGE), sha256Of(videoPath(context.dir, modelScript(shot.modelo))), sha256Of(videoPath(context.dir, shotScript(shot.modelo, shot.cena))),
  context.cores, context.tamanho, shot.quadros, shot.palavras,
]);

const modelDigest = (context, modelo) => jsonDigestOf([sha256Of(STAGE), sha256Of(videoPath(context.dir, modelScript(modelo))), context.cores, context.tamanho]).slice(0, 16);

const workFolderOf = (digest) => path.join(WORK_FOLDER, digest.slice(0, 24));

function readRegistro(dir) {
  const animacoes = readJson(videoPath(dir, ANIMACOES_REGISTRO))?.animacoes;
  return Array.isArray(animacoes) ? animacoes.filter(isObject) : [];
}

function drawnBefore({ dir }, shot, digest) {
  return readRegistro(dir).findLast((entry) => entry.cena === shot.cena && entry.origem === digest
    && isFile(videoPath(dir, entry.arquivo)) && sha256Of(videoPath(dir, entry.arquivo)) === entry.sha256);
}

function freeName(dir, { cena, modelo }) {
  for (let version = 1; ; version += 1) {
    const name = `${ANIMACOES}/${twoDigits(cena)}_${modelo}${version === 1 ? '' : `_v${version}`}.mp4`;
    if (!fs.existsSync(videoPath(dir, name))) return name;
  }
}

const eventsOf = (stdout) => [...stdout.matchAll(EVENT)].map(([, json]) => JSON.parse(json));

function runBlender(context, modelo, shots) {
  const { blender, dir, cores, tamanho } = context;
  const inBlender = (file) => pathForBlender(blender, file);
  fs.mkdirSync(WORK_FOLDER, { recursive: true });
  const request = {
    ...tamanho,
    fps: NARRADO_FPS,
    cores,
    ...(process.env.ESTUDIO_BLENDER_MOTOR && { motor: process.env.ESTUDIO_BLENDER_MOTOR, amostras: 4 }),
    blend: inBlender(path.join(WORK_FOLDER, `${modelo}-${modelDigest(context, modelo)}.blend`)),
    modelo: inBlender(videoPath(dir, modelScript(modelo))),
    cenas: shots.map((shot) => ({
      cena: shot.cena,
      roteiro: inBlender(videoPath(dir, shotScript(modelo, shot.cena))),
      quadros: shot.quadros,
      segundos: shot.segundos,
      palavras: shot.palavras,
      ...(shot.prova ? { prova: shot.prova.map(([frame, file]) => [frame, inBlender(videoPath(dir, file))]) } : { pasta: inBlender(shot.pasta) }),
    })),
  };
  const requestFile = path.join(WORK_FOLDER, `pedido-${process.pid}.json`);
  fs.writeFileSync(requestFile, JSON.stringify(request));
  const run = runTool(blender.programa, [
    '-b', '--factory-startup', '--offline-mode', '--python-exit-code', '1', '-P', inBlender(RUNNER), '--', inBlender(requestFile),
  ], { encoding: 'utf8', maxBuffer: LOG_BYTES, windowsHide: true });
  fs.rmSync(requestFile, { force: true });
  const events = eventsOf(run.stdout ?? '');
  const failed = run.status !== 0 || !events.some(({ evento }) => evento === 'fim');
  return { events, message: failed ? tail(`${run.stderr ?? ''}\n${run.error?.message ?? ''}`, 1500).trim() || tail(run.stdout, 1500) : null };
}

function proofFrames(shot, prova) {
  const frames = prova === true
    ? PROOF_MOMENTS.map((part) => Math.max(1, Math.round(part * shot.noQuadro)))
    : prova.map((second) => Math.min(shot.noQuadro, 1 + Math.round(second * NARRADO_FPS)));
  return [...new Set(frames)].map((frame, index) => [frame, `${ANIMACOES}/${shot.modelo}/${PROOFS}/cena-${twoDigits(shot.cena)}-${index + 1}.png`]);
}

const byModel = (shots) => [...Map.groupBy(shots, ({ modelo }) => modelo)];

function prove(context, shots, prova) {
  const wanted = shots.map((shot) => ({ ...shot, prova: proofFrames(shot, prova) }));
  for (const [modelo, group] of byModel(wanted)) {
    const { message } = runBlender(context, modelo, group);
    if (message) return { refusal: { reason: 'blender-failed', modelo, message } };
  }
  return {
    cenas: wanted.map(({ cena, modelo, segundos, prova: drawn }) => ({
      cena, modelo, segundos, provas: drawn.map(([frame, arquivo]) => ({ segundo: roundMs((frame - 1) / NARRADO_FPS), arquivo })),
    })),
  };
}

function encode({ dir, ffmpeg, ffprobe }, shot, arquivo) {
  const target = videoPath(dir, arquivo);
  const partial = path.join(shot.pasta, 'clipe.mp4');
  const run = runTool(ffmpeg, [
    '-v', 'error', '-y', '-framerate', String(NARRADO_FPS), '-i', path.join(shot.pasta, '%04d.png'),
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-an', '-movflags', '+faststart', partial,
  ], { encoding: 'utf8' });
  if (run.status !== 0) return `the frames could not be made into a clip: ${tail(run.stderr)}`;
  const frames = Number(streamsOf(ffprobe, partial)?.picture?.nb_frames);
  if (frames !== shot.quadros) return `the clip has ${frames} frames and the shot needs ${shot.quadros}`;
  fs.copyFileSync(partial, target);
  return null;
}

function register({ dir, blender }, entry) {
  const animacoes = [...readRegistro(dir), { ...entry, blender: blender.versao, feitaEm: nowOf().toISOString() }];
  fs.writeFileSync(videoPath(dir, ANIMACOES_REGISTRO), `${JSON.stringify({ schemaVersion: REGISTRO_SCHEMA_VERSION, animacoes }, null, 2)}\n`);
}

function drawOne(context, shot) {
  const origem = sourceDigest(context, shot);
  const before = drawnBefore(context, shot, origem);
  if (before) return { cena: shot.cena, arquivo: before.arquivo, segundos: shot.segundos, reaproveitada: true };
  const drawing = { ...shot, pasta: workFolderOf(origem) };
  fs.mkdirSync(drawing.pasta, { recursive: true });
  const { events, message } = runBlender(context, shot.modelo, [drawing]);
  if (message) return { refusal: { reason: 'blender-failed', cena: shot.cena, modelo: shot.modelo, message } };
  const arquivo = freeName(context.dir, shot);
  const problem = encode(context, drawing, arquivo);
  if (problem) return { refusal: { reason: 'clip-failed', cena: shot.cena, message: problem } };
  register(context, {
    cena: shot.cena, modelo: shot.modelo, arquivo, sha256: sha256Of(videoPath(context.dir, arquivo)), origem,
  });
  fs.rmSync(drawing.pasta, { recursive: true, force: true });
  return {
    cena: shot.cena, arquivo, segundos: shot.segundos, reaproveitada: false, segundosDeRender: events.find(({ evento }) => evento === 'cena')?.segundos ?? null,
  };
}

function drawAll(context, shots) {
  const lock = takeRenderLock(context.folder);
  if ('owner' in lock) return { refusal: { reason: 'render-running', message: anotherRenderMessage(context.folder, lock.owner) } };
  const cenas = [];
  try {
    for (const shot of shots) {
      const drawn = drawOne(context, shot);
      if (drawn.refusal) return { refusal: { ...drawn.refusal, cenas } };
      cenas.push(drawn);
    }
    return { cenas };
  } finally {
    lock.release();
  }
}

export function animar(folder, projetoNome, videoNome, ffmpeg, ffprobe, requestText) {
  const stage = stageOf(folder, projetoNome, videoNome);
  if (stage.refusal) return { drawn: false, ...stage.refusal };
  const { projeto, video, dir, record } = stage;
  const refuse = (refusal) => ({ drawn: false, projeto, video, ...refusal });
  const { cenas, prova, problem } = requestOf(requestText);
  if (problem) return refuse({ reason: 'invalid-request', message: problem });
  const kit = kitOfVideo(dir);
  const { largura, altura } = FRAME_SIZES[compositionOf(record)];
  const after = Math.max(LONGEST_ARRIVAL_FRAMES, Math.round(((kit?.movimento?.entradaMs ?? 0) / 1000) * NARRADO_FPS));
  const palavras = readJson(videoPath(dir, PALAVRAS));
  const shots = cenas.map((cena) => shotOf(stage, cena, { palavras, tail: after }));
  const refused = shots.find(({ refusal }) => refusal);
  if (refused) return refuse(refused.refusal);
  if (!works(ffmpeg, '-version') || !works(ffprobe, '-version')) return refuse({ reason: 'no-ffmpeg' });
  const blender = findBlender();
  if (blender.reason) return refuse(blender);
  const context = {
    folder, dir, blender, ffmpeg, ffprobe, cores: kit?.cores ?? {}, tamanho: { largura, altura },
  };
  const result = prova ? prove(context, shots, prova) : drawAll(context, shots);
  if (result.refusal) return refuse(result.refusal);
  return { drawn: true, projeto, video, prova: Boolean(prova), blender: blender.versao, cenas: result.cenas };
}

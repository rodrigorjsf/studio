// `animar`: draws the `animacao` shots of a Narrado Vídeo with the Blender of her computer, so a
// mechanism the Narração explains is shown moving, at no price. The Animador 3D writes one model per
// subject (`animacoes/<modelo>/modelo.py`) and one short script per shot (`cena-NN.py`); the model is
// built once and every shot opens the same one (scripts/blender/animar.py). A shot is drawn twice: a
// draft at half size, which the Crítico de 3D judges (`registrar-critica-3d`), and the clip of the
// edit, which is refused until that judgement is recorded and the scripts changed after it.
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
  isFile, isNonNegativeNumber, isObject, isPositiveCount, isText, nowOf, parseJsonObject, readJson,
} from './valores.mjs';
import { addCostToInternalCounters, costProblem } from './turnos.mjs';
import { findVideo } from './video.mjs';

const RUNNER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'blender', 'animar.py');
const STAGE = path.join(path.dirname(RUNNER), 'palco.py');
const WORK_FOLDER = path.join(os.tmpdir(), 'estudio-animacoes');
const MODEL_SCRIPT = 'modelo.py';
const PROOFS = 'provas';
const DRAFTS = 'rascunho';
const ENGINES = { eevee: { rascunho: 16, final: 64 }, cycles: { rascunho: 24, final: 96 } };
const DEFAULT_ENGINE = 'eevee';
const TEST_SAMPLES = 4;
const SHEET = { columns: 4, rows: 3, width: 480 };
// A still at half size has a quarter of the points of a frame of the clip.
const HALF_SIZE_FACTOR = 4;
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
  const { value, problem } = parseJsonObject(text, 'cenas (the numbers of the shots) and, when they apply, prova, rascunho and motor');
  if (problem) return { problem };
  const unknown = Object.keys(value).find((key) => !['cenas', 'prova', 'rascunho', 'motor'].includes(key));
  if (unknown) return { problem: `${unknown} is not a field of the request (cenas, prova, rascunho, motor)` };
  const {
    cenas, prova = false, rascunho = false, motor = DEFAULT_ENGINE,
  } = value;
  if (!Array.isArray(cenas) || cenas.length === 0 || !cenas.every(isPositiveCount) || new Set(cenas).size !== cenas.length) {
    return { problem: 'cenas must list the numbers of the animacao shots to draw, each once, like [12, 31]' };
  }
  const moments = Array.isArray(prova) && prova.length > 0 && prova.every(isNonNegativeNumber);
  if (typeof prova !== 'boolean' && !moments) return { problem: 'prova must be true (the start, the middle and the end of each shot) or a list of seconds of the shot' };
  if (typeof rascunho !== 'boolean') return { problem: 'rascunho must be true (the draft the Crítico de 3D judges) or false' };
  if (prova && rascunho) return { problem: 'ask for the stills (prova) or for the draft (rascunho), one at a time' };
  if (!Object.hasOwn(ENGINES, motor)) return { problem: `motor must be one of: ${Object.keys(ENGINES).join(', ')}` };
  return {
    cenas, prova, rascunho, motor,
  };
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

const scriptsDigest = ({ dir }, { modelo, cena }) => jsonDigestOf([
  sha256Of(videoPath(dir, modelScript(modelo))), sha256Of(videoPath(dir, shotScript(modelo, cena))),
]);

const sourceDigest = (context, shot) => jsonDigestOf([
  sha256Of(RUNNER), sha256Of(STAGE), scriptsDigest(context, shot), context.cores, context.tamanho, context.desenho, shot.quadros, shot.palavras,
]);

const modelDigest = (context, modelo) => jsonDigestOf([sha256Of(STAGE), sha256Of(videoPath(context.dir, modelScript(modelo))), context.cores, context.tamanho]).slice(0, 16);

const workFolderOf = (digest) => path.join(WORK_FOLDER, digest.slice(0, 24));

function readRegistro(dir) {
  const read = readJson(videoPath(dir, ANIMACOES_REGISTRO));
  const listOf = (key) => (Array.isArray(read?.[key]) ? read[key].filter(isObject) : []);
  return { rascunhos: listOf('rascunhos'), criticas: listOf('criticas'), animacoes: listOf('animacoes') };
}

const writeRegistro = (dir, registro) => fs.writeFileSync(
  videoPath(dir, ANIMACOES_REGISTRO),
  `${JSON.stringify({ schemaVersion: REGISTRO_SCHEMA_VERSION, ...registro }, null, 2)}\n`,
);

function addToRegistro(dir, key, entry) {
  const registro = readRegistro(dir);
  writeRegistro(dir, { ...registro, [key]: [...registro[key], entry] });
}

function drawnBefore({ dir }, shot, digest) {
  return readRegistro(dir).animacoes.findLast((entry) => entry.cena === shot.cena && entry.origem === digest
    && isFile(videoPath(dir, entry.arquivo)) && sha256Of(videoPath(dir, entry.arquivo)) === entry.sha256);
}

const judgedScriptsOf = (critica, cena) => critica.cenas.find((judged) => judged.cena === cena)?.roteiros;

// The clip of the edit evolves from the draft the Crítico de 3D judged: it needs the judgement and a
// script changed after it.
function draftRefusal(context, shot) {
  const critica = readRegistro(context.dir).criticas.findLast((entry) => judgedScriptsOf(entry, shot.cena));
  if (!critica) return { reason: 'draft-not-judged', cena: shot.cena, message: 'draw the draft of this shot (rascunho) and have the Crítico de 3D judge it before its clip' };
  if (judgedScriptsOf(critica, shot.cena) !== scriptsDigest(context, shot)) return null;
  return { reason: 'same-as-draft', cena: shot.cena, message: 'modelo.py and the script of this shot are the ones the Crítico de 3D judged: work its points into them before drawing the clip' };
}

function freeName(dir, { cena, modelo }) {
  for (let version = 1; ; version += 1) {
    const name = `${ANIMACOES}/${twoDigits(cena)}_${modelo}${version === 1 ? '' : `_v${version}`}.mp4`;
    if (!fs.existsSync(videoPath(dir, name))) return name;
  }
}

const eventsOf = (stdout) => [...stdout.matchAll(EVENT)].map(([, json]) => JSON.parse(json));
const eventOf = (events, name) => events.find(({ evento }) => evento === name);

function runBlender(context, modelo, shots) {
  const {
    blender, dir, cores, tamanho, desenho,
  } = context;
  const inBlender = (file) => pathForBlender(blender, file);
  fs.mkdirSync(WORK_FOLDER, { recursive: true });
  const request = {
    ...tamanho,
    ...desenho,
    fps: NARRADO_FPS,
    cores,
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
  if (run.status === 0 && eventOf(events, 'fim')) return { events, placa: eventOf(events, 'placa')?.placa ?? null };
  const message = tail(`${run.stderr ?? ''}\n${run.error?.message ?? ''}`, 1500).trim() || tail(run.stdout, 1500);
  return { refusal: { reason: eventOf(events, 'sem-placa') ? 'no-graphics-card' : 'blender-failed', modelo, message } };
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
  const cenas = [];
  for (const [modelo, group] of byModel(wanted)) {
    const { refusal, events, placa } = runBlender(context, modelo, group);
    if (refusal) return { refusal };
    for (const shot of group) {
      const { segundosPorQuadro = null } = events.find(({ evento, cena }) => evento === 'cena' && cena === shot.cena) ?? {};
      cenas.push({
        cena: shot.cena,
        modelo,
        segundos: shot.segundos,
        placa,
        provas: shot.prova.map(([frame, arquivo]) => ({ segundo: roundMs((frame - 1) / NARRADO_FPS), arquivo })),
        minutosDoClipe: segundosPorQuadro === null ? null : Math.ceil((segundosPorQuadro * HALF_SIZE_FACTOR * shot.quadros) / 60),
      });
    }
  }
  return { cenas };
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
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(partial, target);
  return null;
}

// Moments of the whole shot on one picture, in order, so its movement can be read without playing it.
function contactSheet({ dir, ffmpeg }, shot, folha) {
  const target = videoPath(dir, folha);
  const step = Math.max(1, Math.ceil(shot.noQuadro / (SHEET.columns * SHEET.rows)));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const run = runTool(ffmpeg, [
    '-v', 'error', '-y', '-framerate', String(NARRADO_FPS), '-i', path.join(shot.pasta, '%04d.png'),
    '-vf', `select=lt(n\\,${shot.noQuadro})*not(mod(n\\,${step})),scale=${SHEET.width}:-2,tile=${SHEET.columns}x${SHEET.rows}`, '-frames:v', '1', '-q:v', '3', target,
  ], { encoding: 'utf8' });
  if (run.status !== 0) return { problem: `the contact sheet could not be made: ${tail(run.stderr)}` };
  const count = Math.ceil(shot.noQuadro / step);
  return { folha, momentos: Array.from({ length: count }, (_, index) => roundMs((index * step) / NARRADO_FPS)) };
}

const sheetName = ({ modelo, cena }, folder) => `${ANIMACOES}/${modelo}/${folder}/cena-${twoDigits(cena)}.jpg`;

function drawOne(context, shot) {
  const { dir, rascunho, blender } = context;
  const origem = sourceDigest(context, shot);
  const before = rascunho ? null : drawnBefore(context, shot, origem);
  if (before) return { cena: shot.cena, arquivo: before.arquivo, segundos: shot.segundos, reaproveitada: true };
  const drawing = { ...shot, pasta: workFolderOf(origem) };
  fs.mkdirSync(drawing.pasta, { recursive: true });
  const { refusal, events, placa } = runBlender(context, shot.modelo, [drawing]);
  if (refusal) return { refusal: { ...refusal, cena: shot.cena } };
  const arquivo = rascunho ? sheetName(shot, DRAFTS).replace(/jpg$/, 'mp4') : freeName(dir, shot);
  const problem = encode(context, drawing, arquivo);
  if (problem) return { refusal: { reason: 'clip-failed', cena: shot.cena, message: problem } };
  const sheet = contactSheet(context, drawing, sheetName(shot, rascunho ? DRAFTS : PROOFS));
  if (sheet.problem) return { refusal: { reason: 'clip-failed', cena: shot.cena, message: sheet.problem } };
  addToRegistro(dir, rascunho ? 'rascunhos' : 'animacoes', {
    cena: shot.cena, modelo: shot.modelo, arquivo, sha256: sha256Of(videoPath(dir, arquivo)), origem, roteiros: scriptsDigest(context, shot), motor: context.desenho.motor, placa, blender: blender.versao, feitaEm: nowOf().toISOString(),
  });
  fs.rmSync(drawing.pasta, { recursive: true, force: true });
  return {
    cena: shot.cena, arquivo, segundos: shot.segundos, ...sheet, ...(!rascunho && { reaproveitada: false }), placa, segundosDeRender: eventOf(events, 'cena')?.segundos ?? null,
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

function drawingOf({ prova, rascunho, motor }) {
  const forced = process.env.ESTUDIO_BLENDER_MOTOR;
  return {
    motor: forced ?? motor,
    amostras: forced ? TEST_SAMPLES : ENGINES[motor][rascunho ? 'rascunho' : 'final'],
    meia: Boolean(prova || rascunho),
    ...(forced && { processador: true }),
  };
}

export function animar(folder, projetoNome, videoNome, ffmpeg, ffprobe, requestText) {
  const stage = stageOf(folder, projetoNome, videoNome);
  if (stage.refusal) return { drawn: false, ...stage.refusal };
  const { projeto, video, dir, record } = stage;
  const refuse = (refusal) => ({ drawn: false, projeto, video, ...refusal });
  const {
    cenas, prova, rascunho, motor, problem,
  } = requestOf(requestText);
  if (problem) return refuse({ reason: 'invalid-request', message: problem });
  const kit = kitOfVideo(dir);
  const { largura, altura } = FRAME_SIZES[compositionOf(record)];
  const after = Math.max(LONGEST_ARRIVAL_FRAMES, Math.round(((kit?.movimento?.entradaMs ?? 0) / 1000) * NARRADO_FPS));
  const palavras = readJson(videoPath(dir, PALAVRAS));
  const shots = cenas.map((cena) => shotOf(stage, cena, { palavras, tail: after }));
  const refused = shots.find(({ refusal }) => refusal)?.refusal ?? (prova || rascunho ? null : shots.map((shot) => draftRefusal({ dir }, shot)).find(Boolean));
  if (refused) return refuse(refused);
  if (!works(ffmpeg, '-version') || !works(ffprobe, '-version')) return refuse({ reason: 'no-ffmpeg' });
  const blender = findBlender();
  if (blender.reason) return refuse(blender);
  const context = {
    folder, dir, blender, ffmpeg, ffprobe, rascunho, cores: kit?.cores ?? {}, tamanho: { largura, altura }, desenho: drawingOf({ prova, rascunho, motor }),
  };
  const result = prova ? prove(context, shots, prova) : drawAll(context, shots);
  if (result.refusal) return refuse(result.refusal);
  return {
    drawn: true, projeto, video, prova: Boolean(prova), rascunho, motor: context.desenho.motor, blender: blender.versao, cenas: result.cenas,
  };
}

function critiqueOf(text, known) {
  const { value, problem } = parseJsonObject(text, 'veredito, cenas, pontos and, when they apply, naoConferido and custo');
  if (problem) return { problem };
  const unknown = Object.keys(value).find((key) => !['veredito', 'cenas', 'pontos', 'naoConferido', 'custo'].includes(key));
  if (unknown) return { problem: `${unknown} is not a field of the judgement (veredito, cenas, pontos, naoConferido, custo)` };
  const {
    veredito, cenas, pontos, naoConferido = [], custo,
  } = value;
  if (!['aprovado', 'reprovado'].includes(veredito)) return { problem: 'veredito must be aprovado or reprovado' };
  if (!Array.isArray(cenas) || cenas.length === 0 || new Set(cenas).size !== cenas.length) return { problem: 'cenas must list the shots that were judged, each once' };
  const without = cenas.find((cena) => !known.has(cena));
  if (without !== undefined) return { problem: `cena ${without} has no draft to judge` };
  const isPoint = (point) => isObject(point) && cenas.includes(point.cena) && isText(point.codigo) && isText(point.ponto);
  if (!Array.isArray(pontos) || !pontos.every(isPoint)) return { problem: 'pontos must list what to improve, each with the cena (one of cenas), the codigo and the ponto' };
  const silent = cenas.find((cena) => !pontos.some((point) => point.cena === cena));
  if (silent !== undefined) return { problem: `cena ${silent} has no point: a draft always has something to evolve` };
  if (!Array.isArray(naoConferido) || !naoConferido.every(isText)) return { problem: 'naoConferido must list, in words, what the judgement could not check' };
  const cost = custo === undefined ? null : costProblem(custo);
  if (cost) return { problem: cost };
  return {
    veredito, cenas, pontos: pontos.map(({ cena, codigo, ponto }) => ({ cena, codigo, ponto })), naoConferido, custo,
  };
}

// The judgement of the Crítico de 3D on the drafts, which frees the clips once the scripts evolve.
export function registrarCritica3d(folder, projetoNome, videoNome, critiqueText) {
  const stage = stageOf(folder, projetoNome, videoNome);
  if (stage.refusal) return { recorded: false, ...stage.refusal };
  const { projeto, video, dir } = stage;
  const latest = new Map(readRegistro(dir).rascunhos.map((draft) => [draft.cena, draft]));
  const { problem, custo, ...critique } = critiqueOf(critiqueText, latest);
  if (problem) {
    return {
      recorded: false, projeto, video, reason: 'invalid-critique', message: problem,
    };
  }
  addToRegistro(dir, 'criticas', {
    ...critique, cenas: critique.cenas.map((cena) => ({ cena, roteiros: latest.get(cena).roteiros })), em: nowOf().toISOString(),
  });
  if (custo) addCostToInternalCounters(dir, custo);
  return {
    recorded: true, projeto, video, veredito: critique.veredito, cenas: critique.cenas, pontos: critique.pontos.length, proximoPasso: 'desenhar-de-novo',
  };
}

import fs from 'node:fs';
import path from 'node:path';
import { sha256IfPresent, sha256Of } from '../../mcp/file-hash.mjs';
import { isAnimation } from './animacao-plano.mjs';
import { mixedAudioProblem } from './audio-narrado.mjs';
import { narradoBuildStage } from './construcao-narrado.mjs';
import { conviteOfRender } from './convite.mjs';
import { previaJudgement } from './espectador.mjs';
import { nfc } from './estado.mjs';
import { framingRefusal } from './enquadramento.mjs';
import { clipDrawingRefusal } from './filmagens.mjs';
import { renderEndIn, renderEndOf } from './fim-do-render.mjs';
import { NARRADO_FPS, ONE_FRAME, SHOT_KINDS_WITH_FILE } from './plano-narrado.mjs';
import { copiesAreCurrent, makeRenderCopies, shotsDrawingCopies } from './fotos-de-render.mjs';
import {
  AUDIO_MIXADO, CLIP_FILE, CONSTRUCAO, ENQUADRAMENTO, PARTES_DO_RENDER, PARTES_PLANO, PLANO, PROPS_DO_RENDER,
} from './layout.mjs';
import { openProjeto } from './licencas.mjs';
import {
  mediaOf, packetTimesOf, roundMs, streamsOf,
} from './medidas.mjs';
import { lockOf, videoPath } from './narracao-estagio.mjs';
import { outdatedSharedFiles } from './modelo.mjs';
import { stagesHash } from './palco.mjs';
import { plano } from './plano.mjs';
import { depthMapsHash, forgetOldMaps, shotsWithoutDepth } from './profundidade.mjs';
import { runTool, works } from './programa.mjs';
import { refusedWith } from './turnos.mjs';
import {
  isObject, parseSingleInput, readJson,
} from './valores.mjs';
import { isShort } from './video.mjs';

export const COMPOSITION = 'NarradoLongo';
export const SHORT_COMPOSITION = 'NarradoCurto';
export const FRAMES_PER_PART = 9000;
const FRAME_TOLERANCE = 0.001;
export const AUDIO_BITRATE = '384k';
export const AUDIO_SAMPLE_RATE = 48000;
const PARTS_LIST = `${CONSTRUCAO}/partes.txt`;
export const FRAME_SIZES = {
  [COMPOSITION]: { largura: 1920, altura: 1080 },
  [SHORT_COMPOSITION]: { largura: 1080, altura: 1920 },
};

const partName = (number, digits) => `parte-${String(number).padStart(digits, '0')}.mp4`;
export const compositionOf = (record) => (isShort(record) ? SHORT_COMPOSITION : COMPOSITION);

export function buildContext(folder, projetoNome, videoNome, stage = narradoBuildStage(folder, projetoNome, videoNome)) {
  if (stage.refusal) return { refusal: stage.refusal };
  const { projeto, video, dir, record } = stage;
  const refuse = (reason, extra = {}) => ({ refusal: { reason, projeto, video, ...extra } });
  const checked = plano(folder, projetoNome, videoNome);
  if (!checked.checked) return refuse(checked.reason);
  const document = readJson(videoPath(dir, PLANO));
  if (!document.aprovadoEm) return refuse('plano-not-approved');
  if (!checked.pronto.plano) return refuse('not-ready', { problemas: checked.problemas.plano });
  const lock = lockOf(dir);
  const mixProblem = mixedAudioProblem(dir, lock);
  if (mixProblem) return refuse(mixProblem.reason, mixProblem);
  return {
    projeto, video, dir, document, lock, folder, projetoNome, composition: compositionOf(record), end: renderEndOf(record, lock),
  };
}

export function assetProblems({ dir, document, video, folder, projetoNome }) {
  const registro = openProjeto(folder, projetoNome);
  const missing = [];
  const unrecorded = [];
  document.cenas.forEach((cena, index) => {
    if (!SHOT_KINDS_WITH_FILE.includes(cena.tipo)) return;
    const shot = { cena: index + 1, tipo: cena.tipo, ativo: cena.ativo ?? null };
    const file = cena.ativo ? videoPath(dir, cena.ativo) : null;
    if (!file || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
      missing.push(shot);
      return;
    }
    if (cena.tipo !== 'arquivo') return;
    const hash = sha256Of(file);
    const recorded = registro.entradas?.find((entry) => entry.hash === hash
      && (nfc(entry.arquivo) === nfc(`videos/${video}/${cena.ativo}`) || entry.colocacoes.some((place) => nfc(place.video) === nfc(video))));
    if (!recorded) unrecorded.push(shot);
  });
  return { missing, unrecorded };
}

// The archive clips and the 3D ones the edit cannot draw as it frames them, each with its shot.
export function clipProblems({ dir, document, composition }, ffprobe) {
  const framing = readJson(videoPath(dir, ENQUADRAMENTO));
  return document.cenas.flatMap((cena, index) => {
    if (!(cena.tipo === 'arquivo' || isAnimation(cena)) || !CLIP_FILE.test(cena.ativo ?? '')) return [];
    const refusal = clipDrawingRefusal(mediaOf(ffprobe, videoPath(dir, cena.ativo)), {
      segundos: cena.fim - cena.inicio, quadro: framing?.cenas?.[String(index + 1)], frame: FRAME_SIZES[composition],
    });
    if (!refusal) return [];
    const { reason, ...details } = refusal;
    return [{
      cena: index + 1, ativo: cena.ativo, problema: reason, ...details,
    }];
  });
}

const hashIfPresent = (dir, relative) => sha256IfPresent(videoPath(dir, relative));
const framingHashOf = (dir) => hashIfPresent(dir, ENQUADRAMENTO);

function partsPlan(totalFrames, framesPerPart) {
  const count = Math.ceil(totalFrames / framesPerPart);
  const digits = Math.max(2, String(count).length);
  return Array.from({ length: count }, (_, index) => {
    const de = index * framesPerPart;
    const ate = Math.min(totalFrames, de + framesPerPart) - 1;
    return { n: index + 1, de, ate, quadros: ate - de + 1, arquivo: `${PARTES_DO_RENDER}/${partName(index + 1, digits)}` };
  });
}

function framesPerPartOf(requestText) {
  if (requestText === undefined) return { framesPerPart: FRAMES_PER_PART };
  const { value, problem } = parseSingleInput(requestText, 'quadrosPorParte', {
    of: 'the plan',
    problemOf: (frames) => (Number.isInteger(frames) && frames > 0 ? null : 'quadrosPorParte must be a whole number above 0'),
  });
  if (problem) return { refusal: { reason: 'invalid-request', message: problem } };
  return { framesPerPart: value.quadrosPorParte ?? FRAMES_PER_PART };
}

// The composition is handed the closing, and reads the rest of the Vídeo by itself.
export const narradoProps = ({ dir, projeto, video }) => ({
  projeto, video, formato: null, fechamento: renderEndIn(dir)?.fechamento ?? 0,
});

export const renderPropsFileOf = (dir, plan) => ((plan?.fotos?.length ?? 0) > 0 ? videoPath(dir, PROPS_DO_RENDER) : null);

function writeRenderProps({ dir, projeto, video, document }, copies) {
  const file = videoPath(dir, PROPS_DO_RENDER);
  if (copies.length === 0) {
    fs.rmSync(file, { force: true });
    return;
  }
  const props = { ...narradoProps({ dir, projeto, video }), cenas: shotsDrawingCopies(document.cenas, copies) };
  fs.writeFileSync(file, `${JSON.stringify(props)}\n`);
}

export function fullRenderJudgement(folder, { projeto, video, dir }) {
  const { refusal, ...judgement } = previaJudgement(folder, dir);
  if (!refusal) return judgement;
  return { ...judgement, refusal: refusedWith((reason, extra) => ({ reason, projeto, video, ...extra }), refusal) };
}

export function partesDoRender(folder, projetoNome, videoNome, ffmpeg, ffprobe, requestText) {
  const context = buildContext(folder, projetoNome, videoNome);
  if (context.refusal) return { planned: false, ...context.refusal };
  const {
    projeto, video, dir, composition, document, end,
  } = context;
  const judgement = fullRenderJudgement(folder, context);
  if (judgement.refusal) return { planned: false, ...judgement.refusal };
  const { framesPerPart, refusal } = framesPerPartOf(requestText);
  if (refusal) return { planned: false, projeto, video, ...refusal };
  if (!works(ffmpeg, '-version') || !works(ffprobe, '-version')) return { planned: false, reason: 'no-ffmpeg', projeto, video };
  const desatualizados = outdatedSharedFiles(folder);
  if (desatualizados.length > 0) return { planned: false, reason: 'modelo-desatualizado', projeto, video, arquivos: desatualizados };
  const assets = assetProblems(context);
  if (assets.missing.length > 0) return { planned: false, reason: 'missing-assets', projeto, video, cenas: assets.missing };
  if (assets.unrecorded.length > 0) return { planned: false, reason: 'unrecorded-assets', projeto, video, cenas: assets.unrecorded };
  const clips = clipProblems(context, ffprobe);
  if (clips.length > 0) return { planned: false, reason: 'clips-not-ready', projeto, video, cenas: clips };
  const framing = framingRefusal({ dir, document, curto: composition === SHORT_COMPOSITION });
  if (framing) return { planned: false, projeto, video, ...framing };
  const convite = conviteOfRender(dir);
  if (convite.refusal) return { planned: false, projeto, video, ...convite.refusal };
  const made = makeRenderCopies({
    dir, document, frame: FRAME_SIZES[composition], framing: readJson(videoPath(dir, ENQUADRAMENTO)), ffmpeg, ffprobe,
  });
  if (made.refusal) return { planned: false, projeto, video, ...made.refusal };

  forgetOldMaps(dir);
  const semProfundidade = shotsWithoutDepth(dir, document.cenas);
  const totalFrames = end.quadros;
  const partes = partsPlan(totalFrames, framesPerPart);
  const folderOfParts = videoPath(dir, PARTES_DO_RENDER);
  fs.mkdirSync(folderOfParts, { recursive: true });
  fs.readdirSync(folderOfParts).filter((name) => name.endsWith('.mp4')).forEach((name) => fs.rmSync(path.join(folderOfParts, name)));
  writeRenderProps(context, made.copies);
  fs.writeFileSync(videoPath(dir, PARTES_PLANO), `${JSON.stringify({
    schemaVersion: 1,
    composicao: composition,
    fps: NARRADO_FPS,
    quadros: totalFrames,
    fechamento: end.fechamento,
    quadrosPorParte: framesPerPart,
    planoSha256: sha256Of(videoPath(dir, PLANO)),
    audioSha256: sha256Of(videoPath(dir, AUDIO_MIXADO)),
    enquadramentoSha256: framingHashOf(dir),
    profundidadeSha256: depthMapsHash(dir),
    palcosSha256: stagesHash(dir),
    fotos: made.copies,
    partes,
  }, null, 2)}\n`);
  return {
    planned: true,
    projeto,
    video,
    composicao: composition,
    fps: NARRADO_FPS,
    quadros: totalFrames,
    pasta: PARTES_DO_RENDER,
    fotos: made.copies.map(({ sha256, ...copy }) => copy),
    partes: partes.map(({ n, de, ate, quadros, arquivo }) => ({ n, quadros: `${de}-${ate}`, total: quadros, arquivo })),
    ...(convite.place && { convite: convite.place }),
    ...(convite.none && { semConvite: convite.none }),
    ...(semProfundidade.length > 0 && { semProfundidade }),
    ...(judgement.pontoEmAberto?.length > 0 && { pontoEmAberto: judgement.pontoEmAberto }),
  };
}

function probePart(ffprobe, file) {
  const probed = streamsOf(ffprobe, file);
  const picture = probed?.picture;
  if (!picture) return null;
  return {
    audioStreams: probed.audio.length,
    // The profile and level tell NVENC parts from x264 ones: joined without re-encoding, a file
    // whose stream parameters change at a part boundary can glitch there.
    format: [picture.codec_name, picture.profile, picture.level, picture.width, picture.height, picture.pix_fmt, picture.avg_frame_rate].join(' '),
    frames: Number(picture.nb_frames),
  };
}

export function partsProblem(dir, ffprobe, plan) {
  const missing = plan.partes.filter(({ arquivo }) => !fs.existsSync(videoPath(dir, arquivo))).map(({ n }) => n);
  if (missing.length > 0) return { reason: 'missing-parts', partes: missing };
  const probed = plan.partes.map((part) => ({ part, media: probePart(ffprobe, videoPath(dir, part.arquivo)) }));
  const unreadable = probed.filter(({ media }) => media === null).map(({ part }) => part.n);
  if (unreadable.length > 0) return { reason: 'unreadable-parts', partes: unreadable };
  const withSound = probed.filter(({ media }) => media.audioStreams > 0).map(({ part }) => part.n);
  if (withSound.length > 0) return { reason: 'part-has-audio', partes: withSound };
  const short = probed.filter(({ part, media }) => media.frames !== part.quadros).map(({ part, media }) => ({ n: part.n, esperados: part.quadros, encontrados: media.frames }));
  if (short.length > 0) return { reason: 'part-frames-mismatch', partes: short };
  const formats = [...new Set(probed.map(({ media }) => media.format))];
  if (formats.length > 1) return { reason: 'part-format-differs', formatos: formats };
  return null;
}

function concatList(dir, plan) {
  const quote = (file) => file.split(path.sep).join('/').replaceAll("'", "'\\''");
  return plan.partes.map(({ arquivo }) => `file '${quote(videoPath(dir, arquivo))}'\n`).join('');
}

function timingOf(stream) {
  const [start, duration] = [Number(stream?.start_time), Number(stream?.duration)];
  return Number.isFinite(start) && duration > 0 ? { start, end: start + duration } : null;
}

export function driftOf(ffprobe, file, plan) {
  const pictureTimes = packetTimesOf(ffprobe, file, 'v:0');
  const probed = streamsOf(ffprobe, file);
  const picture = timingOf(probed?.picture);
  const audio = timingOf(probed?.audio[0]);
  if (!pictureTimes || picture === null || audio === null) return { problems: ['the joined file could not be measured'] };
  const problems = [];
  if (pictureTimes.length !== plan.quadros) problems.push(`the picture has ${pictureTimes.length} frames, the plan ${plan.quadros}`);
  const junctions = plan.partes.slice(1).map(({ de }) => ({
    quadro: de, esperado: roundMs(de / plan.fps), medido: pictureTimes[de] === undefined ? null : roundMs(pictureTimes[de]),
  }));
  const offsets = pictureTimes.map((time, index) => Math.abs(time - index / plan.fps));
  const worst = Math.max(0, ...offsets);
  if (worst > FRAME_TOLERANCE) problems.push(`a frame sits ${roundMs(worst)} s off its place on the 30 fps clock`);
  const startGap = audio.start - picture.start;
  if (Math.abs(startGap) > ONE_FRAME) problems.push(`the audio starts ${roundMs(startGap)} s from the picture's start (more than one frame)`);
  const endGap = audio.end - picture.start - pictureTimes.length / plan.fps;
  if (Math.abs(endGap) > ONE_FRAME) problems.push(`the audio ends ${roundMs(endGap)} s from the picture's end (more than one frame)`);
  return {
    problems,
    deriva: {
      maximaDoQuadroSeg: roundMs(worst), inicioDoAudioSeg: roundMs(startGap), fimDoAudioSeg: roundMs(endGap), juncoes: junctions,
    },
    duracaoImagemSeg: roundMs(pictureTimes.length / plan.fps),
    duracaoAudioSeg: roundMs(audio.end - audio.start),
  };
}

function destinationOf(dir, destino) {
  const parts = typeof destino === 'string' ? destino.split('/') : [];
  const inside = parts.length > 0 && !path.isAbsolute(destino) && !destino.includes('\\') && !parts.some((part) => ['', '.', '..'].includes(part));
  return inside && destino.toLowerCase().endsWith('.mp4') ? videoPath(dir, destino) : null;
}

export function currentPartsPlan(dir) {
  const plan = readJson(videoPath(dir, PARTES_PLANO));
  if (!isObject(plan) || !Array.isArray(plan.partes)) return { reason: 'no-partes-plan' };
  const current = plan.planoSha256 === hashIfPresent(dir, PLANO) && plan.audioSha256 === hashIfPresent(dir, AUDIO_MIXADO)
    && (plan.enquadramentoSha256 ?? null) === framingHashOf(dir)
    && (plan.profundidadeSha256 ?? null) === depthMapsHash(dir)
    && (plan.palcosSha256 ?? null) === stagesHash(dir)
    && plan.fechamento === renderEndIn(dir)?.fechamento
    && copiesAreCurrent(dir, plan.fotos ?? []);
  return current ? { plan } : { reason: 'stale-partes' };
}

function tryDelete(file) {
  try {
    fs.rmSync(file, { force: true });
    return true;
  } catch {
    return false;
  }
}

const countDeletedParts = (dir, plan) => plan.partes.filter(({ arquivo }) => tryDelete(videoPath(dir, arquivo))).length;

export function juntarRender(folder, projetoNome, videoNome, destino, ffmpeg, ffprobe) {
  const context = buildContext(folder, projetoNome, videoNome);
  if (context.refusal) return { joined: false, ...context.refusal };
  const { projeto, video, dir } = context;
  const refuse = (reason, extra = {}) => ({ joined: false, reason, projeto, video, ...extra });
  const target = destinationOf(dir, destino);
  if (!target) return refuse('invalid-destino', { destino: destino ?? null });
  if (fs.existsSync(target)) return refuse('destino-exists', { destino });
  if (!works(ffmpeg, '-version') || !works(ffprobe, '-version')) return refuse('no-ffmpeg');
  const { plan, reason } = currentPartsPlan(dir);
  if (reason) return refuse(reason);
  const problem = partsProblem(dir, ffprobe, plan);
  if (problem) return refuse(problem.reason, problem);

  const list = videoPath(dir, PARTS_LIST);
  fs.writeFileSync(list, concatList(dir, plan));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const joined = runTool(ffmpeg, [
    '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-i', videoPath(dir, AUDIO_MIXADO), '-map', '0:v:0', '-map', '1:a:0',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', AUDIO_BITRATE, '-ar', String(AUDIO_SAMPLE_RATE), '-movflags', '+faststart', target,
  ], { encoding: 'utf8' });
  fs.rmSync(list, { force: true });
  if (joined.status !== 0) {
    fs.rmSync(target, { force: true });
    return refuse('join-failed', { message: joined.stderr.trim() });
  }
  const measured = driftOf(ffprobe, target, plan);
  if (measured.problems.length > 0) {
    fs.rmSync(target, { force: true });
    return refuse('drift', { problemas: measured.problems, deriva: measured.deriva ?? null });
  }
  const partesApagadas = countDeletedParts(dir, plan);
  return {
    joined: true,
    projeto,
    video,
    arquivo: nfc(destino),
    partes: plan.partes.length,
    quadros: plan.quadros,
    duracaoImagemSeg: measured.duracaoImagemSeg,
    duracaoAudioSeg: measured.duracaoAudioSeg,
    deriva: measured.deriva,
    partesApagadas,
  };
}

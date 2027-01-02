import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { narradoBuildStage } from './construcao-narrado.mjs';
import { framingRefusal } from './enquadramento.mjs';
import { copiesAreCurrent, makeRenderCopies, shotsDrawingCopies } from './fotos-de-render.mjs';
import {
  AUDIO_MIXADO, ENQUADRAMENTO, PREVIA_MUDA, PREVIA_PROPS, previaFileOf,
} from './layout.mjs';
import { outdatedSharedFiles } from './modelo.mjs';
import { kitOfVideo } from './kit.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { paradasOf } from './paradas.mjs';
import { NARRADO_FPS } from './plano-narrado.mjs';
import {
  currentPreview, firstMinuteOf, partsChanged, previewIsJoined, readPreview, writePreview,
} from './previa.mjs';
import { forgetOldMaps, shotsWithoutDepth } from './profundidade.mjs';
import { runTool, works } from './programa.mjs';
import {
  AUDIO_BITRATE, AUDIO_SAMPLE_RATE, FRAME_SIZES, assetProblems, buildContext, clipProblems, driftOf, narradoProps, partsProblem,
} from './render-narrado.mjs';
import { nowOf, readJson } from './valores.mjs';
import { isShort } from './video.mjs';

export const previewPropsFileOf = (dir, preview) => ((preview.fotos?.length ?? 0) > 0 ? videoPath(dir, PREVIA_PROPS) : null);

export function currentPreviewPlan(folder, dir) {
  const { preview, joined, reason } = currentPreview(folder, dir);
  if (reason) return { reason };
  return copiesAreCurrent(dir, preview.fotos ?? []) ? { preview, joined } : { reason: 'stale-previa' };
}

function writePreviewProps({ dir, projeto, video, document }, copies) {
  const file = videoPath(dir, PREVIA_PROPS);
  if (copies.length === 0) {
    fs.rmSync(file, { force: true });
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ ...narradoProps({ dir, projeto, video }), cenas: shotsDrawingCopies(document.cenas, copies) })}\n`);
}

export function previaDoRender(folder, projetoNome, videoNome, ffmpeg, ffprobe) {
  const stage = narradoBuildStage(folder, projetoNome, videoNome);
  if (stage.refusal) return { planned: false, ...stage.refusal };
  if (isShort(stage.record)) return { planned: false, reason: 'short-video', projeto: stage.projeto, video: stage.video };
  const context = buildContext(folder, projetoNome, videoNome, stage);
  if (context.refusal) return { planned: false, ...context.refusal };
  const { projeto, video, dir, document, composition } = context;
  const refuse = (reason, extra = {}) => ({ planned: false, reason, projeto, video, ...extra });
  if (!works(ffmpeg, '-version') || !works(ffprobe, '-version')) return refuse('no-ffmpeg');
  const outdated = outdatedSharedFiles(folder);
  if (outdated.length > 0) return refuse('modelo-desatualizado', { arquivos: outdated });
  const minute = firstMinuteOf(folder, dir);
  const assets = assetProblems({ ...context, document: { cenas: minute.shots } });
  if (assets.missing.length > 0) return refuse('missing-assets', { cenas: assets.missing });
  if (assets.unrecorded.length > 0) return refuse('unrecorded-assets', { cenas: assets.unrecorded });
  const clips = clipProblems({ ...context, document: { cenas: minute.shots } }, ffprobe);
  if (clips.length > 0) return refuse('clips-not-ready', { cenas: clips });

  const framing = framingRefusal({ dir, document: { cenas: minute.shots } });
  if (framing) return refuse(framing.reason, framing);

  forgetOldMaps(dir);
  const semProfundidade = shotsWithoutDepth(dir, minute.shots);
  const kept = readPreview(dir);
  const answer = {
    planned: true, projeto, video, composicao: composition, fps: NARRADO_FPS, quadros: minute.frames, duracaoSeg: minute.frames / NARRADO_FPS, impressao: minute.resumo, arquivo: previaFileOf(video), ...(semProfundidade.length > 0 && { semProfundidade }),
  };
  if (kept?.impressao.resumo === minute.resumo && previewIsJoined(dir, kept)) return { ...answer, needed: false, motivo: 'first-minute-unchanged' };

  const made = makeRenderCopies({
    dir, document: { cenas: minute.shots }, frame: FRAME_SIZES[composition], framing: readJson(videoPath(dir, ENQUADRAMENTO)), ffmpeg, ffprobe, keepOthers: true,
  });
  if (made.refusal) return refuse(made.refusal.reason, made.refusal);
  fs.rmSync(videoPath(dir, previaFileOf(video)), { force: true });
  fs.rmSync(videoPath(dir, PREVIA_MUDA), { force: true });
  writePreviewProps(context, made.copies);
  writePreview(dir, {
    composicao: composition,
    fps: NARRADO_FPS,
    quadros: answer.quadros,
    duracaoSeg: answer.duracaoSeg,
    impressao: { resumo: minute.resumo, partes: minute.partes },
    fotos: made.copies,
    mudo: PREVIA_MUDA,
    arquivo: answer.arquivo,
    planejadaEm: nowOf().toISOString(),
    juntadaEm: null,
    sha256: null,
  });
  return {
    ...answer,
    needed: true,
    mudo: PREVIA_MUDA,
    mudou: kept ? partsChanged(kept.impressao.partes, minute.partes) : [],
    fotos: made.copies.map(({ sha256, ...copy }) => copy),
  };
}

export function juntarPrevia(folder, projetoNome, videoNome, ffmpeg, ffprobe) {
  const context = buildContext(folder, projetoNome, videoNome);
  if (context.refusal) return { joined: false, ...context.refusal };
  const {
    projeto, video, dir, document,
  } = context;
  const refuse = (reason, extra = {}) => ({ joined: false, reason, projeto, video, ...extra });
  if (!works(ffmpeg, '-version') || !works(ffprobe, '-version')) return refuse('no-ffmpeg');
  const { preview, joined, reason } = currentPreviewPlan(folder, dir);
  if (reason) return refuse(reason);
  if (joined) return refuse('previa-already-made', { arquivo: preview.arquivo });
  const plan = { fps: preview.fps, quadros: preview.quadros, partes: [{ n: 1, quadros: preview.quadros, arquivo: preview.mudo }] };
  const problem = partsProblem(dir, ffprobe, plan);
  if (problem) return refuse(problem.reason, problem);

  const target = videoPath(dir, preview.arquivo);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const made = runTool(ffmpeg, [
    '-v', 'error', '-y', '-i', videoPath(dir, preview.mudo), '-i', videoPath(dir, AUDIO_MIXADO), '-map', '0:v:0', '-map', '1:a:0',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', AUDIO_BITRATE, '-ar', String(AUDIO_SAMPLE_RATE), '-t', String(preview.duracaoSeg), '-movflags', '+faststart', target,
  ], { encoding: 'utf8' });
  if (made.status !== 0) {
    fs.rmSync(target, { force: true });
    return refuse('join-failed', { message: made.stderr.trim() });
  }
  const measured = driftOf(ffprobe, target, plan);
  if (measured.problems.length > 0) {
    fs.rmSync(target, { force: true });
    return refuse('drift', { problemas: measured.problems, deriva: measured.deriva ?? null });
  }
  fs.rmSync(videoPath(dir, preview.mudo), { force: true });
  const paradas = paradasOf({
    ffmpeg, file: target, cenas: document.cenas, kit: kitOfVideo(dir),
  });
  writePreview(dir, {
    ...preview, juntadaEm: nowOf().toISOString(), sha256: sha256Of(target), paradas,
  });
  return {
    joined: true,
    projeto,
    video,
    arquivo: preview.arquivo,
    quadros: preview.quadros,
    duracaoSeg: preview.duracaoSeg,
    duracaoImagemSeg: measured.duracaoImagemSeg,
    duracaoAudioSeg: measured.duracaoAudioSeg,
    deriva: measured.deriva,
    paradas,
    mudoApagado: true,
  };
}

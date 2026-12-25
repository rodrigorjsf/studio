// How bright the pictures of a Narrado Vídeo are, from 0 (black) to 255 (white): measured in the
// finished render by the Prova, and estimated by `claridade` from the pictures and their framing
// before a render is paid for in hours. Cards and drawn diagrams are not pictures, so they do not count.
// Both also hold the burned-in captions against the picture behind them (legenda-legivel.mjs).
import path from 'node:path';
import fs from 'node:fs';
import { kitOfVideo } from './kit.mjs';
import { captionProblem, captionsNeedAPicture, unreadableCaptions } from './legenda-legivel.mjs';
import { CLIP_FILE, ENQUADRAMENTO, IMAGE_FILE, PLANO } from './layout.mjs';
import { CLARIDADE_ALVO, CLARIDADE_MINIMA_DA_CENA, CLARIDADE_MINIMA_DO_VIDEO } from './limites.mjs';
import { inconclusive } from './pacote.mjs';
import { isInsideVideo } from './plano-narrado.mjs';
import { works } from './programa.mjs';
import {
  brightnessOfLook, framingOf, lookOf, lookSizeOf, unreadableByShot,
} from './prova-quadros.mjs';
import { FRAME_SIZES, compositionOf } from './render-narrado.mjs';
import { schedulerOfThisComputer } from './scheduler.mjs';
import {
  NOMES_DE_TOM, TOM_SOMBRIO, chosenTom, isTomChosen,
} from './tom.mjs';
import { isObject, readJson } from './valores.mjs';
import { findVideo, readVideoRecord } from './video.mjs';

const SHOTS_WITH_PICTURE = ['arquivo', 'ia'];

const isPicture = (cena) => isObject(cena) && SHOTS_WITH_PICTURE.includes(cena.tipo)
  && typeof cena.ativo === 'string' && (IMAGE_FILE.test(cena.ativo) || CLIP_FILE.test(cena.ativo))
  && cena.inicio < cena.fim;

const shotFraming = (enquadramento, number) => {
  const shot = enquadramento?.cenas?.[String(number)];
  return isObject(shot) ? shot : {};
};

function pictureShots(dir) {
  const cenas = readJson(path.join(dir, PLANO))?.cenas;
  const enquadramento = readJson(path.join(dir, ENQUADRAMENTO));
  return (Array.isArray(cenas) ? cenas : []).flatMap((cena, index) => {
    if (!isPicture(cena)) return [];
    const framing = shotFraming(enquadramento, index + 1);
    const tom = chosenTom(framing.tom, enquadramento?.tom);
    return [{
      cena: index + 1, ativo: cena.ativo, segundos: cena.fim - cena.inicio, tom, darkOnPurpose: tom === TOM_SOMBRIO || framing.escurecer > 0,
    }];
  });
}

const round = (value) => Math.round(value);

// The channel's Kit may ask for the dark look on the whole Vídeo (`canal.visual.tom` "sombrio"):
// then nothing here is a problem. Otherwise a shot is dark only where it says so.
function judged(shots, brightnessOf, kit) {
  const measured = shots.flatMap((shot) => {
    const brilho = brightnessOf(shot);
    return typeof brilho === 'number' ? [{ ...shot, brilho }] : [];
  });
  const seconds = measured.reduce((sum, shot) => sum + shot.segundos, 0);
  const media = seconds > 0 ? measured.reduce((sum, shot) => sum + shot.brilho * shot.segundos, 0) / seconds : null;
  if (kit?.canal?.visual?.tom === TOM_SOMBRIO) return { measured, media, escuras: [], problems: [] };
  const escuras = measured.filter(({ brilho, darkOnPurpose }) => !darkOnPurpose && brilho < CLARIDADE_MINIMA_DA_CENA);
  const problems = [];
  if (media !== null && media < CLARIDADE_MINIMA_DO_VIDEO) {
    problems.push(`the pictures average a brightness of ${round(media)} of 255, under the ${CLARIDADE_MINIMA_DO_VIDEO} a viewer needs (aim for ${CLARIDADE_ALVO.join(' to ')})`);
  }
  if (escuras.length > 0) {
    problems.push(`too dark to read, under ${CLARIDADE_MINIMA_DA_CENA} of 255 and not marked "${TOM_SOMBRIO}": ${escuras.map(({ cena, brilho }) => `scene ${cena} (${round(brilho)})`).join(', ')}`);
  }
  return { measured, media, escuras, problems };
}

export function brightnessEntry({ dir, frames }) {
  if (!frames.quadros) return inconclusive('brightness', frames.message);
  const brightnessByShot = new Map(frames.quadros.map(({ cena, brilho }) => [cena, brilho]));
  const { media, escuras, problems } = judged(pictureShots(dir), ({ cena }) => brightnessByShot.get(cena), kitOfVideo(dir));
  return {
    check: 'brightness',
    status: problems.length > 0 ? 'failed' : 'passed',
    ...(problems.length > 0 ? { message: problems.join('; ') } : {}),
    media: media === null ? null : round(media),
    escuras: escuras.map(({ cena }) => cena),
  };
}

// The captions of the finished frames. A Kit with no captions has nothing to check.
export async function captionsEntry({
  scheduler, ffmpeg, dir, media, frames,
}) {
  const kit = kitOfVideo(dir);
  if (kit?.legendas?.ativas !== true) return null;
  if (!captionsNeedAPicture(kit)) return { check: 'captions', status: 'passed', contorno: kit.legendas.contorno };
  if (!frames.quadros) return inconclusive('captions', frames.message);
  const message = captionProblem(await unreadableByShot({
    scheduler, ffmpeg, dir, quadros: frames.quadros, kit, media,
  }));
  return { check: 'captions', status: message ? 'failed' : 'passed', ...(message && { message }), contorno: null };
}

async function estimatedShot({
  scheduler, ffmpeg, dir, size, framed, kit,
}, shot) {
  const none = { brilho: null, ilegiveis: [] };
  if (!isInsideVideo(shot.ativo)) return none;
  const file = path.join(dir, ...shot.ativo.split('/'));
  if (!fs.existsSync(file)) return none;
  const at = CLIP_FILE.test(shot.ativo) ? shot.segundos / 2 : 0;
  const framing = framed({ cena: shot.cena });
  const look = await lookOf(scheduler, ffmpeg, file, size, framing, at)
    ?? (at > 0 ? await lookOf(scheduler, ffmpeg, file, size, framing) : null);
  return look ? { brilho: brightnessOfLook(look, framing), ilegiveis: captionsNeedAPicture(kit) ? unreadableCaptions(kit, look, size) : [] } : none;
}

export async function claridade(folder, projetoNome, videoNome, ffmpeg) {
  const { projeto, tipo, video, dir, refusal } = findVideo(folder, projetoNome, videoNome);
  if (refusal) return { measured: false, ...refusal };
  const refuse = (reason, extra = {}) => ({ measured: false, reason, projeto, video, ...extra });
  if (tipo !== 'narrado') return refuse('not-narrado');
  const { record, refusal: unreadable } = readVideoRecord({ dir, projeto, video });
  if (unreadable) return refuse(unreadable.reason, { message: unreadable.message });
  if (!works(ffmpeg, '-version')) return refuse('no-ffmpeg');
  const kit = kitOfVideo(dir);
  const shots = pictureShots(dir);
  const context = {
    scheduler: schedulerOfThisComputer(), ffmpeg, dir, size: lookSizeOf(FRAME_SIZES[compositionOf(record)]), framed: framingOf(dir), kit,
  };
  const estimates = await Promise.all(shots.map(async (shot) => ({ ...shot, ...await estimatedShot(context, shot) })));
  const { measured, media, problems } = judged(estimates, ({ brilho }) => brilho, kit);
  const captions = captionProblem(estimates);
  if (captions) problems.push(captions);
  const unknown = shots.filter(({ tom }) => tom !== null && !isTomChosen(tom)).map(({ cena }) => cena);
  if (unknown.length > 0) problems.push(`\`tom\` must be ${NOMES_DE_TOM.map((name) => `"${name}"`).join(', ')}, false, or an object with brilho, saturacao and azul: scenes ${unknown.join(', ')}`);
  return {
    measured: true,
    passed: problems.length === 0,
    projeto,
    video,
    media: media === null ? null : round(media),
    minimo: { video: CLARIDADE_MINIMA_DO_VIDEO, cena: CLARIDADE_MINIMA_DA_CENA },
    alvo: CLARIDADE_ALVO,
    cenas: measured.map(({ cena, brilho }) => ({ cena, brilho: round(brilho) })),
    semMedida: estimates.filter(({ brilho }) => brilho === null).map(({ cena, ativo }) => ({ cena, ativo })),
    problemas: problems,
  };
}

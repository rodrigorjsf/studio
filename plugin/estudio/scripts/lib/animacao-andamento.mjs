// Where each `animacao` shot of a Vídeo stands (`andamento-das-animacoes`), and whether a clip may enter
// the Plano. The Diretor reads the next step here instead of keeping it in mind, and tells her in the end
// what stayed weak and what nobody could check.
import { sha256Of } from '../../mcp/file-hash.mjs';
import { animationShot, orderOf } from './animacao-cena.mjs';
import { spentOn } from './animacao-custo.mjs';
import { learnApproved } from './animacao-padroes.mjs';
import { isAnimation, REALISTA } from './animacao-plano.mjs';
import { measuredAgain } from './animacao-numeros.mjs';
import { isDoubted, measuredPoints } from './animacao-pontos.mjs';
import {
  ETAPA_CLIPE, GRAVE, pointsOfClip, progressOf, ETAPA_RASCUNHO, readRegistro, reportOf, standingPointsOf,
} from './animacao-rodadas.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { readPlano } from './plano.mjs';
import { isFile } from './valores.mjs';
import { findVideo, isShort, readVideoRecord } from './video.mjs';

// Steps that rest on a file already drawn, which answers another order once the Plano changed the shot.
const STEPS_ON_A_FILE = ['criticar-rascunho', 'desenhar-clipe', 'criticar-clipe', 'receber'];

export function standingOfShot({ dir, document }, registro, cena) {
  const shot = animationShot({ dir, document }, cena);
  const progress = progressOf(registro, shot);
  const { passo, rascunhos, clips } = progress;
  // The clip of a realista shot is its last draft drawn again, so the draft tells which order both answer.
  const drawn = shot.nivel === REALISTA ? rascunhos.at(-1) : clips.at(-1) ?? rascunhos.at(-1);
  const isOutdated = STEPS_ON_A_FILE.includes(passo.proximoPasso) && drawn.pedido !== orderOf(shot);
  return {
    ...progress,
    shot,
    passo: isOutdated ? { proximoPasso: 'nova-execucao', desenhar: shot.nivel === REALISTA || clips.length === 0 ? ETAPA_RASCUNHO : ETAPA_CLIPE, planoMudou: true } : passo,
  };
}

function shownStanding(context, registro, cena) {
  const standing = standingOfShot(context, registro, cena);
  const {
    shot, passo, rodadas, rascunhos, clips,
  } = standing;
  const { ativo } = context.document.cenas[cena - 1];
  // A Short shows again the clip its long Vídeo had judged: nothing of it is drawn here.
  const isReused = context.curto && rascunhos.length === 0 && ativo !== undefined && isFile(videoPath(context.dir, ativo));
  const clip = passo.proximoPasso === 'receber' ? clips.findLast(({ arquivo }) => arquivo === passo.arquivo) : null;
  const isReady = isReused || (clip !== null && ativo === clip.arquivo);
  const judged = passo.olhares && [...rascunhos, ...clips].findLast(({ arquivo }) => arquivo === passo.arquivo);
  const graves = judged ? standingPointsOf(standing, judged).filter(({ peso }) => peso === GRAVE) : [];
  const abertos = measuredPoints(graves, judged?.medidas).filter(({ fechado }) => !fechado);
  return {
    cena,
    nivel: shot.nivel,
    modelo: shot.modelo,
    segundos: shot.segundos,
    ...passo,
    ...(isReady && { proximoPasso: 'pronta', arquivo: ativo }),
    ...(isReused && { reaproveitada: true }),
    ...(abertos.length > 0 && { pontosAbertos: abertos }),
    rodadas,
    ...(clip && { relato: reportOf(standing, clip) }),
  };
}

export function andamentoDasAnimacoes(folder, projetoNome, videoNome) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { checked: false, ...found.refusal };
  const { projeto, video, dir } = found;
  const { data: document, reason } = readPlano(dir);
  if (reason) return { checked: false, reason, projeto, video };
  const { record, refusal = readRegistro(dir).refusal } = readVideoRecord(found);
  if (refusal) return { checked: false, projeto, video, ...refusal };
  const context = { dir, document, curto: isShort(record) };
  const registro = readRegistro(dir);
  const cenas = (Array.isArray(document.cenas) ? document.cenas : []).flatMap((cena, index) => (isAnimation(cena) ? [shownStanding(context, registro, index + 1)] : []));
  return {
    checked: true, projeto, video, prontas: cenas.every(({ proximoPasso }) => proximoPasso === 'pronta'), cenas, gasto: spentOn(registro),
  };
}

const NOT_YET = {
  'unknown-clip': 'this file is not a clip that animar drew for this shot, or it changed since: record only what animar answered',
  'clip-not-approved': 'the Crítico de 3D has not approved this clip yet: do what proximoPasso says first',
};

// Why a clip may not enter the Plano, or null: it is the one animar drew for this shot, for the words
// said over it now, and the Crítico de 3D let it through.
export function clipReceiptRefusal({ dir, document }, cena, file) {
  const registro = readRegistro(dir);
  if (registro.refusal) return { ...registro.refusal, cena };
  const { passo, clips } = standingOfShot({ dir, document }, registro, cena);
  const clip = clips.findLast(({ arquivo }) => arquivo === file);
  if (!clip || sha256Of(videoPath(dir, file)) !== clip.sha256) return { reason: 'unknown-clip', cena, message: NOT_YET['unknown-clip'] };
  return passo.proximoPasso === 'receber' && passo.arquivo === file ? null : {
    reason: 'clip-not-approved', cena, passo, message: NOT_YET['clip-not-approved'],
  };
}

// Gives the numbers of a clip that entered the Plano to the standards of the Projeto. One that went on with
// a grave point after the last round was let through, not approved, and teaches nothing: what the clip it
// takes the place of had taught goes away all the same.
export function learnFromClip({ dir, document, video }, cena, file) {
  const registro = readRegistro(dir);
  const shot = animationShot({ dir, document }, cena);
  const progress = progressOf(registro, shot);
  const clip = progress.clips.findLast(({ arquivo }) => arquivo === file);
  if (!clip) return null;
  const { contexto, medidas } = measuredAgain(dir, shot, clip);
  const points = pointsOfClip(progress, clip);
  const isApproved = clip.medidas !== undefined && !points.some(({ peso }) => peso === GRAVE);
  return learnApproved(dir, { contexto, medidas: isApproved ? medidas.filter((medida) => !isDoubted(medida, points)) : [] }, { video, cena });
}

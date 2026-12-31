// When each kind of file of a published Vídeo may leave the disk. Three stages: the drafts once the
// Vídeo is published, the images and the narration once no Short can still need them, the published
// file itself once its 28-day numbers are in.
import path from 'node:path';
import { nfc } from './estado.mjs';
import {
  ETAPAS, FINAL, GRUPOS, MIDIAS, RASCUNHOS, hasFinalVideo, videosOf,
} from './limpeza-arquivos.mjs';
import { cleanedGroupsOf } from './limpeza-registro.mjs';
import { VIDEOS } from './layout.mjs';
import { LIMPEZA_DIAS_DO_VIDEO_FINAL, SHORTS_PER_TOPIC } from './limites.mjs';
import { tem } from './perspectiva.mjs';
import { dismissedMarksOf } from './registro.mjs';
import {
  DAY_MS, isHttpUrl, isIsoDate, isObject,
} from './valores.mjs';
import { isShort, readVideoRecord, statusOf } from './video.mjs';

const PUBLISHED_STATUSES = new Set(['Publicado', 'Arquivado']);
const LAST_MARK = '28dias';
const LAST_VIEWS = 'visualizacoes28dias';

const released = (etapa) => ({ etapa, liberada: true });
const waits = (etapa, motivo, extra = {}) => ({
  etapa, liberada: false, motivo, ...extra,
});

export const isPublished = (record, now) => PUBLISHED_STATUSES.has(statusOf(record))
  && isHttpUrl(record.url) && isIsoDate(record.publicadoEm) && Date.parse(record.publicadoEm) <= now.getTime();

// A Short she archived without ever delivering it: a version she discarded, not one she forgot to
// record. A delivered Short with no link may be on air, so it is never taken for a discarded one.
export const isDiscarded = ({ record, dir }) => isShort(record) && statusOf(record) === 'Arquivado'
  && record.url == null && record.entregueEm == null && !hasFinalVideo(dir);

export const longVideoOf = (video, record) => (isShort(record) ? nfc(record.videoLongo) : video);

// Every Vídeo of the Projeto. One whose document cannot be read is `ilegivel`: it counts as in
// production, so what it uses stays, and it may be a Short of any family.
export const recordedVideosOf = (projetoDir) => videosOf(path.join(projetoDir, VIDEOS))
  .map(({ video, dir }) => {
    const { record } = readVideoRecord({ dir, video });
    return isObject(record) ? { video, dir, record } : { video, dir, record: {}, ilegivel: true };
  });

export const inProductionOf = (videos, now) => videos.filter((other) => !isPublished(other.record, now) && !isDiscarded(other));

const daysAfter = (publicadoEm, days) => new Date(Date.parse(publicadoEm) + days * DAY_MS);

// A Vídeo that may be a Short of any family: its document cannot be read, or it is still being made
// and names a long Vídeo the Projeto does not have. An archived one needs nothing more.
const isOfUnknownFamily = ({ record, ilegivel }, videos, now) => ilegivel === true
  || (isShort(record) && !isPublished(record, now) && statusOf(record) !== 'Arquivado' && !videos.some((other) => other.video === nfc(record.videoLongo)));

// The images of a Vídeo that has no Shorts serve another Formato or an overlay she may still ask for, so they
// wait too, though it has no Shorts to wait for.
function mediaStage({ video, record, tipo }, videos, now) {
  if (tipo !== null && !tem(tipo, 'curtos')) {
    const until = daysAfter(record.publicadoEm, LIMPEZA_DIAS_DO_VIDEO_FINAL);
    return now < until ? waits(MIDIAS, 'other-formats-may-come', { aPartirDe: until.toISOString() }) : released(MIDIAS);
  }
  const ilegiveis = videos.filter((other) => isOfUnknownFamily(other, videos, now)).map((other) => other.video);
  if (ilegiveis.length > 0) return waits(MIDIAS, 'unreadable-video', { ilegiveis });
  const longName = longVideoOf(video, record);
  const long = videos.find((other) => other.video === longName);
  if (!long) return waits(MIDIAS, 'long-video-missing', { videoLongo: longName });
  const shorts = videos.filter((other) => isShort(other.record) && nfc(other.record.videoLongo) === longName && !isDiscarded(other));
  if (!isPublished(long.record, now)) return waits(MIDIAS, 'family-not-published', { faltam: [longName] });
  const from = daysAfter(long.record.publicadoEm, LIMPEZA_DIAS_DO_VIDEO_FINAL);
  // A Short she archived and never published stops holding the family once the same 28 days pass.
  const isClosed = ({ record: short }) => isPublished(short, now) || (statusOf(short) === 'Arquivado' && now >= from);
  const faltam = shorts.filter((short) => !isClosed(short)).map((short) => short.video);
  if (faltam.length > 0) return waits(MIDIAS, 'family-not-published', { faltam });
  if (shorts.length < SHORTS_PER_TOPIC && now < from) return waits(MIDIAS, 'shorts-may-still-come', { curtos: shorts.length, aPartirDe: from.toISOString() });
  return released(MIDIAS);
}

// The published Vídeos whose own images wait: the Short or the Formato they wait for is made from what
// they use, another family's file included. With no `tipo` (a damaged briefing) nobody can tell what
// waits, so all of them count.
export const waitingForMoreOf = (videos, tipo, now) => videos.filter((other) => isPublished(other.record, now)
  && (tipo === null || !mediaStage({ ...other, tipo }, videos, now).liberada));

function finalStage(record, now) {
  const from = daysAfter(record.publicadoEm, LIMPEZA_DIAS_DO_VIDEO_FINAL);
  if (now < from) return waits(FINAL, 'before-28-days', { aPartirDe: from.toISOString() });
  if (record[LAST_VIEWS] == null && !dismissedMarksOf(record).includes(LAST_MARK)) return waits(FINAL, 'no-28-day-numbers');
  return released(FINAL);
}

// {stages, descartado} for a Vídeo that may be cleaned, or {reason} when none of it may leave.
export function stagesOf(found, videos, now) {
  const { video, record } = found;
  if (isDiscarded(found)) {
    const longName = longVideoOf(video, record);
    const long = videos.find((other) => other.video === longName);
    if (!long || !isPublished(long.record, now)) return { reason: 'long-video-not-published', extra: { videoLongo: longName } };
    return { descartado: true, link: long.record.url, stages: [released(RASCUNHOS), released(MIDIAS)] };
  }
  if (!isPublished(record, now)) {
    const scheduled = isHttpUrl(record.url) && isIsoDate(record.publicadoEm) && Date.parse(record.publicadoEm) > now.getTime();
    return scheduled ? { reason: 'not-on-air-yet', extra: { publicadoEm: record.publicadoEm } } : { reason: 'not-published' };
  }
  return {
    descartado: false,
    link: record.url,
    stages: [released(RASCUNHOS), mediaStage(found, videos, now), finalStage(record, now)],
  };
}

export const releasedOf = (stages) => stages.filter(({ liberada }) => liberada).map(({ etapa }) => etapa);

// The stages whose files left, read from the files themselves: one that was asked for and stayed,
// because another Vídeo uses it or a program had it open, is still on disk. `final` says that the
// published file left, so another Formato alone counts only when no full Vídeo is left in `entrega/`.
export function cleanedStagesOf(dir) {
  const groups = cleanedGroupsOf(dir);
  if (!groups.has('final') && hasFinalVideo(dir)) groups.delete('formatos');
  return ETAPAS.filter((etapa) => [...groups].some((grupo) => GRUPOS[grupo]?.etapa === etapa));
}

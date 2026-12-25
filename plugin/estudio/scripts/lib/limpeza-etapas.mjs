// When each kind of file of a published Vídeo may leave the disk. Three stages: the drafts once the
// Vídeo is published, the images and the narration once no Short can still need them, the published
// file itself once its 28-day numbers are in.
import path from 'node:path';
import { nfc } from './estado.mjs';
import {
  FINAL, MIDIAS, RASCUNHOS, hasFinalVideo, videosOf,
} from './limpeza-arquivos.mjs';
import { VIDEOS } from './layout.mjs';
import { LIMPEZA_DIAS_DO_VIDEO_FINAL, SHORTS_PER_TOPIC } from './limites.mjs';
import { dismissedMarksOf } from './registro.mjs';
import {
  DAY_MS, isHttpUrl, isIsoDate,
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

const longVideoOf = (video, record) => (isShort(record) ? nfc(record.videoLongo) : video);

// Every Vídeo of the Projeto. One whose document cannot be read has an empty record, so it counts as
// in production and what it uses stays.
export const recordedVideosOf = (projetoDir) => videosOf(path.join(projetoDir, VIDEOS))
  .map(({ video, dir }) => ({ video, dir, record: readVideoRecord({ dir, video }).record ?? {} }));

export const inProductionOf = (videos, now) => videos.filter((other) => !isPublished(other.record, now) && !isDiscarded(other));

const daysAfter = (publicadoEm, days) => new Date(Date.parse(publicadoEm) + days * DAY_MS);

function mediaStage({ video, record, tipo }, videos, now) {
  if (tipo === 'gravado') return released(MIDIAS);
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

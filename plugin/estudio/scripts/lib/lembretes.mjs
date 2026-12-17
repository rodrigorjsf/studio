import { MARKS } from './registro.mjs';
import { isIsoDate } from './valores.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;
const PUBLISHED_STATUSES = new Set(['Publicado', 'Arquivado']);
const byName = (a, b) => a.localeCompare(b, 'pt-BR');

export function dueMarkOf(status, data, now) {
  if (!PUBLISHED_STATUSES.has(status) || !isIsoDate(data.publicadoEm)) return null;
  const days = Math.floor((now.getTime() - Date.parse(data.publicadoEm)) / DAY_MS);
  const mark = MARKS.findLast((candidate) => days >= candidate.days);
  if (!mark || data[mark.views] != null) return null;
  const dismissed = Array.isArray(data.lembretesDispensados) ? data.lembretesDispensados : [];
  return dismissed.includes(mark.name) ? null : mark.name;
}

export function remindersOf(projeto, due) {
  const entries = new Map();
  for (const { video, videoLongo, marco } of due) {
    const longVideo = videoLongo ?? video;
    if (!entries.has(longVideo)) entries.set(longVideo, { projeto, video: longVideo, vencidos: [] });
    entries.get(longVideo).vencidos.push({ video, marco });
  }
  const longFirst = (longVideo) => (a, b) => (b.video === longVideo) - (a.video === longVideo) || byName(a.video, b.video);
  return [...entries.values()]
    .map((entry) => ({ ...entry, vencidos: entry.vencidos.sort(longFirst(entry.video)) }))
    .sort((a, b) => byName(a.video, b.video));
}

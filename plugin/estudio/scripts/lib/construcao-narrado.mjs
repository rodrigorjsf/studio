import { BUILDING, nfc } from './estado.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import { findVideo, readVideoRecord } from './video.mjs';

export function narradoBuildStage(folder, projetoNome, videoNome) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { refusal: found.refusal };
  const { projeto, video, dir, tipo } = found;
  const refuse = (reason, extra = {}) => ({ refusal: { reason, projeto, video, ...extra } });
  if (!tem(tipo, 'narracao')) return refuse(semRecurso(tipo, 'narracao'));
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { refusal };
  if (!BUILDING.has(nfc(record.status ?? ''))) return refuse('not-building', { status: record.status ?? null });
  return { projeto, video, dir, record };
}

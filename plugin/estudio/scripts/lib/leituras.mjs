import fs from 'node:fs';
import path from 'node:path';
import { forgetReach, reachDue } from './alcance-por-dia.mjs';
import { forgetRetention, retentionDue } from './curva-de-retencao.mjs';
import { forgetReadNumbers, performanceOriginsOf, readNumberKeysOf } from './desempenho-origem.mjs';
import { estado } from './estado.mjs';
import { MARKER } from './layout.mjs';
import { LEITURA_CONFERIR_APOS_DIAS } from './limites.mjs';
import { tem } from './perspectiva.mjs';
import { DAY_MS, isIsoDate, isObject, nowOf, parseJson } from './valores.mjs';
import { findVideo, findVideoOfAnyKind, readVideoRecord, updateVideoRecord } from './video.mjs';

const OFFERED_FIELD = 'conexaoYoutubeOferecidaEm';
const SCOPE_FIELDS = ['projeto', 'video'];
const NOT_ESTUDIO = { reason: 'not-estudio' };

const videosOf = (folder) => estado(folder).projetos.flatMap((projeto) => projeto.videos.map((video) => ({ projeto: projeto.id, video: video.id })));

function scopeOf(inputText) {
  if (inputText === undefined) return { scope: null };
  const { value, problem } = parseJson(inputText);
  const shape = `a JSON object with ${SCOPE_FIELDS.join(' and ')}, both or neither`;
  if (problem) return { problem: `${problem}; it must be ${shape}` };
  const given = isObject(value) ? Object.keys(value) : null;
  if (!given || given.some((key) => !SCOPE_FIELDS.includes(key)) || (given.length > 0 && given.length !== SCOPE_FIELDS.length)) return { problem: `must be ${shape}` };
  return { scope: given.length === 0 ? null : value };
}

export function esquecerLeituras(folder, inputText) {
  if (!estado(folder).isEstudio) return { forgotten: false, ...NOT_ESTUDIO };
  const { scope, problem } = scopeOf(inputText);
  if (problem) return { forgotten: false, reason: 'invalid-input', message: problem };
  const targets = scope ? [findVideo(folder, scope.projeto, scope.video)] : videosOf(folder).map(({ projeto, video }) => findVideoOfAnyKind(folder, projeto, video));
  const refused = targets.find((target) => target.refusal)?.refusal;
  if (refused) return { forgotten: false, ...refused };
  const videos = [];
  const unreadable = [];
  for (const target of targets) {
    const { record, refusal } = readVideoRecord(target);
    if (refusal) {
      unreadable.push({ projeto: target.projeto, video: target.video });
      continue;
    }
    let campos = [];
    if (readNumberKeysOf(record).length > 0) updateVideoRecord(target.dir, (data) => { campos = forgetReadNumbers(data); });
    const curva = forgetRetention(target.dir);
    const alcance = forgetReach(target.dir);
    if (campos.length > 0 || curva || alcance) videos.push({ projeto: target.projeto, video: target.video, campos, ...(curva && { curva }), ...(alcance && { alcance }) });
  }
  const curvas = videos.filter((entry) => entry.curva).length;
  const alcances = videos.filter((entry) => entry.alcance).length;
  return {
    forgotten: true,
    total: videos.reduce((sum, entry) => sum + entry.campos.length, 0),
    ...(curvas > 0 && { curvas }),
    ...(alcances > 0 && { alcances }),
    videos,
    ...(unreadable.length > 0 && { naoLidos: unreadable }),
    message: 'Every number, every retention curve and every day of impressions read from YouTube was deleted here and the numbers she pasted stay. Deleting them here deletes nothing on YouTube.',
  };
}

export function conferirLeituras(folder) {
  if (!estado(folder).isEstudio) return { read: false, ...NOT_ESTUDIO };
  const limit = nowOf().getTime() - LEITURA_CONFERIR_APOS_DIAS * DAY_MS;
  const due = [];
  const curvas = [];
  const alcances = [];
  for (const { projeto, video } of videosOf(folder)) {
    const found = findVideoOfAnyKind(folder, projeto, video);
    const { record, refusal } = readVideoRecord(found);
    if (refusal) continue;
    const origins = performanceOriginsOf(record);
    const read = readNumberKeysOf(record);
    const curveDue = tem(found.tipo, 'canal') && record.url != null ? retentionDue(found.dir, nowOf(), { numbersRead: read.length > 0 }) : null;
    if (curveDue) curvas.push({ projeto, video, ...curveDue });
    const reachToCollect = tem(found.tipo, 'canal') && record.url != null ? reachDue(found.dir, nowOf()) : null;
    if (reachToCollect) alcances.push({ projeto, video, ...reachToCollect });
    if (read.length === 0) continue;
    const dates = read.map((key) => origins[key].em).filter((date) => isIsoDate(date)).map((date) => Date.parse(date));
    const oldest = dates.length < read.length ? null : Math.min(...dates);
    if (oldest !== null && oldest > limit) continue;
    due.push({
      projeto, video, maisAntigaEm: oldest === null ? null : new Date(oldest).toISOString(), campos: read,
    });
  }
  const byDateThenVideo = (key) => (a, b) => (a[key] ?? '').localeCompare(b[key] ?? '') || a.video.localeCompare(b.video, 'pt-BR');
  return {
    read: true, dias: LEITURA_CONFERIR_APOS_DIAS, aConferir: due.sort(byDateThenVideo('maisAntigaEm')), curvas: curvas.sort(byDateThenVideo('desde')),
    alcances: alcances.sort(byDateThenVideo('lidaEm')),
  };
}

export function oferecerConexaoYoutube(folder) {
  const markerFile = path.join(folder, MARKER);
  if (!fs.existsSync(markerFile)) return { offer: false, ...NOT_ESTUDIO };
  const marker = JSON.parse(fs.readFileSync(markerFile, 'utf8'));
  if (isIsoDate(marker[OFFERED_FIELD])) return { offer: false, ofertadaEm: marker[OFFERED_FIELD] };
  const ofertadaEm = nowOf().toISOString();
  fs.writeFileSync(markerFile, `${JSON.stringify({ ...marker, [OFFERED_FIELD]: ofertadaEm }, null, 2)}\n`);
  return { offer: true, ofertadaEm };
}

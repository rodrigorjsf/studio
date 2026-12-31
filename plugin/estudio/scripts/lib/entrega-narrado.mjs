import path from 'node:path';
import {
  DELIVERED_STATUSES, filesWithExtension, nfc, subfolders,
} from './estado.mjs';
import { ENTREGA, FOLHA_DE_PUBLICACAO } from './layout.mjs';
import { folhaProblem } from './folha-de-publicacao.mjs';
import { deliversLongVideo, kitOfVideo } from './kit.mjs';
import { thumbnailLayoutProblem } from './miniaturas-do-video.mjs';
import { tem } from './perspectiva.mjs';
import { textoDoPost } from './texto-do-post.mjs';
import { findProjetoVideos, isShort, readVideoRecord } from './video.mjs';

const MP4 = new Set(['.mp4']);
const ARCHIVED = 'Arquivado';

export function shortsOf(folder, projetoNome, longVideo) {
  const { videosDir, refusal } = findProjetoVideos(folder, projetoNome);
  if (refusal) return [];
  return subfolders(videosDir)
    .map((name) => ({ name: nfc(name), dir: path.join(videosDir, name) }))
    .map(({ name, dir }) => ({ name, dir, ...readVideoRecord({ dir, projeto: projetoNome, video: name }) }))
    .filter(({ record }) => record && isShort(record) && nfc(record.videoLongo) === nfc(longVideo))
    .map(({ name, dir, record }) => ({ video: name, dir, status: typeof record.status === 'string' ? nfc(record.status) : null }))
    .filter(({ status }) => status !== ARCHIVED)
    .sort((a, b) => a.video.localeCompare(b.video));
}

const postTextStatus = (folder, projetoNome, video) => {
  const checked = textoDoPost(folder, projetoNome, video);
  if (!checked.checked) return checked.reason;
  return checked.pronto ? 'pronto' : 'com-problemas';
};

function deliveryOf(folder, projetoNome, { video, dir, status }) {
  const arquivos = filesWithExtension(path.join(dir, ENTREGA), MP4);
  return { video, status, arquivos, textoDoPost: postTextStatus(folder, projetoNome, video) };
}

export function narradoPackaging({ folder, projetoNome, video, dir, tipo, record }) {
  if (!tem(tipo, 'canal') || isShort(record) || !deliversLongVideo(kitOfVideo(dir))) return { report: {} };
  const layouts = thumbnailLayoutProblem(dir);
  if (layouts) return { refusal: layouts };
  const sheet = folhaProblem(folder, projetoNome, video, dir);
  if (sheet.reason) return { refusal: { reason: sheet.reason, ...(sheet.motivo && { motivo: sheet.motivo }) } };
  const shorts = shortsOf(folder, projetoNome, video);
  const pending = shorts.filter(({ status }) => !DELIVERED_STATUSES.has(status));
  if (pending.length > 0) return { refusal: { reason: 'shorts-not-ready', pendentes: pending.map(({ video: name, status }) => ({ video: name, status })) } };
  return {
    report: {
      folha: `${ENTREGA}/${FOLHA_DE_PUBLICACAO}`,
      ...(sheet.report.fontesSemEndereco && { fontesSemEndereco: sheet.report.fontesSemEndereco }),
      miniaturas: sheet.report.miniaturas,
      ...(sheet.report.layouts && { layouts: sheet.report.layouts }),
      ...(sheet.report.layoutsFaltando && { layoutsFaltando: sheet.report.layoutsFaltando }),
      curtos: shorts.map((short) => deliveryOf(folder, projetoNome, short)),
    },
  };
}

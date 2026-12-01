import fs from 'node:fs';
import path from 'node:path';
import { DELIVERED_STATUSES, nfc, subfolders } from './estado.mjs';
import { ENTREGA, FOLHA_DE_PUBLICACAO } from './layout.mjs';
import { folhaProblem } from './folha-de-publicacao.mjs';
import { textoDoPost } from './texto-do-post.mjs';
import { isLine } from './valores.mjs';
import { findProjetoVideos, readVideoRecord } from './video.mjs';

const READY_SHORT = new Set(['Aprovado', ...DELIVERED_STATUSES]);
const ARCHIVED = 'Arquivado';

export function shortsOf(folder, projetoNome, longVideo) {
  const { videosDir, refusal } = findProjetoVideos(folder, projetoNome);
  if (refusal) return [];
  return subfolders(videosDir)
    .map((name) => ({ name: nfc(name), dir: path.join(videosDir, name) }))
    .map(({ name, dir }) => ({ name, dir, ...readVideoRecord({ dir, projeto: projetoNome, video: name }) }))
    .filter(({ record }) => record && isLine(record.videoLongo) && nfc(record.videoLongo) === nfc(longVideo))
    .map(({ name, dir, record }) => ({ video: name, dir, status: typeof record.status === 'string' ? nfc(record.status) : null }))
    .filter(({ status }) => status !== ARCHIVED)
    .sort((a, b) => a.video.localeCompare(b.video));
}

const postTextOf = (folder, projetoNome, video) => {
  const checked = textoDoPost(folder, projetoNome, video);
  if (!checked.checked) return checked.reason;
  return checked.pronto ? 'pronto' : 'com-problemas';
};

function deliveryOf(folder, projetoNome, { video, dir, status }) {
  const pasta = path.join(dir, ENTREGA);
  const arquivos = fs.existsSync(pasta) ? fs.readdirSync(pasta).filter((name) => name.toLowerCase().endsWith('.mp4')).map(nfc).sort() : [];
  return { video, status, arquivos, textoDoPost: postTextOf(folder, projetoNome, video) };
}

export function narradoPackaging({ folder, projetoNome, video, dir, tipo, record }) {
  if (tipo !== 'narrado' || isLine(record.videoLongo)) return { report: {} };
  const sheet = folhaProblem(folder, projetoNome, video, dir);
  if (sheet.reason) return { refusal: { reason: sheet.reason, ...(sheet.motivo && { motivo: sheet.motivo }) } };
  const shorts = shortsOf(folder, projetoNome, video);
  const pending = shorts.filter(({ status }) => !READY_SHORT.has(status));
  if (pending.length > 0) return { refusal: { reason: 'shorts-not-ready', pendentes: pending.map(({ video: name, status }) => ({ video: name, status })) } };
  return {
    report: {
      folha: `${ENTREGA}/${FOLHA_DE_PUBLICACAO}`,
      miniaturas: sheet.report.miniaturas,
      curtos: shorts.map((short) => deliveryOf(folder, projetoNome, short)),
    },
  };
}

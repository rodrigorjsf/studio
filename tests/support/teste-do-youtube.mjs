import fs from 'node:fs';
import path from 'node:path';
import { writeFile } from './folha.mjs';
import { ALL_LAYOUTS, giveKitStyle, recordThumbnails } from './miniatura.mjs';
import { canalAprovado, runWithEnv } from './narrado.mjs';
import { json, publishedVideo, videoDoc } from './publicado.mjs';

export const NARRADO = 'Minutos Finais';
export const NOW = '2026-12-20T10:00:00.000Z';
export const THREE_LAYOUTS = ['colagem', 'mapa', 'documento'];
export const TITLES = ['Pompeia: as últimas 24 horas', 'O dia em que Pompeia parou', 'Plínio viu tudo: a erupção de 79'];

export const videoFolder = (dir, video) => path.dirname(videoDoc(dir, video));

export const registerTest = (dir, video, input) => runWithEnv({ ESTUDIO_NOW: NOW }, 'registrar-teste', dir, NARRADO, video, typeof input === 'string' ? input : json(input)).out;

export const styledChannel = (layouts = ALL_LAYOUTS) => {
  const dir = canalAprovado(NARRADO);
  giveKitStyle(dir, layouts);
  return dir;
};

export function addThumbnails(dir, video, layouts) {
  const folder = videoFolder(dir, video);
  layouts.forEach((_, index) => writeFile(folder, `entrega/miniatura-${index + 1}.jpg`, `${video} thumbnail ${index + 1}`));
  if (layouts.every(Boolean)) recordThumbnails(folder, Object.fromEntries(layouts.map((layout, index) => [index + 1, layout])));
}

export function publishedWithThumbnails(dir, video, layouts = THREE_LAYOUTS, numbers = {}) {
  publishedVideo(dir, video, numbers);
  addThumbnails(dir, video, layouts);
}

export function addTitles(dir, video, titles = TITLES) {
  writeFile(videoFolder(dir, video), 'embalagem.json', `${JSON.stringify({ titulos: titles, miniaturas: [] })}\n`);
}

export function markAsShortOf(dir, video, longVideo) {
  const doc = videoDoc(dir, video);
  fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace(/\r?\n---\r?\n#/, `\nvideoLongo: ${longVideo}\n---\n#`));
}

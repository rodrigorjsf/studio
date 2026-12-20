import { canalAprovado } from './narrado.mjs';
import { publishedVideo } from './publicado.mjs';

export const NARRADO = 'Minutos Finais';
export const READ_AT = '2026-12-29T12:00:00.000Z';
export const NO_NUMBERS = {
  visualizacoes7dias: null, visualizacoes28dias: null, retencao: null, ctr: null,
};

export const readInput = (extra) => ({
  visualizacoes7dias: 1240, visualizacoes28dias: 5800, retencao: 41.5, fonte: 'lida', em: READ_AT, ...extra,
});

export function publishedChannel(...videos) {
  const dir = canalAprovado(NARRADO);
  for (const video of videos) publishedVideo(dir, video);
  return dir;
}

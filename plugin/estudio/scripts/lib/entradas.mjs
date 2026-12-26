// How a Narrado Vídeo's template brings each shot in, mirrored from
// template/src/_shared/movimento.tsx and narrado.tsx so the Prova knows where each change of
// picture starts. tests/entradas.test.mjs holds the two copies together.

import { followsStage } from './palco.mjs';

export const NARRADO_FPS = 30;
export const ENTRADAS = ['corte', 'fusao', 'preto', 'flash', 'desfoque', 'luz', 'deslize'];
export const ENTRADA_FRAMES = {
  preto: 12, flash: 9, desfoque: 12, luz: 18, deslize: 9,
};
export const CLIMA_ENTRADA = {
  calmo: 'fusao', tensao: 'preto', revelacao: 'luz', impacto: 'flash',
};
// The previous shot whitens in its last frames before a flash.
export const FLASH_OUT_FRAMES = 2;
// The last shot fades to black over its last frames.
export const FECHAMENTO_FRAMES = 30;

export const isFusao = (transicao) => typeof transicao === 'string'
  && /\bfus/.test(transicao.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase());

export function entradaOf(quadro, fusaoDoKit) {
  if (ENTRADAS.includes(quadro?.entrada)) return quadro.entrada;
  if (Object.hasOwn(CLIMA_ENTRADA, quadro?.clima ?? '')) return CLIMA_ENTRADA[quadro.clima];
  return fusaoDoKit ? 'fusao' : 'corte';
}

// The frames the new shot takes to arrive, from its first frame.
export function arrivalFrames(entrada, fusaoFrames) {
  if (entrada === 'corte') return 0;
  if (entrada === 'fusao') return fusaoFrames;
  return ENTRADA_FRAMES[entrada];
}

// The frames before its first frame in which the picture already changes: the previous shot
// fades to black before a shot that comes out of black, and whitens before a flash.
export function leadFrames(entrada) {
  if (entrada === 'preto') return ENTRADA_FRAMES.preto;
  if (entrada === 'flash') return FLASH_OUT_FRAMES;
  return 0;
}

// Each scene's arrival (scenes counted from 1, as the Plano and the framing file count them). A shot
// that goes on with the drawing or the maquette of the one before it arrives with no cut to see.
export function arrivalsOf(cenas, kit, framing) {
  const fusaoDoKit = isFusao(kit?.movimento?.transicao);
  const entradaMs = Number(kit?.movimento?.entradaMs);
  const fusaoFrames = Number.isFinite(entradaMs) && entradaMs > 0 ? Math.round((entradaMs / 1000) * NARRADO_FPS) : 0;
  return cenas.map((_, index) => {
    const entrada = index === 0 || followsStage(cenas, index) ? 'corte' : entradaOf(framing?.cenas?.[String(index + 1)], fusaoDoKit);
    return { entrada, quadros: arrivalFrames(entrada, fusaoFrames), antes: leadFrames(entrada) };
  });
}

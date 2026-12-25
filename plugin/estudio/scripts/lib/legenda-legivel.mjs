// Whether the burned-in captions of a Narrado Vídeo can be read over its pictures. A Kit whose
// captions have an outline (`legendas.contorno`) is safe over any picture, because its own check
// holds both colours against the outline. Without one, the colours are held here against what is
// behind them: the median of the caption band, in a finished frame or in a picture's estimated look.
import {
  TITLE_CONTRAST_MIN, captionColorsOf, contrastOfLuminances, luminanceOf,
} from './kit.mjs';

// The band `KitCaptions` writes in (template/src/_shared/marca.tsx), two lines high.
const CAPTION_EDGE = { superior: 0.14, inferior: 0.22 };
const CAPTION_LINES_HEIGHT = 1.2 * 2;
const CAPTION_SIDE = 0.08;
const KIT_SHORT_SIDE = 1080;

const bandTopOf = (posicao, height) => {
  if (posicao === 'superior') return CAPTION_EDGE.superior;
  return posicao === 'centro' ? (1 - height) / 2 : 1 - CAPTION_EDGE.inferior - height;
};

export const captionsNeedAPicture = (kit) => kit?.legendas?.ativas === true && !kit.legendas.contorno;

// Its top and bottom, as shares of the height of a frame shaped like `size`.
export function captionRowsOf({ tamanho, posicao }, { width, height }) {
  const share = (tamanho / KIT_SHORT_SIDE) * (Math.min(width, height) / height) * CAPTION_LINES_HEIGHT;
  const top = bandTopOf(posicao, share);
  return { top, bottom: top + share };
}

export function captionBandOf({ legendas }, size) {
  const { width, height } = size;
  const { top, bottom } = captionRowsOf(legendas, size);
  return {
    left: Math.floor(width * CAPTION_SIDE), right: Math.ceil(width * (1 - CAPTION_SIDE)), top: Math.floor(height * top), bottom: Math.ceil(height * bottom),
  };
}

const hexOf = (red, green, blue) => `#${[red, green, blue].map((value) => value.toString(16).padStart(2, '0')).join('')}`;

// The caption colours that cannot be read over an RGB picture of `size`, each with its contrast.
export function unreadableCaptions(kit, rgb, size) {
  const {
    left, right, top, bottom,
  } = captionBandOf(kit, size);
  const luminances = [];
  for (let row = top; row < bottom; row += 1) {
    for (let column = left; column < right; column += 1) {
      const at = (row * size.width + column) * 3;
      luminances.push(luminanceOf(hexOf(rgb[at], rgb[at + 1], rgb[at + 2])));
    }
  }
  const behind = luminances.sort((first, second) => first - second)[Math.floor(luminances.length / 2)];
  return captionColorsOf(kit.legendas)
    .map(({ campo, cor }) => ({ campo, cor, contraste: Math.round(contrastOfLuminances(luminanceOf(cor), behind) * 10) / 10 }))
    .filter(({ contraste }) => contraste < TITLE_CONTRAST_MIN);
}

// `shots`: [{cena, ilegiveis}], from unreadableCaptions. One line that says what to change, or null.
export function captionProblem(shots) {
  const unreadable = shots.filter(({ ilegiveis }) => ilegiveis?.length > 0);
  if (unreadable.length === 0) return null;
  const named = unreadable.map(({ cena, ilegiveis }) => `scene ${cena} (${ilegiveis.map(({ campo, cor, contraste }) => `${campo} ${cor} ${contraste}:1`).join(', ')})`);
  return `the captions have less than ${TITLE_CONTRAST_MIN}:1 contrast with the picture behind them, and the Kit draws no outline (legendas.contorno): ${named.join(', ')}`;
}

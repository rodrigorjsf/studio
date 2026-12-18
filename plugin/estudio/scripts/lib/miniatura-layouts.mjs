import { LAYOUT_DA_COLAGEM } from './kit.mjs';
import { isObject } from './valores.mjs';

export const DETAIL_LAYOUTS = ['documento', 'mapa'];
export const DOCUMENT_LAYOUT = 'documento';
export const MAP_LAYOUT = 'mapa';

const isFraction = (value) => typeof value === 'number' && value >= 0 && value <= 1;

export const detailOf = (detalhe) => (isObject(detalhe) && isFraction(detalhe.x) && isFraction(detalhe.y) ? { x: detalhe.x, y: detalhe.y } : null);

export function detailProblem(layout, detalhe) {
  if (!DETAIL_LAYOUTS.includes(layout)) return detalhe === undefined ? null : `detalhe is only for the layouts that circle a detail (${DETAIL_LAYOUTS.join(', ')}), and ${layout} circles none`;
  return detailOf(detalhe) ? null : `detalhe is missing or wrong: ${layout} circles a detail, so detalhe must be {x, y}, each a fraction from 0 to 1 of the picture the viewer sees circled`;
}

export const isCollage = (layout) => layout === LAYOUT_DA_COLAGEM;

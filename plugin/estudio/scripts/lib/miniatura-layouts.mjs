import { LAYOUT_DA_COLAGEM } from './kit.mjs';
import { isObject } from './valores.mjs';

export const DETAIL_LAYOUTS = ['documento', 'mapa'];
export const DOCUMENT_LAYOUT = 'documento';

const isFraction = (value) => typeof value === 'number' && value >= 0 && value <= 1;

export const detailOf = (detalhe) => (isObject(detalhe) && isFraction(detalhe.x) && isFraction(detalhe.y) ? { x: detalhe.x, y: detalhe.y } : null);

export const isCollage = (layout) => layout === LAYOUT_DA_COLAGEM;

import {
  isHttpUrl, isIsoDate, isLine, isPercentage, wholeCount,
} from './valores.mjs';

export const PUBLICATION_RECORD = [
  ['publicadoEm', isIsoDate, 'must be a date (ISO)'],
  ['url', isHttpUrl, 'must be the web address of the published Vídeo'],
];

export const PERFORMANCE_RECORD = [
  ['visualizacoes7dias', wholeCount, 'must be a whole number of views, 0 or more'],
  ['visualizacoes28dias', wholeCount, 'must be a whole number of views, 0 or more'],
  ['retencao', isPercentage, 'must be a percentage, 0 to 100'],
  ['ctr', isPercentage, 'must be a percentage, 0 to 100'],
];

const NICHO_CLASSES = ['dentro', 'borda', 'fora'];
export const isNichoClass = (v) => NICHO_CLASSES.includes(v);
export const NICHO_RULE = `must be one of ${NICHO_CLASSES.join(', ')}`;

export const HISTORY_RECORD = [
  ['tema', isLine, 'must be one line of text'],
  ['foco', isLine, 'must be one line of text'],
  ['nicho', isNichoClass, NICHO_RULE],
  ['nichoMotivo', isLine, 'must be one line of text'],
  ['titulo', isLine, 'must be one line of text'],
  ['miniatura', isLine, 'must be one line, a path inside the Vídeo folder'],
  ['fontes', (v) => Array.isArray(v) && v.every(isLine), 'must be a list of one-line sources'],
];

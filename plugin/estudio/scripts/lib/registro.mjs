import {
  isHttpUrl, isIsoDate, isLine, isPercentage, isPositiveCount, isPositiveNumber, wholeCount,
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

export const PASTED_SOURCE = 'colada';
export const READ_SOURCE = 'lida';
const PERFORMANCE_SOURCES = [PASTED_SOURCE, READ_SOURCE];
export const isPerformanceSource = (v) => PERFORMANCE_SOURCES.includes(v);
export const PERFORMANCE_SOURCE_RULE = `must be one of ${PERFORMANCE_SOURCES.join(', ')}`;
export const originKeyOf = (key) => `${key}Origem`;
export const dateKeyOf = (key) => `${key}Em`;

export const PERFORMANCE_ORIGIN_RECORD = PERFORMANCE_RECORD.flatMap(([key]) => [
  [originKeyOf(key), isPerformanceSource, `${PERFORMANCE_SOURCE_RULE}, where ${key} came from`],
  [dateKeyOf(key), isIsoDate, `must be a date (ISO), when ${key} was read or pasted`],
]);

export const CORRECTED_ANSWER = 'corrigida';
export const REJECTED_ANSWER = 'rejeitada';
export const HYPOTHESIS_ANSWERS = ['confirmada', CORRECTED_ANSWER, REJECTED_ANSWER];
export const isHypothesisAnswer = (v) => HYPOTHESIS_ANSWERS.includes(v);
export const HYPOTHESIS_ANSWER_RULE = `must be one of ${HYPOTHESIS_ANSWERS.join(', ')}`;

export const PROPOSED_TEST_RULE = 'must be one line of text, the one thing to test in the next Vídeo';
export const TEST_SOURCE_RULE = 'must be the name of the Vídeo whose test this Vídeo tries, in one line';

export const HYPOTHESIS_RECORD = [
  ['hipotese', isLine, 'must be one line of text, the hypothesis proposed to her'],
  ['hipoteseResposta', isHypothesisAnswer, HYPOTHESIS_ANSWER_RULE],
  ['hipoteseCorrecao', isLine, 'must be one line of text, her words when she corrected the hypothesis'],
  ['hipoteseTeste', isLine, PROPOSED_TEST_RULE],
  ['testaTesteTexto', isLine, 'must be one line of text, the test of an earlier Vídeo that this Vídeo tries'],
  ['testaTesteDe', isLine, TEST_SOURCE_RULE],
];

export const MARKS = [
  { name: '7dias', days: 7, views: 'visualizacoes7dias' },
  { name: '28dias', days: 28, views: 'visualizacoes28dias' },
];
export const CURVE_PARTS = 100;
export const REACH_REPORT_TYPE = 'channel_reach_basic_a1';
export const isMarkName = (v) => MARKS.some(({ name }) => name === v);
export const marksIn = (list) => MARKS.map(({ name }) => name).filter((name) => list.includes(name));
export const dismissedMarksOf = (data) => marksIn(Array.isArray(data.lembretesDispensados) ? data.lembretesDispensados : []);
export const MARK_RULE = `must be one of ${MARKS.map(({ name }) => name).join(', ')}`;

export const DISMISSAL_RECORD = [
  ['lembretesDispensados', (v) => Array.isArray(v) && v.every(isMarkName), `must be a list of marks, each ${MARK_RULE}`],
];

const NICHO_CLASSES = ['dentro', 'borda', 'fora'];
export const isNichoClass = (v) => NICHO_CLASSES.includes(v);
export const NICHO_RULE = `must be one of ${NICHO_CLASSES.join(', ')}`;

export const EVIDENCE_PIECES = ['outlier', 'volume', 'concorrencia'];
export const EVIDENCE_SOURCES = ['vidiq', 'colada'];
export const isEvidenceSource = (v) => EVIDENCE_SOURCES.includes(v);
export const EVIDENCE_SOURCE_RULE = `must be one of ${EVIDENCE_SOURCES.join(', ')}`;

export const EVIDENCE_ORIGIN_RECORD = EVIDENCE_PIECES.flatMap((piece) => [
  [`${piece}Origem`, isEvidenceSource, `${EVIDENCE_SOURCE_RULE}, where the ${piece} came from`],
  [`${piece}Em`, isIsoDate, `must be a date (ISO), when the ${piece} was read or pasted`],
]);

export const VIDIQ_QUERIES_RECORD = [
  ['consultasVidiq', wholeCount, 'must be a whole number, 0 or more: the vidIQ queries cleared for the Vídeo'],
];

export const EVIDENCE_RECORD = [
  ['outlierTitulo', isLine, 'must be one line of text, the title of the outlier that inspired the topic'],
  ['outlierCanal', isLine, 'must be one line of text, the channel of the outlier that inspired the topic'],
  ['outlierMultiplicador', isPositiveNumber, 'must be a number above 0, the multiplier of the outlier, such as 16.5'],
  ['outlierInscritos', isPositiveCount, 'must be a whole number of subscribers above 0, the size of the channel of the outlier'],
  ['volume', wholeCount, 'must be a whole number of monthly searches, 0 or more'],
  ['concorrencia', isPercentage, 'must be a competition score from 0 to 100'],
];

export const HISTORY_RECORD = [
  ['tema', isLine, 'must be one line of text'],
  ['foco', isLine, 'must be one line of text'],
  ['nicho', isNichoClass, NICHO_RULE],
  ['nichoMotivo', isLine, 'must be one line of text'],
  ['titulo', isLine, 'must be one line of text'],
  ['miniatura', isLine, 'must be one line, a path inside the Vídeo folder'],
  ['fontes', (v) => Array.isArray(v) && v.every(isLine), 'must be a list of one-line sources'],
  ...EVIDENCE_RECORD,
];

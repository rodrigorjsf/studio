import { VIDIQ_CONSULTAS_POR_VIDEO_MAX } from './limites.mjs';
import { VIDIQ_QUERIES_RECORD } from './registro.mjs';
import { parseJsonObject, wholeCount } from './valores.mjs';
import {
  findVideo, readVideoRecord, statusOf, updateVideoRecord,
} from './video.mjs';

export const PERGUNTAS_VIDIQ = ['volume-e-concorrencia', 'outliers'];

const [QUERIES_KEY, , QUERIES_RULE] = VIDIQ_QUERIES_RECORD[0];

export function clearedQueries(record) {
  const count = record[QUERIES_KEY] ?? 0;
  return wholeCount(count) ? count : null;
}

function locate(folder, projetoNome, videoNome) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { refusal: found.refusal };
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { refusal };
  const count = clearedQueries(record);
  if (count === null) {
    return { refusal: { reason: 'invalid-document', projeto: found.projeto, video: found.video, message: `${QUERIES_KEY} ${QUERIES_RULE}` } };
  }
  return { found, record, count };
}

function storeCount(found, count) {
  const { message } = updateVideoRecord(found.dir, (current) => {
    current[QUERIES_KEY] = count;
  });
  return message ? { reason: 'invalid-document', projeto: found.projeto, video: found.video, message } : null;
}

function questionRefusal(inputText) {
  const { value: input, problem } = parseJsonObject(inputText, 'pergunta');
  if (problem) return { reason: 'invalid-input', message: problem };
  const other = Object.keys(input).find((key) => key !== 'pergunta');
  if (other) return { reason: 'invalid-input', message: `${other} cannot be given here (pergunta)` };
  if (!('pergunta' in input)) return { reason: 'invalid-input', message: `pergunta is missing: one of ${PERGUNTAS_VIDIQ.join(', ')}` };
  if (!PERGUNTAS_VIDIQ.includes(input.pergunta)) {
    return {
      reason: 'question-not-allowed',
      permitidas: PERGUNTAS_VIDIQ,
      message: `only ${PERGUNTAS_VIDIQ.join(' and ')} may be asked of vidIQ: a score of a title or of a thumbnail is never asked for`,
    };
  }
  return { pergunta: input.pergunta };
}

export function liberarConsultaVidiq(folder, projetoNome, videoNome, inputText) {
  const { pergunta, ...refused } = questionRefusal(inputText);
  if (!pergunta) return { cleared: false, ...refused };
  const { found, record, count, refusal } = locate(folder, projetoNome, videoNome);
  if (refusal) return { cleared: false, ...refusal };
  const { projeto, video } = found;
  const status = statusOf(record);
  if (status !== 'Ideia') return { cleared: false, reason: 'not-ideia', projeto, video, status };
  if (count >= VIDIQ_CONSULTAS_POR_VIDEO_MAX) {
    return {
      cleared: false, reason: 'limit-reached', projeto, video, consultas: count, maximo: VIDIQ_CONSULTAS_POR_VIDEO_MAX,
    };
  }
  const failure = storeCount(found, count + 1);
  if (failure) return { cleared: false, ...failure };
  return {
    cleared: true,
    projeto,
    video,
    pergunta,
    consultas: count + 1,
    maximo: VIDIQ_CONSULTAS_POR_VIDEO_MAX,
    restantes: VIDIQ_CONSULTAS_POR_VIDEO_MAX - count - 1,
  };
}

export function devolverConsultaVidiq(folder, projetoNome, videoNome) {
  const { found, count, refusal } = locate(folder, projetoNome, videoNome);
  if (refusal) return { returned: false, ...refusal };
  const { projeto, video } = found;
  if (count === 0) {
    return {
      returned: false, reason: 'nothing-to-give-back', projeto, video, consultas: 0, maximo: VIDIQ_CONSULTAS_POR_VIDEO_MAX,
    };
  }
  const failure = storeCount(found, count - 1);
  if (failure) return { returned: false, ...failure };
  return {
    returned: true,
    projeto,
    video,
    consultas: count - 1,
    maximo: VIDIQ_CONSULTAS_POR_VIDEO_MAX,
    restantes: VIDIQ_CONSULTAS_POR_VIDEO_MAX - count + 1,
  };
}

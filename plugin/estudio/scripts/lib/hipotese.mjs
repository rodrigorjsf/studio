import { latestMeasuredMarkOf } from './comparacao.mjs';
import {
  CORRECTED_ANSWER, HYPOTHESIS_ANSWER_RULE, REJECTED_ANSWER, isHypothesisAnswer,
} from './registro.mjs';
import {
  isLine, isObject, parseJson,
} from './valores.mjs';
import { findVideo, readVideoRecord, updateVideoRecord } from './video.mjs';

const INPUTS = ['hipotese', 'resposta', 'correcao', 'teste'];

const isBlank = (value) => value == null || (typeof value === 'string' && value.trim() === '');

export function hypothesisOf(record) {
  if (!latestMeasuredMarkOf(record) || !isLine(record.hipotese) || !isHypothesisAnswer(record.hipoteseResposta)) return null;
  const corrected = record.hipoteseResposta === CORRECTED_ANSWER;
  if (corrected && !isLine(record.hipoteseCorrecao)) return null;
  const kept = record.hipoteseResposta !== REJECTED_ANSWER && isLine(record.hipoteseTeste);
  return {
    texto: record.hipotese, resposta: record.hipoteseResposta, correcao: corrected ? record.hipoteseCorrecao : null, teste: kept ? { texto: record.hipoteseTeste } : null,
  };
}

function correctionProblem(input) {
  const corrected = input.resposta === CORRECTED_ANSWER;
  if (corrected && isBlank(input.correcao)) return { reason: 'no-correction', message: 'a corrected hypothesis keeps her words: correcao is one line of what she said' };
  if (corrected && !isLine(input.correcao)) return { reason: 'invalid-input', message: 'correcao must be one line of text, her words' };
  if (!corrected && !isBlank(input.correcao)) return { reason: 'invalid-input', message: `correcao is recorded only with the answer ${CORRECTED_ANSWER}` };
  return null;
}

function testProblem(input) {
  if (input.teste == null) return null;
  if (!isLine(input.teste)) return { reason: 'invalid-input', message: 'teste must be one line of text, the one thing to test in the next Vídeo' };
  if (input.resposta === REJECTED_ANSWER) return { reason: 'test-of-rejected', message: `a hypothesis she ${REJECTED_ANSWER} keeps no test: the test rested on the reason she rejected` };
  return null;
}

function inputProblem(input) {
  const shape = `a JSON object with ${INPUTS.join(', ')}`;
  if (!isObject(input)) return { reason: 'invalid-input', message: `must be ${shape}` };
  const other = Object.keys(input).find((key) => !INPUTS.includes(key));
  if (other) return { reason: 'invalid-input', message: `${other} cannot be recorded here; ${shape}` };
  if (!isLine(input.hipotese)) return { reason: 'invalid-input', message: 'hipotese must be one line of text, the hypothesis proposed to her' };
  if (isBlank(input.resposta)) return { reason: 'no-answer', message: `a hypothesis is recorded only with her answer: resposta ${HYPOTHESIS_ANSWER_RULE}` };
  if (!isHypothesisAnswer(input.resposta)) return { reason: 'unknown-answer', message: `resposta ${JSON.stringify(input.resposta)} ${HYPOTHESIS_ANSWER_RULE}` };
  return correctionProblem(input) ?? testProblem(input);
}

export function registrarHipotese(folder, projetoNome, videoNome, inputText) {
  const { value: input, problem: notJson } = parseJson(inputText);
  if (notJson) return { recorded: false, reason: 'invalid-input', message: notJson };
  const problem = inputProblem(input);
  if (problem) return { recorded: false, ...problem };
  const { projeto, video, dir, refusal } = findVideo(folder, projetoNome, videoNome);
  if (refusal) return { recorded: false, ...refusal };
  const { record, refusal: unreadable } = readVideoRecord({ dir, projeto, video });
  if (unreadable) return { recorded: false, ...unreadable };
  if (!latestMeasuredMarkOf(record)) return { recorded: false, reason: 'no-numbers', projeto, video };

  const { data, message } = updateVideoRecord(dir, (current) => {
    current.hipotese = input.hipotese;
    current.hipoteseResposta = input.resposta;
    current.hipoteseCorrecao = input.correcao ?? null;
    current.hipoteseTeste = input.teste ?? null;
  });
  if (!data) return { recorded: false, reason: 'invalid-document', projeto, video, message };
  return { recorded: true, projeto, video, hipotese: hypothesisOf(data) };
}

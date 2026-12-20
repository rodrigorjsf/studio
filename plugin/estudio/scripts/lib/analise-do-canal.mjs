import {
  figuresHeldBy, figuresNotHeld, numberWordsIn, scenesNamedIn,
} from './cifras.mjs';
import { READ_CURVE } from './curva-de-retencao.mjs';
import { historico } from './publicado.mjs';
import {
  isLine, isObject, isText, parseJson,
} from './valores.mjs';
import { findPublishedNarrado } from './video.mjs';

const NOT_SEEN = {
  comparison: 'comparacao', curve: 'curva-de-retencao', scenes: 'cenas', rate: 'ctr',
};
const NUMBER_SOURCES = ['desempenho', 'desempenhoOrigem', 'comparacao', 'medicao', 'curvaDeRetencao', 'alcance', 'mudancas', 'testaTeste', 'calibracao'];
const ANSWER_FIELDS = ['aconteceu', 'motivo', 'teste', 'naoVi', 'poucosVideos', 'calibracao', 'cedoParaJulgar'];
const TEXT_FIELDS = ['aconteceu', 'motivo', 'teste', 'calibracao'];

const hasNumbers = (entry) => Object.values(entry.desempenho).some((value) => value !== null)
  || entry.curvaDeRetencao?.situacao === READ_CURVE
  || (entry.alcance?.total.dias ?? 0) > 0;

function notSeenOf({
  comparacao, desempenho, curvaDeRetencao, alcance,
}) {
  const curve = curvaDeRetencao?.situacao === READ_CURVE ? curvaDeRetencao : null;
  const rate = desempenho.ctr !== null || (alcance?.total.ctrPonderado ?? null) !== null;
  return [
    ...(comparacao.comparavel ? [] : [NOT_SEEN.comparison]),
    ...(curve ? [] : [NOT_SEEN.curve]),
    ...(curve && curve.motivoSemCena !== null ? [NOT_SEEN.scenes] : []),
    ...(rate ? [] : [NOT_SEEN.rate]),
  ];
}

const CALIBRATION_GROUPS = ['assistiu', 'semAssistir'];

const groupsTooEarlyToJudge = (calibration) => CALIBRATION_GROUPS.filter((group) => calibration[group].videos > 0 && !calibration[group].podemJulgar);

function packetOf(folder, projetoNome, videoNome) {
  const target = findPublishedNarrado(folder, projetoNome, videoNome, 'the numbers of a Vídeo are explained after she published it: record its link first');
  if (target.refusal) return { refusal: target.refusal };
  const { projeto, video } = target.found;
  const { read, ...history } = historico(folder, projetoNome);
  if (!read) return { refusal: history };
  const entry = history.videos.find((other) => other.video === video);
  if (!hasNumbers(entry)) return { refusal: { reason: 'no-numbers', projeto, video } };
  const { formato } = entry.comparacao;
  const measure = history.medicao[formato];
  const { dias, ...reach } = entry.alcance ?? {};
  return {
    packet: {
      projeto,
      video,
      formato,
      desempenho: entry.desempenho,
      desempenhoOrigem: entry.desempenhoOrigem,
      comparacao: entry.comparacao,
      medicao: {
        formato, medidos: measure.medidos, minimoParaPesar: history.medicao.minimoParaPesar, podemPesar: measure.podemPesar,
      },
      poucosVideos: !measure.podemPesar,
      calibracao: history.calibracao,
      cedoParaJulgar: groupsTooEarlyToJudge(history.calibracao),
      curvaDeRetencao: entry.curvaDeRetencao,
      alcance: entry.alcance === null ? null : reach,
      mudancas: entry.mudancas,
      testaTeste: entry.testaTeste,
      naoVi: notSeenOf(entry),
    },
  };
}

export function numerosParaAnalise(folder, projetoNome, videoNome) {
  const { packet, refusal } = packetOf(folder, projetoNome, videoNome);
  if (refusal) return { read: false, ...refusal };
  return {
    read: true,
    ...packet,
    message: 'These are the only numbers the Analista do canal may name, as the studio calculated them: give this answer to it whole, word for word, and show her nothing it says that conferir-analise did not pass. Where a number came from is in desempenhoOrigem, and the drops, the opening, the weighted rate, the days before and after and the calibracao (the Crítico do espectador\'s notes set against the drops) are the studio\'s own calculation from the values YouTube gave.',
  };
}

function shapeProblem(answer) {
  const shape = `a JSON object with ${ANSWER_FIELDS.join(', ')}`;
  if (!isObject(answer)) return `must be ${shape}`;
  const other = Object.keys(answer).find((key) => !ANSWER_FIELDS.includes(key));
  if (other) return `${other} is not a field of the answer: ${shape}`;
  const missing = ANSWER_FIELDS.find((key) => !(key in answer));
  if (missing) return `${missing} is missing: ${shape}`;
  if (!isText(answer.aconteceu)) return 'aconteceu must be the text of what happened, not empty';
  for (const key of ['motivo', 'teste']) {
    if (answer[key] !== null && !isLine(answer[key])) return `${key} must be one line of text, or null`;
  }
  if (!Array.isArray(answer.naoVi) || !answer.naoVi.every(isLine)) return 'naoVi must be a list of what you could not see, each one line';
  if (answer.calibracao !== null && !isLine(answer.calibracao)) return 'calibracao must be one line of text, or null';
  if (typeof answer.poucosVideos !== 'boolean') return 'poucosVideos must be true or false';
  const early = answer.cedoParaJulgar;
  return Array.isArray(early) && early.every((group) => CALIBRATION_GROUPS.includes(group))
    ? null
    : `cedoParaJulgar must be the list of the groups of the calibration that are too early to judge, each one of ${CALIBRATION_GROUPS.join(', ')}`;
}

const sameSet = (first, second) => first.length === second.length && first.every((item) => second.includes(item)) && second.every((item) => first.includes(item));

function fieldProblems(field, answer, packet, held) {
  const text = answer[field];
  if (text === null) return [];
  const scenes = packet.curvaDeRetencao?.quedas?.flatMap((drop) => (drop.cena ? [drop.cena.numero] : [])) ?? [];
  const unseenScenes = scenesNamedIn(text).filter((number) => !scenes.includes(number));
  const unheld = figuresNotHeld(text, held);
  const spelled = numberWordsIn(text);
  return [
    ...(unheld.length === 0 ? [] : [{
      campo: field,
      reason: 'figure-not-found',
      cifras: unheld,
      message: `${field} names ${unheld.join(', ')}, which the numbers you received do not hold: take it out, or say it exactly as the numbers give it. A figure is never calculated, rounded or converted by you.`,
    }]),
    ...(spelled.length === 0 ? [] : [{
      campo: field,
      reason: 'figure-in-words',
      palavras: spelled,
      message: `${field} writes ${spelled.join(', ')} in words: write every figure in digits, exactly as the numbers you received give it, so that the check can find it, or say it with no number.`,
    }]),
    ...(unseenScenes.length === 0 ? [] : [{
      campo: field,
      reason: 'scene-not-seen',
      cenas: unseenScenes,
      message: `${field} names scene ${unseenScenes.join(', ')}, which no drop of the numbers you received falls in: name only a scene the retention curve gives with a drop, and none when the curve or the scenes are not there.`,
    }]),
  ];
}

function reasonProblems(answer, packet) {
  if (answer.motivo === null && answer.teste !== null) {
    return [{ campo: 'teste', reason: 'test-without-reason', message: 'a test is kept with the reason it tests: with no motivo there is no teste' }];
  }
  if (packet.comparacao.comparavel) return [];
  return ['motivo', 'teste'].filter((field) => answer[field] !== null).map((field) => ({
    campo: field,
    reason: 'no-comparison',
    message: `the Vídeo has no comparison with the channel's median (${packet.comparacao.motivo}), so no hypothesis is proposed: ${field} is null, and the answer says only what happened and what you could not see`,
  }));
}

function markProblems(answer, packet) {
  return [
    ...(sameSet(answer.naoVi, packet.naoVi) ? [] : [{
      campo: 'naoVi',
      reason: 'not-seen-differs',
      naoVi: packet.naoVi,
      message: `naoVi must be exactly what the numbers you received say you could not see: ${JSON.stringify(packet.naoVi)}`,
    }]),
    ...(answer.poucosVideos === packet.poucosVideos ? [] : [{
      campo: 'poucosVideos',
      reason: 'few-videos-mark',
      message: `poucosVideos must be ${packet.poucosVideos}: ${packet.medicao.medidos} measured Vídeos of this format, and the numbers weigh from ${packet.medicao.minimoParaPesar}`,
    }]),
  ];
}

function calibrationProblems(answer, packet) {
  const { calibracao, cedoParaJulgar } = packet;
  const compared = calibracao.comparados.length > 0;
  return [
    ...(compared && answer.calibracao === null ? [{
      campo: 'calibracao',
      reason: 'calibration-missing',
      message: `${calibracao.comparados.length} Vídeo(s) were compared, so calibracao is the one line that says how many notes were near a drop, how many were not and how many drops no note named, and how many Vídeos that rests on`,
    }] : []),
    ...(!compared && answer.calibracao !== null ? [{
      campo: 'calibracao',
      reason: 'no-calibration',
      message: 'no Vídeo was compared (calibracao.deFora says why): calibracao is null',
    }] : []),
    ...(sameSet(answer.cedoParaJulgar, cedoParaJulgar) ? [] : [{
      campo: 'cedoParaJulgar',
      reason: 'calibration-early-mark',
      message: `cedoParaJulgar must be ${JSON.stringify(cedoParaJulgar)}: the numbers weigh from ${calibracao.minimoParaJulgar} Vídeos compared, counting the ones that watched and the ones that did not apart, and a group with Vídeos below that is too early to judge`,
    }]),
  ];
}

export function conferirAnalise(folder, projetoNome, videoNome, answerText) {
  const { value: answer, problem: notJson } = parseJson(answerText);
  if (notJson) return { checked: false, reason: 'invalid-input', message: notJson };
  const shape = shapeProblem(answer);
  if (shape) return { checked: false, reason: 'invalid-input', message: shape };
  const { packet, refusal } = packetOf(folder, projetoNome, videoNome);
  if (refusal) return { checked: false, ...refusal };

  const held = figuresHeldBy(Object.fromEntries(NUMBER_SOURCES.map((key) => [key, packet[key]])));
  const problemas = [
    ...TEXT_FIELDS.flatMap((field) => fieldProblems(field, answer, packet, held)),
    ...reasonProblems(answer, packet),
    ...markProblems(answer, packet),
    ...calibrationProblems(answer, packet),
  ];
  return { checked: true, pronto: problemas.length === 0, problemas };
}

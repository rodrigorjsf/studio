import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { VIDEOS_MEDIDOS_PARA_PESAR } from '../plugin/estudio/scripts/lib/limites.mjs';
import { canalAprovado, cleanup, run } from './support/narrado.mjs';
import {
  PROJETO, VIDEO, checkOf, packetOf, pastedTotals, problemsOf, withOtherMeasured,
} from './support/analista.mjs';
import { noteAt, publishedWithOpinion } from './support/calibracao.mjs';

after(cleanup);

const LINE = 'O Crítico do espectador foi comparado em 1 Vídeo: 2 notas caíram perto de uma queda, 1 não teve queda por perto e 1 queda ficou sem nota; é cedo para julgar, pois são necessários 5 Vídeos.';

const answerWith = (fields = {}) => ({
  aconteceu: 'O Vídeo foi visto.',
  motivo: null,
  teste: null,
  naoVi: ['ctr'],
  poucosVideos: false,
  calibracao: LINE,
  cedoParaJulgar: ['assistiu'],
  ...fields,
});

function comparedChannel({ pontos = [noteAt('trecho-parado', 266), noteAt('repeticao', 415), noteAt('sem-valor', 30)], ...options } = {}) {
  const dir = canalAprovado(PROJETO);
  publishedWithOpinion(dir, VIDEO, { pontos, ...options });
  withOtherMeasured(dir, VIDEOS_MEDIDOS_PARA_PESAR - 1);
  pastedTotals(dir);
  return dir;
}

test('the packet holds the calibration the history gives, the Vídeos left out with it, and says it is too early to judge below the number of Vídeos', () => {
  const dir = comparedChannel();

  const packet = packetOf(dir);

  assert.deepEqual(packet.calibracao, run('historico', dir, PROJETO).out.calibracao);
  assert.deepEqual([packet.calibracao.assistiu.videos, packet.calibracao.assistiu.proximas, packet.calibracao.assistiu.semQueda, packet.calibracao.assistiu.naoNomeadas], [1, 2, 1, 1]);
  assert.deepEqual(packet.calibracao.deFora.map(({ motivo }) => motivo), ['sem-curva', 'sem-curva', 'sem-curva', 'sem-curva']);
  assert.deepEqual(packet.cedoParaJulgar, ['assistiu']);
});

test('with no Vídeo compared the packet has an empty calibration and does not say it is too early', () => {
  const dir = comparedChannel({ withCurve: false });

  const packet = packetOf(dir);

  assert.deepEqual(packet.calibracao.comparados, []);
  assert.deepEqual(packet.cedoParaJulgar, []);
});

test('a line that names only figures of the calibration, with the number of Vídeos it rests on and the mark of too early, passes the check', () => {
  const dir = comparedChannel();

  assert.deepEqual(checkOf(dir, answerWith()), { checked: true, pronto: true, problemas: [] });
});

test('a figure of the line that the calibration does not hold is refused in the field of the line', () => {
  const dir = comparedChannel();

  const out = checkOf(dir, answerWith({ calibracao: 'Das 13 notas, 5 caíram perto de uma queda.' }));

  assert.deepEqual(out.problemas.map(({ campo, reason, cifras }) => [campo, reason, cifras]), [['calibracao', 'figure-not-found', ['13']]]);
});

test('a line with a number in words is refused, as in every other field', () => {
  const dir = comparedChannel();

  const out = checkOf(dir, answerWith({ calibracao: 'Foram dois acertos em 1 Vídeo.' }));

  assert.deepEqual(problemsOf(out), [['calibracao', 'figure-in-words']]);
});

test('with a Vídeo compared the answer must carry its line, and with none it must carry no line', () => {
  const compared = comparedChannel();
  assert.deepEqual(problemsOf(checkOf(compared, answerWith({ calibracao: null }))), [['calibracao', 'calibration-missing']]);

  const none = comparedChannel({ withCurve: false });
  const withoutCurve = { naoVi: ['curva-de-retencao', 'ctr'], cedoParaJulgar: [] };
  const unsaid = 'O Crítico do espectador ainda não foi comparado com nenhum Vídeo.';
  assert.deepEqual(problemsOf(checkOf(none, answerWith({ ...withoutCurve, calibracao: unsaid }))), [['calibracao', 'no-calibration']]);
  assert.deepEqual(checkOf(none, answerWith({ ...withoutCurve, calibracao: null })).problemas, []);
});

test('the answer is marked too early to judge exactly when the packet says so', () => {
  const dir = comparedChannel();

  assert.deepEqual(problemsOf(checkOf(dir, answerWith({ cedoParaJulgar: [] }))), [['cedoParaJulgar', 'calibration-early-mark']]);
  assert.deepEqual(problemsOf(checkOf(dir, answerWith({ cedoParaJulgar: ['assistiu', 'semAssistir'] }))), [['cedoParaJulgar', 'calibration-early-mark']]);
});

test('at the number of Vídeos the packet no longer says it is too early, and the mark must follow', () => {
  const dir = canalAprovado(PROJETO);
  publishedWithOpinion(dir, VIDEO, { pontos: [noteAt('trecho-parado', 266)] });
  Array.from({ length: VIDEOS_MEDIDOS_PARA_PESAR - 1 }, (_, index) => `Outro ${index + 1}`).forEach((name) => publishedWithOpinion(dir, name, { pontos: [noteAt('trecho-parado', 266)] }));
  pastedTotals(dir);
  const line = 'O Crítico do espectador foi comparado em 5 Vídeos: 5 notas caíram perto de uma queda, 0 não tiveram queda por perto e 10 quedas ficaram sem nota.';

  const rest = { naoVi: ['ctr', 'comparacao'], poucosVideos: true, calibracao: line };

  assert.deepEqual(packetOf(dir).cedoParaJulgar, []);
  assert.deepEqual(checkOf(dir, answerWith({ ...rest, cedoParaJulgar: [] })).problemas, []);
  assert.deepEqual(problemsOf(checkOf(dir, answerWith({ ...rest, cedoParaJulgar: ['assistiu'] }))), [['cedoParaJulgar', 'calibration-early-mark']]);
});

test('the mark names the group that is too early: Vídeos that watched at the number, with one that did not watch below it, mark only the one that did not', () => {
  const dir = canalAprovado(PROJETO);
  publishedWithOpinion(dir, VIDEO, { pontos: [noteAt('trecho-parado', 266)] });
  Array.from({ length: VIDEOS_MEDIDOS_PARA_PESAR - 1 }, (_, index) => `Outro ${index + 1}`).forEach((name) => publishedWithOpinion(dir, name, { pontos: [noteAt('trecho-parado', 266)] }));
  publishedWithOpinion(dir, 'Sem assistir', { pontos: [noteAt('trecho-parado', 266)], semAssistir: true });
  pastedTotals(dir);
  const line = 'Em 5 Vídeos que assistiram, 5 notas ficaram perto de uma queda, 0 sem queda por perto e 10 quedas sem nota; em 1 Vídeo sem assistir, 1 nota perto, 0 sem queda e 2 quedas sem nota, ainda cedo para julgar.';
  const rest = { naoVi: ['ctr', 'comparacao'], poucosVideos: true, calibracao: line };

  assert.deepEqual(packetOf(dir).cedoParaJulgar, ['semAssistir']);
  assert.deepEqual(checkOf(dir, answerWith({ ...rest, cedoParaJulgar: ['semAssistir'] })).problemas, []);
  assert.deepEqual(problemsOf(checkOf(dir, answerWith({ ...rest, cedoParaJulgar: [] }))), [['cedoParaJulgar', 'calibration-early-mark']]);
  assert.deepEqual(problemsOf(checkOf(dir, answerWith({ ...rest, cedoParaJulgar: ['assistiu', 'semAssistir'] }))), [['cedoParaJulgar', 'calibration-early-mark']]);
  assert.deepEqual(problemsOf(checkOf(dir, answerWith({ ...rest, cedoParaJulgar: ['semAssistir', 'semAssistir'] }))), [['cedoParaJulgar', 'calibration-early-mark']]);
});

test('the answer is refused whole when the line is not one line of text or the mark is not a list of the groups', () => {
  const dir = comparedChannel();

  for (const fields of [{ calibracao: 7 }, { calibracao: 'duas\nlinhas' }, { calibracao: '' }, { cedoParaJulgar: 'sim' }, { cedoParaJulgar: true }, { cedoParaJulgar: ['outro'] }, { cedoParaJulgar: [7] }]) {
    const out = checkOf(dir, answerWith(fields));
    assert.deepEqual([out.checked, out.reason], [false, 'invalid-input'], JSON.stringify(fields));
  }
});

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { VIDEOS_MEDIDOS_PARA_PESAR } from '../plugin/estudio/scripts/lib/limites.mjs';
import { cleanup, run } from './support/narrado.mjs';
import { URL_DO_VIDEO, gravadoComVideo, json, publishedVideo } from './support/publicado.mjs';
import {
  dayAt, daysFrom, reachInput, registrarAlcance,
} from './support/alcance.mjs';
import { curveInput, curveWith, registrarRetencao } from './support/retencao.mjs';
import {
  PROJETO, VIDEO, checkOf, measuredNarrado, packetOf, problemsOf, publishedNarrado, withOtherMeasured,
} from './support/analista.mjs';

after(cleanup);

const LONG_CLIFFS = { 3: 0.2, 21: 0.05, 45: 0.12, 71: 0.08, 91: 0.03 };
const REASON = 'Minha hipótese é que o gancho abre com a data da erupção.';
const THE_TEST = 'Abrir o próximo Vídeo com a data na primeira frase.';

const answerWith = (fields = {}) => ({
  aconteceu: 'O Vídeo foi visto.',
  motivo: REASON,
  teste: THE_TEST,
  naoVi: ['curva-de-retencao', 'ctr'],
  poucosVideos: false,
  calibracao: null,
  cedoParaJulgar: false,
  ...fields,
});

function withCurve(fixture, input = curveInput(curveWith(LONG_CLIFFS))) {
  assert.equal(registrarRetencao(fixture.dir, input).recorded, true);
  return fixture;
}

function withDailyRate(fixture) {
  const dias = daysFrom(dayAt(1), [[1000, 4], [500, 5]]);
  assert.equal(registrarAlcance(fixture.dir, reachInput(dias, { ate: dayAt(4) })).recorded, true);
  return fixture;
}

test('with pasted totals only the packet holds the comparison and the totals, and says that the curve and the rate are not there', () => {
  const { dir } = measuredNarrado();

  const packet = packetOf(dir);

  assert.equal(packet.read, true);
  assert.equal(packet.formato, 'longo');
  assert.deepEqual(packet.desempenho, { visualizacoes7dias: null, visualizacoes28dias: 58000, retencao: 41.5, ctr: null });
  assert.equal(packet.desempenhoOrigem.visualizacoes28dias.fonte, 'colada');
  assert.deepEqual(packet.comparacao, {
    comparavel: true, medida: '28dias', formato: 'longo', mediana: 35000, baseadoEm: 4, razao: 1.66,
  });
  assert.deepEqual(packet.medicao, {
    formato: 'longo', medidos: 5, minimoParaPesar: VIDEOS_MEDIDOS_PARA_PESAR, podemPesar: true,
  });
  assert.equal(packet.poucosVideos, false);
  assert.equal(packet.curvaDeRetencao, null);
  assert.equal(packet.alcance, null);
  assert.deepEqual(packet.mudancas, []);
  assert.equal(packet.testaTeste, null);
  assert.deepEqual(packet.naoVi, ['curva-de-retencao', 'ctr']);
});

test('with the curve read the packet holds the drops with their scenes, and with the daily rate it no longer says the rate is missing', () => {
  const { dir } = withDailyRate(withCurve(measuredNarrado({ duracao: 600, seconds: 30 })));

  const packet = packetOf(dir);

  assert.deepEqual(packet.curvaDeRetencao.quedas.map(({ marca, queda, cena }) => [marca, queda, cena.numero]), [
    ['4:24', 0.122, 9], ['7:00', 0.082, 15], ['2:00', 0.052, 5],
  ]);
  assert.equal(packet.alcance.total.ctrPonderado, 4.333);
  assert.equal(packet.alcance.dias, undefined);
  assert.deepEqual(packet.naoVi, []);
});

test('a curve with no scene to name says that the scenes are not seen, and a Vídeo with too few views says the curve is not there', () => {
  const noScene = withCurve(measuredNarrado({ duracao: 600 }), curveInput(curveWith(LONG_CLIFFS), { duracaoPublicadaSeg: 590 }));
  assert.deepEqual(packetOf(noScene.dir).naoVi, ['cenas', 'ctr']);

  const fewViews = measuredNarrado({ duracao: 600 });
  assert.equal(registrarRetencao(fewViews.dir, { poucasVisualizacoes: true, em: '2026-12-29T12:00:00.000Z' }).recorded, true);
  assert.deepEqual(packetOf(fewViews.dir).naoVi, ['curva-de-retencao', 'ctr']);
});

test('a Vídeo with no other measured Vídeo has no comparison, and the packet says so', () => {
  const { dir } = measuredNarrado({ others: 0 });

  const packet = packetOf(dir);

  assert.deepEqual(packet.comparacao, { comparavel: false, motivo: 'no-other-measured-video', medida: '28dias', formato: 'longo' });
  assert.deepEqual(packet.naoVi, ['comparacao', 'curva-de-retencao', 'ctr']);
});

test('below the number of Vídeos that lets the numbers weigh the packet says few Vídeos, and at that number it does not', () => {
  const few = packetOf(measuredNarrado({ others: VIDEOS_MEDIDOS_PARA_PESAR - 2 }).dir);
  assert.deepEqual([few.medicao.medidos, few.medicao.podemPesar, few.poucosVideos], [VIDEOS_MEDIDOS_PARA_PESAR - 1, false, true]);

  const enough = packetOf(measuredNarrado({ others: VIDEOS_MEDIDOS_PARA_PESAR - 1 }).dir);
  assert.deepEqual([enough.medicao.medidos, enough.medicao.podemPesar, enough.poucosVideos], [VIDEOS_MEDIDOS_PARA_PESAR, true, false]);
});

test('a Short is read against the Shorts: its format and its own count of measured Vídeos', () => {
  const fixture = publishedNarrado({ duracao: 50, seconds: 5, short: true });
  assert.equal(run('registrar-desempenho', fixture.dir, PROJETO, VIDEO, json({ visualizacoes28dias: 900 })).out.recorded, true);
  withOtherMeasured(fixture.dir, 4);

  const packet = packetOf(fixture.dir);

  assert.equal(packet.formato, 'curto');
  assert.deepEqual(packet.medicao, {
    formato: 'curto', medidos: 1, minimoParaPesar: VIDEOS_MEDIDOS_PARA_PESAR, podemPesar: false,
  });
  assert.equal(packet.comparacao.comparavel, false);
});

test('the Vídeo that tries the test of an earlier one carries it into the packet', () => {
  const { dir } = measuredNarrado();
  assert.equal(run('registrar-hipotese', dir, PROJETO, 'Vesúvio', json({ hipotese: REASON, resposta: 'confirmada', teste: THE_TEST })).out.recorded, true);
  assert.equal(run('registrar-tentativa', dir, PROJETO, VIDEO, json({ de: 'Vesúvio' })).out.recorded, true);

  assert.deepEqual(packetOf(dir).testaTeste, { de: 'Vesúvio', texto: THE_TEST });
});

test('the packet is refused for an unknown Projeto, an unknown Vídeo, a Vídeo not published, a Vídeo of recordings and a Vídeo with no number at all', () => {
  const { dir } = measuredNarrado();
  assert.deepEqual(run('numeros-para-analise', dir, 'Outro canal', VIDEO).out, { read: false, reason: 'unknown-projeto' });
  assert.deepEqual(run('numeros-para-analise', dir, PROJETO, 'Outro').out, { read: false, reason: 'unknown-video', projeto: PROJETO });
  assert.equal(run('novo-video', dir, PROJETO, 'Em edição').out.created, true);
  assert.equal(packetOf(dir, 'Em edição').reason, 'not-published');
  publishedVideo(dir, 'Sem números', {}, PROJETO);
  assert.equal(packetOf(dir, 'Sem números').reason, 'no-numbers');

  const recordings = gravadoComVideo('Dica rápida', 'Entregue');
  assert.equal(run('publicar', recordings, 'Minha Empresa', 'Dica rápida', json({ url: URL_DO_VIDEO })).out.published, true);
  assert.equal(run('numeros-para-analise', recordings, 'Minha Empresa', 'Dica rápida').out.reason, 'not-narrado');
});

test('an answer that names only figures of the packet, says what it did not see and proposes a hypothesis and one test passes the check', () => {
  const { dir } = measuredNarrado();
  const answer = answerWith({ aconteceu: 'Aos 28 dias o Vídeo chegou a 58000 visualizações, 1,66 vez a mediana do canal, que se apoia em 4 Vídeos.' });

  assert.deepEqual(checkOf(dir, answer), { checked: true, pronto: true, problemas: [] });
});

test('a figure written the way the packet gives it, or the way she reads it, is found: percent, thousands and "mil"', () => {
  const { dir } = measuredNarrado();
  for (const aconteceu of [
    'A retenção média foi de 41,5%.', 'A retenção média foi de 41.5.', 'Foram 58.000 visualizações.', 'Foram 58 mil visualizações.', 'Foram 58000 visualizações aos 28 dias.',
  ]) assert.deepEqual(checkOf(dir, answerWith({ aconteceu })).problemas, [], aconteceu);
});

test('a figure that is not in the packet is refused with the figure itself, in the field that names it, and nothing else', () => {
  const { dir } = measuredNarrado();
  const out = checkOf(dir, answerWith({ aconteceu: 'O Vídeo teve 60 mil visualizações.', teste: 'Subir 20 pontos de retenção.' }));

  assert.equal(out.pronto, false);
  assert.deepEqual(out.problemas.map(({ campo, reason, cifras }) => [campo, reason, cifras]), [
    ['aconteceu', 'figure-not-found', ['60 mil']],
    ['teste', 'figure-not-found', ['20']],
  ]);
});

test('a figure the Analista calculated, rounded or converted is refused: only what the command gave', () => {
  const { dir } = measuredNarrado();
  for (const aconteceu of [
    'O Vídeo foi 66% acima da mediana.', 'A mediana é de 36 mil visualizações.', 'Quase 60 mil visualizações.', 'A razão é 1,7.', 'Foram 4 Vídeos de 5, ou seja, 80%.',
  ]) {
    const out = checkOf(dir, answerWith({ aconteceu }));
    assert.deepEqual(problemsOf(out).map(([, reason]) => reason), ['figure-not-found'], aconteceu);
  }
});

test('a figure written in words is refused as a figure in words, so every figure reaches the check in digits', () => {
  const { dir } = measuredNarrado();
  const refused = [
    ['Foram vinte mil visualizações.', ['vinte', 'mil']],
    ['Ficou no dobro da mediana.', ['dobro']],
    ['A comparação usa quatro Vídeos.', ['quatro']],
    ['Metade do público saiu.', ['metade']],
    ['Foram CINCO Vídeos medidos.', ['cinco']],
  ];
  for (const [aconteceu, palavras] of refused) {
    const out = checkOf(dir, answerWith({ aconteceu }));
    assert.deepEqual(out.problemas.map(({ campo, reason, palavras: found }) => [campo, reason, found]), [['aconteceu', 'figure-in-words', palavras]], aconteceu);
  }
  for (const aconteceu of ['Foram 58 mil visualizações.', 'Um Vídeo do canal ficou no meio, segundo a mediana.', 'A retenção foi de 41,5 por cento.']) {
    assert.deepEqual(checkOf(dir, answerWith({ aconteceu })).problemas, [], aconteceu);
  }
});

test('a day of the packet is a day and never its parts: the 12 of a date does not let the Analista say 12 minutes', () => {
  const { dir } = measuredNarrado();
  const out = checkOf(dir, answerWith({ aconteceu: 'Foram 12 minutos.' }));
  assert.deepEqual(out.problemas.map(({ cifras }) => cifras), [['12']]);
});

test('with pasted totals only, a scene, a minute and a drop are refused: the curve is not there to name them', () => {
  const { dir } = measuredNarrado();

  const scene = checkOf(dir, answerWith({ aconteceu: 'O público saiu na cena 9.' }));
  assert.deepEqual(problemsOf(scene), [['aconteceu', 'scene-not-seen']]);
  assert.deepEqual(scene.problemas[0].cenas, [9]);

  const mark = checkOf(dir, answerWith({ aconteceu: 'A queda veio aos 4:24.' }));
  assert.deepEqual(mark.problemas.map(({ reason, cifras }) => [reason, cifras]), [['figure-not-found', ['4:24']]]);
});

test('with the curve read, the drops, their marks and their scenes can be named, and a scene the curve does not show cannot', () => {
  const { dir } = withCurve(measuredNarrado({ duracao: 600, seconds: 30 }));
  const base = { naoVi: ['ctr'] };

  const named = checkOf(dir, answerWith({ ...base, aconteceu: 'Aos 4:24 saíram 12,2 pontos do público, na cena 9, e aos 7:00 saíram 8,2 pontos, nas cenas 15 e 5.' }));
  assert.deepEqual(named, { checked: true, pronto: true, problemas: [] });

  const other = checkOf(dir, answerWith({ ...base, aconteceu: 'A queda foi na cena 10.' }));
  assert.deepEqual(problemsOf(other), [['aconteceu', 'scene-not-seen']]);
  assert.deepEqual(other.problemas[0].cenas, [10]);

  const rounded = checkOf(dir, answerWith({ ...base, aconteceu: 'Aos 4:24 saíram 12 pontos do público.' }));
  assert.deepEqual(rounded.problemas.map(({ reason, cifras }) => [reason, cifras]), [['figure-not-found', ['12']]]);
});

test('the answer must say what the packet says it did not see, no less and no more', () => {
  const { dir } = measuredNarrado();

  for (const naoVi of [[], ['curva-de-retencao'], ['curva-de-retencao', 'ctr', 'cenas']]) {
    const out = checkOf(dir, answerWith({ naoVi }));
    assert.deepEqual(problemsOf(out), [['naoVi', 'not-seen-differs']], JSON.stringify(naoVi));
    assert.deepEqual(out.problemas[0].naoVi, ['curva-de-retencao', 'ctr']);
  }
  assert.deepEqual(checkOf(dir, answerWith({ naoVi: ['ctr', 'curva-de-retencao'] })).problemas, []);
});

test('below the number of Vídeos the answer is marked as a hypothesis from few Vídeos, and above it is not', () => {
  const few = measuredNarrado({ others: VIDEOS_MEDIDOS_PARA_PESAR - 2 }).dir;
  assert.deepEqual(problemsOf(checkOf(few, answerWith({ poucosVideos: false }))), [['poucosVideos', 'few-videos-mark']]);
  assert.deepEqual(checkOf(few, answerWith({ poucosVideos: true })).problemas, []);

  const enough = measuredNarrado({ others: VIDEOS_MEDIDOS_PARA_PESAR - 1 }).dir;
  assert.deepEqual(problemsOf(checkOf(enough, answerWith({ poucosVideos: true }))), [['poucosVideos', 'few-videos-mark']]);
});

test('a Vídeo with no comparison gets no hypothesis and no test, only what happened and what was not seen', () => {
  const { dir } = measuredNarrado({ others: 0 });
  const naoVi = ['comparacao', 'curva-de-retencao', 'ctr'];

  assert.deepEqual(problemsOf(checkOf(dir, answerWith({ naoVi, poucosVideos: true }))), [['motivo', 'no-comparison'], ['teste', 'no-comparison']]);
  assert.deepEqual(checkOf(dir, answerWith({
    naoVi, poucosVideos: true, motivo: null, teste: null,
  })).problemas, []);
});

test('a test needs the reason it tests', () => {
  const { dir } = measuredNarrado();
  assert.deepEqual(problemsOf(checkOf(dir, answerWith({ motivo: null }))), [['teste', 'test-without-reason']]);
  assert.deepEqual(checkOf(dir, answerWith({ motivo: REASON, teste: null })).problemas, []);
});

test('an answer that is not the shape is refused whole, with what the shape is', () => {
  const { dir } = measuredNarrado();
  const bad = [
    '{não é json', '[]', 'null',
    json({ ...answerWith(), extra: 1 }),
    json({ aconteceu: 'x', motivo: null, teste: null, naoVi: [] }),
    json(answerWith({ aconteceu: '' })),
    json(answerWith({ motivo: 'Duas\nlinhas' })),
    json(answerWith({ teste: 7 })),
    json(answerWith({ naoVi: 'ctr' })),
    json(answerWith({ naoVi: [7] })),
    json(answerWith({ poucosVideos: 'sim' })),
  ];
  for (const text of bad) {
    const out = checkOf(dir, text);
    assert.deepEqual([out.checked, out.reason], [false, 'invalid-input'], text);
  }
});

test('the check is refused for the Vídeos the packet is refused for', () => {
  const { dir } = measuredNarrado();
  assert.deepEqual(run('conferir-analise', dir, 'Outro canal', VIDEO, json(answerWith())).out, { checked: false, reason: 'unknown-projeto' });
  assert.deepEqual(run('conferir-analise', dir, PROJETO, 'Outro', json(answerWith())).out, { checked: false, reason: 'unknown-video', projeto: PROJETO });
  assert.equal(run('novo-video', dir, PROJETO, 'Em edição').out.created, true);
  assert.equal(checkOf(dir, answerWith(), 'Em edição').reason, 'not-published');
});

test('checking changes nothing in the Vídeo and the Vídeo is left as it was', () => {
  const { dir } = measuredNarrado();
  const before = JSON.stringify(run('historico', dir, PROJETO).out);
  checkOf(dir, answerWith({ aconteceu: 'O Vídeo teve 60 mil visualizações.' }));
  packetOf(dir);
  assert.equal(JSON.stringify(run('historico', dir, PROJETO).out), before);
  assert.deepEqual(run('estado', dir).out.errors, []);
});

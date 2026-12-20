import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  RETENCAO_ABERTURA_FRACAO, RETENCAO_ABERTURA_SEGUNDOS, RETENCAO_DIFERENCA_DO_ARQUIVO_SEGUNDOS, RETENCAO_NOVA_TENTATIVA_DIAS, RETENCAO_QUEDA_MINIMA, RETENCAO_QUEDAS_MAX,
} from '../plugin/estudio/scripts/lib/limites.mjs';
import {
  canalAprovado, cleanup, run, runWithEnv,
} from './support/narrado.mjs';
import {
  URL_DO_VIDEO, gravadoComVideo, json, publishedVideo,
} from './support/publicado.mjs';
import { pluginText } from './support/shipped.mjs';
import {
  PARTS, PROJETO, READ_AT, SLOPE, VIDEO, constantCurve, curveInput, curveWith, historyEntry, publishedNarrado, registrarRetencao, without,
} from './support/retencao.mjs';

after(cleanup);

const dropOf = (answer, index = 0) => answer.curvaDeRetencao.quedas[index];
const secondsOf = (answer) => answer.curvaDeRetencao.quedas.map(({ segundo }) => segundo);
const curveFile = (fixture) => path.join(fixture.video, 'curva-de-retencao.json');

const LONG_CLIFFS = { 3: 0.2, 21: 0.05, 45: 0.12, 71: 0.08, 91: 0.03 };

test('on a known curve of a long Vídeo the drops, their seconds and their scenes are the expected ones', () => {
  const fixture = publishedNarrado({ duracao: 600, seconds: 30 });

  const answer = registrarRetencao(fixture.dir, curveInput(curveWith(LONG_CLIFFS)));

  assert.equal(answer.recorded, true);
  const { quedas } = answer.curvaDeRetencao;
  assert.deepEqual(quedas.map(({ parte, segundo, marca, ateSegundo, queda }) => ({ parte, segundo, marca, ateSegundo, queda })), [
    { parte: 45, segundo: 264, marca: '4:24', ateSegundo: 270, queda: 0.122 },
    { parte: 71, segundo: 420, marca: '7:00', ateSegundo: 426, queda: 0.082 },
    { parte: 21, segundo: 120, marca: '2:00', ateSegundo: 126, queda: 0.052 },
  ]);
  assert.deepEqual(quedas.map(({ cena }) => cena.numero), [9, 15, 5]);
  assert.deepEqual(quedas.map(({ relativa }) => relativa), [0.6, 0.6, 0.6]);
  const [first] = quedas;
  assert.equal(first.cena.inicio, 240);
  assert.equal(first.cena.fim, 270);
  assert.equal(first.cena.tipo, 'arquivo');
  assert.equal(first.cena.visual, 'fotografia 9');
  assert.equal(first.cena.palavras.split(' ').length, 60);
  assert.ok(first.cena.palavras.startsWith('palavra480 palavra481'));
  assert.ok(first.cena.palavras.endsWith('palavra538 palavra539'));
  assert.equal(answer.curvaDeRetencao.motivoSemCena, null);
});

test('on a known curve of a Short the drops, their seconds and their scenes are the expected ones', () => {
  const fixture = publishedNarrado({ duracao: 50, seconds: 5, short: true });
  const cliffs = { 3: 0.3, 31: 0.1, 61: 0.05 };

  const answer = registrarRetencao(fixture.dir, curveInput(curveWith(cliffs), { duracaoPublicadaSeg: 50 }));

  assert.equal(answer.recorded, true);
  assert.deepEqual(answer.curvaDeRetencao.quedas.map(({ parte, segundo, marca, queda }) => ({ parte, segundo, marca, queda })), [
    { parte: 31, segundo: 15, marca: '0:15', queda: 0.102 },
    { parte: 61, segundo: 30, marca: '0:30', queda: 0.052 },
  ]);
  assert.deepEqual(answer.curvaDeRetencao.quedas.map(({ cena }) => cena.numero), [4, 7]);
  assert.equal(answer.curvaDeRetencao.abertura.ateSegundo, 5);
});

test('the opening is reported apart from the other drops', () => {
  const fixture = publishedNarrado({ duracao: 600 });

  const { curvaDeRetencao } = registrarRetencao(fixture.dir, curveInput(curveWith({ 3: 0.2, 45: 0.12 })));

  assert.deepEqual(curvaDeRetencao.abertura, {
    ateSegundo: 30, ateParte: 5, audienciaNoInicio: 0.95, audienciaNoFim: 0.742, queda: 0.208,
  });
  assert.deepEqual(secondsOf({ curvaDeRetencao }), [264]);
  assert.ok(curvaDeRetencao.quedas.every(({ parte }) => parte > curvaDeRetencao.abertura.ateParte));
});

test('the opening is the first seconds of a long Vídeo and the first tenth of a short one', () => {
  const long = publishedNarrado({ duracao: 600 });
  const short = publishedNarrado({ duracao: 50, seconds: 5, short: true });

  const ofLong = registrarRetencao(long.dir, curveInput(constantCurve(0.5))).curvaDeRetencao.abertura;
  const ofShort = registrarRetencao(short.dir, curveInput(constantCurve(0.5), { duracaoPublicadaSeg: 50 })).curvaDeRetencao.abertura;

  assert.equal(ofLong.ateSegundo, RETENCAO_ABERTURA_SEGUNDOS);
  assert.equal(ofShort.ateSegundo, 50 * RETENCAO_ABERTURA_FRACAO);
});

test('a flat curve gives no drops and no loss in the opening', () => {
  const fixture = publishedNarrado();

  const { curvaDeRetencao } = registrarRetencao(fixture.dir, curveInput(constantCurve(0.5)));

  assert.deepEqual(curvaDeRetencao.quedas, []);
  assert.equal(curvaDeRetencao.abertura.queda, 0);
  assert.deepEqual(curvaDeRetencao.faltam, []);
});

test('a slow steady loss that never reaches the size of a drop gives no drops', () => {
  const fixture = publishedNarrado();

  const { curvaDeRetencao } = registrarRetencao(fixture.dir, curveInput(curveWith({}, { start: 1, slope: RETENCAO_QUEDA_MINIMA / 2 - 0.0001 })));

  assert.deepEqual(curvaDeRetencao.quedas, []);
});

test('a fall of exactly the named size is a drop and one just under it is not', () => {
  const at = (size) => {
    const fixture = publishedNarrado();
    return registrarRetencao(fixture.dir, curveInput(curveWith({ 50: size - SLOPE }))).curvaDeRetencao.quedas;
  };

  assert.deepEqual(at(RETENCAO_QUEDA_MINIMA).map(({ parte }) => parte), [50]);
  assert.deepEqual(at(RETENCAO_QUEDA_MINIMA - 0.001), []);
});

test('only the named number of the largest drops is shown, largest first', () => {
  const fixture = publishedNarrado();
  const cliffs = { 10: 0.03, 20: 0.04, 30: 0.05, 40: 0.06, 50: 0.07 };

  const { curvaDeRetencao } = registrarRetencao(fixture.dir, curveInput(curveWith(cliffs)));

  assert.equal(RETENCAO_QUEDAS_MAX, 3);
  assert.deepEqual(curvaDeRetencao.quedas.map(({ parte }) => parte), [50, 40, 30]);
});

test('parts that fall one after the other are one drop, from where it starts to where it ends', () => {
  const fixture = publishedNarrado();

  const { curvaDeRetencao } = registrarRetencao(fixture.dir, curveInput(curveWith({ 50: 0.04, 51: 0.04, 52: 0.04 })));

  assert.equal(curvaDeRetencao.quedas.length, 1);
  assert.deepEqual([dropOf({ curvaDeRetencao }).parte, dropOf({ curvaDeRetencao }).segundo, dropOf({ curvaDeRetencao }).ateSegundo], [50, 294, 312]);
  assert.equal(dropOf({ curvaDeRetencao }).queda, 0.126);
});

test('a curve with missing parts says which are missing and calculates no drop across them', () => {
  const fixture = publishedNarrado();
  const audiencia = without(curveWith({ 45: 0.12, 71: 0.08 }), [44, 45, 46]);

  const answer = registrarRetencao(fixture.dir, curveInput(audiencia));

  assert.equal(answer.recorded, true);
  assert.deepEqual(answer.curvaDeRetencao.faltam, [44, 45, 46]);
  assert.deepEqual(secondsOf(answer), [420]);
  assert.match(answer.message, /part 44, 45, 46/);
});

test('a published file whose length differs from the Entrega is told and no scene is named', () => {
  const fixture = publishedNarrado({ duracao: 600 });
  const differing = RETENCAO_DIFERENCA_DO_ARQUIVO_SEGUNDOS + 1;

  const answer = registrarRetencao(fixture.dir, curveInput(curveWith(LONG_CLIFFS), { duracaoPublicadaSeg: 600 - differing }));

  assert.deepEqual(answer.curvaDeRetencao.arquivoPublicado, { duracaoSeg: 600 - differing, entregaSeg: 600, igual: false });
  assert.equal(answer.curvaDeRetencao.motivoSemCena, 'comprimento-diferente');
  assert.equal(answer.curvaDeRetencao.quedas.length, 3);
  assert.ok(answer.curvaDeRetencao.quedas.every(({ cena }) => cena === null));
  assert.equal(dropOf(answer).segundo, Math.round((44 * (600 - differing)) / PARTS));
  assert.match(answer.message, /not the one the studio delivered/);
});

test('a published file that differs by no more than the named seconds is the Entrega\'s own', () => {
  const fixture = publishedNarrado({ duracao: 600 });

  const answer = registrarRetencao(fixture.dir, curveInput(curveWith(LONG_CLIFFS), { duracaoPublicadaSeg: 600 + RETENCAO_DIFERENCA_DO_ARQUIVO_SEGUNDOS }));

  assert.equal(answer.curvaDeRetencao.arquivoPublicado.igual, true);
  assert.equal(answer.curvaDeRetencao.motivoSemCena, null);
  assert.ok(answer.curvaDeRetencao.quedas.every(({ cena }) => cena !== null));
});

test('a Vídeo whose Narração is not locked has its drops in seconds and no scene', () => {
  const dir = canalAprovado(PROJETO);
  publishedVideo(dir, VIDEO);

  const answer = registrarRetencao(dir, curveInput(curveWith(LONG_CLIFFS)));

  assert.equal(answer.recorded, true);
  assert.equal(answer.curvaDeRetencao.motivoSemCena, 'narracao-not-locked');
  assert.deepEqual(answer.curvaDeRetencao.arquivoPublicado, { duracaoSeg: 600, entregaSeg: null, igual: null });
  assert.ok(answer.curvaDeRetencao.quedas.every(({ cena }) => cena === null));
});

test('a Vídeo with no Plano has its drops in seconds and no scene', () => {
  const fixture = publishedNarrado();
  fs.rmSync(path.join(fixture.video, 'plano.json'));

  const answer = registrarRetencao(fixture.dir, curveInput(curveWith(LONG_CLIFFS)));

  assert.equal(answer.curvaDeRetencao.motivoSemCena, 'no-plano');
  assert.ok(answer.curvaDeRetencao.quedas.every(({ cena }) => cena === null));
});

test('the comparison with videos of a similar length is kept with the curve as YouTube gave it', () => {
  const fixture = publishedNarrado();
  const relativa = constantCurve(0.7);
  relativa[44] = 0.2;

  const answer = registrarRetencao(fixture.dir, curveInput(curveWith(LONG_CLIFFS), { relativa: without(relativa, [10]) }));

  assert.equal(dropOf(answer).relativa, 0.2);
  assert.deepEqual(answer.curvaDeRetencao.comparacao, { relativaMedia: 0.695, partes: 99 });
  assert.deepEqual(answer.curvaDeRetencao.calculadoPeloEstudio, ['abertura', 'quedas', 'comparacao']);
});

test('the curve and its drops stay with the Vídeo and the history returns the summary only', () => {
  const fixture = publishedNarrado();
  const audiencia = curveWith(LONG_CLIFFS);
  assert.equal(historyEntry(fixture.dir).curvaDeRetencao, null);

  const answer = registrarRetencao(fixture.dir, curveInput(audiencia));

  const stored = JSON.parse(fs.readFileSync(curveFile(fixture), 'utf8'));
  assert.deepEqual(stored.audiencia, audiencia);
  assert.equal(stored.relativa.length, PARTS);
  assert.deepEqual(stored.quedas, answer.curvaDeRetencao.quedas);
  const summary = historyEntry(fixture.dir).curvaDeRetencao;
  assert.deepEqual(summary, answer.curvaDeRetencao);
  assert.equal('audiencia' in summary, false);
  assert.equal(summary.lidaEm, READ_AT);
  assert.deepEqual(run('estado', fixture.dir).out.errors, []);
});

test('the history of a Short carries its own summary', () => {
  const fixture = publishedNarrado({ duracao: 50, seconds: 5, short: true });

  registrarRetencao(fixture.dir, curveInput(curveWith({ 31: 0.1 }), { duracaoPublicadaSeg: 50 }));

  assert.equal(historyEntry(fixture.dir).curvaDeRetencao.quedas[0].segundo, 15);
});

test('a Vídeo with too few views is recorded as such and tried again after the named days', () => {
  const fixture = publishedNarrado();
  const triedAt = '2026-12-10T12:00:00.000Z';
  const checkAt = (days) => runWithEnv({ ESTUDIO_NOW: new Date(Date.parse(triedAt) + days * 86400000).toISOString() }, 'conferir-leituras', fixture.dir).out.curvas;

  const answer = registrarRetencao(fixture.dir, { poucasVisualizacoes: true, em: triedAt });

  assert.equal(answer.recorded, true);
  assert.equal(answer.curvaDeRetencao.situacao, 'poucas-visualizacoes');
  assert.equal(answer.curvaDeRetencao.tentarDeNovoApos, '2026-12-17T12:00:00.000Z');
  assert.match(answer.message, /not available yet/);
  assert.equal(historyEntry(fixture.dir).curvaDeRetencao.situacao, 'poucas-visualizacoes');
  assert.deepEqual(checkAt(RETENCAO_NOVA_TENTATIVA_DIAS - 1), []);
  assert.deepEqual(checkAt(RETENCAO_NOVA_TENTATIVA_DIAS), [{
    projeto: PROJETO, video: VIDEO, motivo: 'poucas-visualizacoes', desde: triedAt,
  }]);
});

test('a curve read after the few views takes the Vídeo off the list of the ones to read again', () => {
  const fixture = publishedNarrado();
  registrarRetencao(fixture.dir, { poucasVisualizacoes: true, em: '2026-12-10T12:00:00.000Z' });

  registrarRetencao(fixture.dir, curveInput(curveWith(LONG_CLIFFS), { em: '2026-12-20T12:00:00.000Z' }));

  assert.equal(historyEntry(fixture.dir).curvaDeRetencao.situacao, 'lida');
  assert.deepEqual(runWithEnv({ ESTUDIO_NOW: '2026-12-21T12:00:00.000Z' }, 'conferir-leituras', fixture.dir).out.curvas, []);
});

test('a curve read 30 days ago is listed to be read again, and one read less than 30 days ago is not', () => {
  const fixture = publishedNarrado();
  registrarRetencao(fixture.dir, curveInput(curveWith(LONG_CLIFFS), { em: '2026-11-01T12:00:00.000Z' }));
  const check = (now) => runWithEnv({ ESTUDIO_NOW: now }, 'conferir-leituras', fixture.dir).out.curvas;

  assert.deepEqual(check('2026-12-01T12:00:00.000Z'), [{
    projeto: PROJETO, video: VIDEO, motivo: 'a-conferir', desde: '2026-11-01T12:00:00.000Z',
  }]);
  assert.deepEqual(check('2026-11-30T12:00:00.000Z'), []);
});

const READ_NUMBERS = { visualizacoes7dias: 1240, fonte: 'lida', em: READ_AT };
const curvesToRead = (dir, now = '2026-12-30T12:00:00.000Z') => runWithEnv({ ESTUDIO_NOW: now }, 'conferir-leituras', dir).out.curvas;

test('a Vídeo whose numbers were read from YouTube and that has no curve is listed to have its curve read, and recording it takes it off', () => {
  const fixture = publishedNarrado();
  assert.equal(run('registrar-desempenho', fixture.dir, PROJETO, VIDEO, json(READ_NUMBERS)).out.recorded, true);

  assert.deepEqual(curvesToRead(fixture.dir), [{
    projeto: PROJETO, video: VIDEO, motivo: 'sem-curva', desde: null,
  }]);
  registrarRetencao(fixture.dir, curveInput(curveWith(LONG_CLIFFS), { em: '2026-12-29T12:00:00.000Z' }));
  assert.deepEqual(curvesToRead(fixture.dir), []);
});

test('a Vídeo with only pasted numbers, a Vídeo with no numbers and a Vídeo of a Gravado Projeto are not listed for a curve', () => {
  const pasted = publishedNarrado();
  assert.equal(run('registrar-desempenho', pasted.dir, PROJETO, VIDEO, json({ visualizacoes7dias: 900 })).out.recorded, true);
  const recorded = gravadoComVideo('Dica rápida', 'Entregue');
  assert.equal(run('publicar', recorded, 'Minha Empresa', 'Dica rápida', json({ url: URL_DO_VIDEO })).out.published, true);
  assert.equal(run('registrar-desempenho', recorded, 'Minha Empresa', 'Dica rápida', json(READ_NUMBERS)).out.recorded, true);

  assert.deepEqual(curvesToRead(pasted.dir), []);
  assert.deepEqual(curvesToRead(publishedNarrado().dir), []);
  assert.deepEqual(curvesToRead(recorded), []);
});

test('esquecer-leituras deletes the curve with the numbers that were read and says so', () => {
  const fixture = publishedNarrado();
  registrarRetencao(fixture.dir, curveInput(curveWith(LONG_CLIFFS)));

  const answer = run('esquecer-leituras', fixture.dir).out;

  assert.equal(answer.forgotten, true);
  assert.equal(answer.curvas, 1);
  assert.deepEqual(answer.videos, [{ projeto: PROJETO, video: VIDEO, campos: [], curva: true }]);
  assert.equal(fs.existsSync(curveFile(fixture)), false);
  assert.equal(historyEntry(fixture.dir).curvaDeRetencao, null);
});

test('esquecer-leituras limited to one Vídeo leaves the curve of another', () => {
  const fixture = publishedNarrado();
  registrarRetencao(fixture.dir, curveInput(curveWith(LONG_CLIFFS)));
  publishedVideo(fixture.dir, 'Herculano');

  const answer = run('esquecer-leituras', fixture.dir, json({ projeto: PROJETO, video: 'Herculano' })).out;

  assert.deepEqual(answer.videos, []);
  assert.equal(fs.existsSync(curveFile(fixture)), true);
});

test('a Vídeo that was not published has no curve to record', () => {
  const dir = canalAprovado(PROJETO);
  assert.equal(run('novo-video', dir, PROJETO, VIDEO).out.created, true);

  const answer = registrarRetencao(dir, curveInput(curveWith(LONG_CLIFFS)));

  assert.equal(answer.recorded, false);
  assert.equal(answer.reason, 'not-published');
});

test('a Vídeo of a Gravado Projeto is refused: the curve is read for Narrado Vídeos', () => {
  const dir = gravadoComVideo('Dica rápida', 'Entregue');
  assert.equal(run('publicar', dir, 'Minha Empresa', 'Dica rápida', json({ url: URL_DO_VIDEO })).out.published, true);

  const answer = run('registrar-retencao', dir, 'Minha Empresa', 'Dica rápida', json(curveInput(constantCurve(0.5)))).out;

  assert.equal(answer.recorded, false);
  assert.equal(answer.reason, 'not-narrado');
});

test('an unknown Vídeo and an unknown Projeto are refused', () => {
  const dir = canalAprovado(PROJETO);

  assert.equal(run('registrar-retencao', dir, PROJETO, 'Vesúvio', json(curveInput(constantCurve(0.5)))).out.reason, 'unknown-video');
  assert.equal(run('registrar-retencao', dir, 'Outro canal', VIDEO, json(curveInput(constantCurve(0.5)))).out.reason, 'unknown-projeto');
});

const INVALID_INPUTS = [
  ['text that is not JSON', 'não é json'],
  ['a list instead of an object', json([1, 2])],
  ['a field it does not know', json({ ...curveInput(constantCurve(0.5)), cena: 1 })],
  ['a curve of 99 parts', json(curveInput(constantCurve(0.5).slice(1)))],
  ['a part that is not a number', json(curveInput(constantCurve(0.5).map((value, index) => (index === 3 ? 'meio' : value))))],
  ['a negative part', json(curveInput(constantCurve(0.5).map((value, index) => (index === 3 ? -0.1 : value))))],
  ['a comparison above 1', json(curveInput(constantCurve(0.5), { relativa: constantCurve(1.2) }))],
  ['a comparison of 99 parts', json(curveInput(constantCurve(0.5), { relativa: constantCurve(0.6).slice(1) }))],
  ['no published length', json({ audiencia: constantCurve(0.5), relativa: constantCurve(0.6) })],
  ['a published length of 0', json(curveInput(constantCurve(0.5), { duracaoPublicadaSeg: 0 }))],
  ['a date that is not a date', json(curveInput(constantCurve(0.5), { em: 'ontem' }))],
  ['too few views that is not true', json({ poucasVisualizacoes: false })],
  ['too few views with a curve', json({ poucasVisualizacoes: true, audiencia: constantCurve(0.5) })],
  ['nothing', json({})],
];

for (const [name, input] of INVALID_INPUTS) {
  test(`${name} is refused and records nothing`, () => {
    const fixture = publishedNarrado();

    const answer = run('registrar-retencao', fixture.dir, PROJETO, VIDEO, input).out;

    assert.equal(answer.recorded, false);
    assert.equal(answer.reason, 'invalid-input');
    assert.ok(answer.message.length > 0);
    assert.equal(fs.existsSync(curveFile(fixture)), false);
  });
}

test('a damaged curve file reads as no curve and does not stop the history', () => {
  const fixture = publishedNarrado();
  fs.writeFileSync(curveFile(fixture), '{"situacao": "lida"}');

  assert.equal(historyEntry(fixture.dir).curvaDeRetencao, null);
  assert.deepEqual(runWithEnv({ ESTUDIO_NOW: '2027-06-01' }, 'conferir-leituras', fixture.dir).out.curvas, []);
});

test('every limit of the retention curve lives with the other limits of the spec', () => {
  const limits = pluginText('scripts', 'lib', 'limites.mjs');

  for (const line of [
    'RETENCAO_QUEDAS_MAX = 3;', 'RETENCAO_QUEDA_MINIMA = 0.02;', 'RETENCAO_ABERTURA_SEGUNDOS = 30;', 'RETENCAO_ABERTURA_FRACAO = 0.1;',
    'RETENCAO_DIFERENCA_DO_ARQUIVO_SEGUNDOS = 1;', 'RETENCAO_NOVA_TENTATIVA_DIAS = 7;',
  ]) assert.ok(limits.includes(line), line);
});

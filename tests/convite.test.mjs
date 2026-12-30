import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { firstMinuteOf } from '../plugin/estudio/scripts/lib/previa.mjs';
import { soundsOfVideo } from '../plugin/estudio/scripts/lib/sons.mjs';
import {
  PROJETO, VIDEO, changePlano, inVideo,
} from './support/construcao.mjs';
import {
  LASTS, SECONDS, WINDOW, longVideoWithScript, wordAt, writeFraming,
} from './support/convite.mjs';
import { cleanup, run } from './support/narrado.mjs';
import { needsFfmpeg, tools } from './support/tools.mjs';

after(cleanup);

const CLICK_AT = 2.2;
const BOTH_SIDES = ['esquerda', 'direita'];

const momentsOf = ({ dir }) => run('momentos-do-convite', dir, PROJETO, VIDEO).out;
const conviteAt = (second, more = {}) => ({ convite: { gatilho: wordAt(second), ...more } });
const partsOf = ({ dir }) => run('partes-do-render', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe).out;
const mix = ({ dir }) => {
  const mixed = run('mixar-audio', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe).out;
  assert.equal(mixed.mixed, true, JSON.stringify(mixed));
  return mixed;
};

test('the moments of the Convite are the sentences of the middle of the Vídeo that fall wholly on calm pictures', () => {
  const answer = momentsOf(longVideoWithScript());
  assert.deepEqual([answer.answered, answer.leva, answer.duracaoSeg, answer.janela, answer.convite], [true, true, LASTS, WINDOW, null]);
  assert.deepEqual(answer.momentos.map(({ inicio, fim, cena }) => [inicio, fim, cena]), [[100, 105.5, 11], [130, 135.5, 14], [150, 155.5, 16]]);
  assert.deepEqual(answer.momentos.map(({ cenas }) => cenas), [[11], [14], [16]]);
  const [first, second] = answer.momentos;
  assert.deepEqual(first.lados, BOTH_SIDES);
  assert.deepEqual([first.gatilho, first.relogio, first.abreCapitulo], [wordAt(100), '1:40', true]);
  assert.equal(second.abreCapitulo, undefined);
  assert.equal(first.fala, Array.from({ length: LASTS * 2 }, (_, index) => `palavra${200 + index}`).join(' '));
});

test('with a script that is not the one narrated, the pauses of the voice say where a sentence starts', () => {
  const fixture = longVideoWithScript();
  fs.writeFileSync(inVideo(fixture.video, 'roteiro.md'), 'Outro roteiro.\n');
  assert.deepEqual(momentsOf(fixture).momentos, []);
  const file = inVideo(fixture.video, 'transcricao/palavras.json');
  const paused = JSON.parse(fs.readFileSync(file, 'utf8')).map((word, index) => (index === 263 ? { ...word, e: word.e - 0.2 } : word));
  fs.writeFileSync(file, JSON.stringify(paused));
  assert.deepEqual(momentsOf(fixture).momentos.map(({ gatilho }) => gatilho), [wordAt(132)]);
});

test('a Vídeo too short, a vertical one and a channel that turned it off take no Convite, and refuse one', () => {
  const left = (options) => {
    const fixture = longVideoWithScript({ ...options, framing: conviteAt(80) });
    const { leva, motivo, momentos } = momentsOf(fixture);
    return { fixture, answer: [leva, motivo, momentos] };
  };
  assert.deepEqual(left({ duracao: 170 }).answer, [false, 'too-short', undefined]);
  assert.deepEqual(left({ kit: { formato: '9:16', entregaveis: { formatos: ['9:16'] } } }).answer, [false, 'not-16x9', undefined]);
  const { fixture, answer } = left({ kit: { canal: { convite: false } } });
  assert.deepEqual(answer, [false, 'kit-off', undefined]);
  assert.deepEqual(soundsOfVideo(fixture.video).sons, []);
});

test('a Short takes none however long it is, though its Kit says 16:9 as the one of its long Vídeo', () => {
  const fixture = longVideoWithScript({ framing: conviteAt(100) });
  const document = inVideo(fixture.video, 'video.md');
  fs.writeFileSync(document, fs.readFileSync(document, 'utf8').replace(/^---\r?\n/, '---\nvideoLongo: O longo\n'));
  const { leva, motivo } = momentsOf(fixture);
  assert.deepEqual([leva, motivo], [false, 'short']);
  assert.deepEqual(soundsOfVideo(fixture.video).sons, []);
});

test('the shots that go on with a collage keep the mood of the one that opens it, and a dark shot is not calm', () => {
  const fixture = longVideoWithScript();
  const starts = () => momentsOf(fixture).momentos.map(({ inicio }) => inicio);
  changePlano(fixture, ({ cenas }) => { [10, 11].forEach((index) => { cenas[index].tratamento = 'colagem'; }); });
  writeFraming(fixture, { cenas: {} });
  assert.deepEqual(starts(), [100, 105, 110, 130, 150]);
  writeFraming(fixture, { cenas: { 11: { clima: 'impacto' }, 14: { tom: 'sombrio' } } });
  assert.deepEqual(starts(), [150]);
  writeFraming(fixture, { cenas: {}, tom: 'sombrio' });
  assert.deepEqual(starts(), [100, 105, 110, 130, 150], 'a whole Vídeo in the dark look still has its calm');
});

test('a Convite that runs over a cut names every shot it covers', () => {
  const fixture = longVideoWithScript({ framing: { cenas: {}, ...conviteAt(105) } });
  const { convite, problema } = momentsOf(fixture);
  assert.deepEqual([convite.cena, convite.cenas, problema], [11, [11, 12], undefined]);
});

test('the side of a mark that is up while the Convite lasts is not free', () => {
  const texto = { tipo: 'texto', em: [22, 75], texto: 'Barragem de Fundão' };
  const seta = { tipo: 'seta', de: [60, 40], ate: [80, 70] };
  const circulo = { tipo: 'circulo', em: [50, 80], raio: 16 };
  const fixture = longVideoWithScript();
  const freeWith = (marcas) => {
    writeFraming(fixture, { cenas: { 11: { marcas } } });
    return momentsOf(fixture).momentos.find(({ inicio }) => inicio === 100)?.lados;
  };
  const said = (mark, second) => ({ ...mark, gatilho: wordAt(second) });
  assert.deepEqual(freeWith([said(texto, 102)]), ['direita']);
  assert.deepEqual(freeWith([said(seta, 102)]), ['esquerda']);
  assert.deepEqual(freeWith([said(texto, 106)]), BOTH_SIDES, 'a mark that comes after it left');
  assert.deepEqual(freeWith([said({ ...texto, em: [22, 20] }, 102)]), BOTH_SIDES, 'a mark at the top');
  assert.equal(freeWith([said(circulo, 102)]), undefined, 'a mark across both sides');
  changePlano(fixture, ({ cenas }) => { cenas[10].tratamento = 'colagem'; });
  assert.deepEqual(freeWith([said(circulo, 102)]), BOTH_SIDES, 'a mark on the paper of a collage, whose place on screen the studio does not know');
  changePlano(fixture, ({ cenas }) => { delete cenas[10].tratamento; });
  writeFraming(fixture, { cenas: { 11: { marcas: [said(texto, 102)] } }, ...conviteAt(100) });
  assert.match(momentsOf(fixture).problema, /would cover a mark on the esquerda: write lado "direita"/);
});

test('a Convite the studio cannot draw where it was asked says why', () => {
  const fixture = longVideoWithScript();
  const problemOf = (convite) => {
    writeFraming(fixture, { convite });
    return momentsOf(fixture).problema;
  };
  assert.equal(problemOf({ gatilho: wordAt(100), lado: 'direita' }), undefined);
  assert.match(problemOf({ gatilho: wordAt(100), texto: 'Curta' }), /texto is not a field of the convite/);
  assert.match(problemOf({ gatilho: wordAt(100), lado: 'centro' }), /lado must be one of: esquerda, direita/);
  assert.match(problemOf({}), /needs a gatilho/);
  assert.match(problemOf(true), /must be \{gatilho, lado\}, or false/);
  assert.match(problemOf(null), /must be \{gatilho, lado\}, or false/);
  assert.equal(problemOf(false), undefined);
  assert.match(problemOf({ gatilho: { indice: 200, palavra: 'outra' } }), /gatilho word 200 is "palavra200"/);
  assert.match(problemOf({ gatilho: wordAt(99) }), /runs from 99 to 104.5 s: the whole of it must be between 100 and 160 s/);
  assert.match(problemOf({ gatilho: wordAt(155) }), /runs from 155 to 160.5 s/);
  assert.match(problemOf({ gatilho: wordAt(115) }), /would cover shot 12, whose clima is "tensao"/);
  assert.match(problemOf({ gatilho: wordAt(126) }), /would cover shot 13, which is there to be felt/);
  assert.match(problemOf({ gatilho: wordAt(135) }), /would cover shot 15, a card/);
});

test('the pointer clicks once, on the subscription, and a silent channel stays silent', () => {
  const fixture = longVideoWithScript({ framing: conviteAt(130) });
  assert.deepEqual(soundsOfVideo(fixture.video).sons, [{ cena: 14, som: 'tecla', segundo: 130 + CLICK_AT }]);
  const silent = longVideoWithScript({ framing: conviteAt(130), kit: { som: { efeitos: 'nenhum' } } });
  assert.deepEqual(soundsOfVideo(silent.video).sons, []);
});

test('the preview of the first minute does not change with the Convite', () => {
  const fixture = longVideoWithScript();
  const before = firstMinuteOf(fixture.dir, fixture.video).resumo;
  writeFraming(fixture, conviteAt(130));
  assert.equal(firstMinuteOf(fixture.dir, fixture.video).resumo, before);
  writeFraming(fixture, { textura: { grao: 0.2 } });
  assert.notEqual(firstMinuteOf(fixture.dir, fixture.video).resumo, before);
});

test('a long Vídeo is not rendered without its Convite, unless she wants none or nothing in it is calm', needsFfmpeg, () => {
  const fixture = longVideoWithScript();
  mix(fixture);
  const missing = partsOf(fixture);
  assert.deepEqual([missing.planned, missing.reason, missing.janela], [false, 'missing-convite', WINDOW], JSON.stringify(missing));
  for (const way of ['construcao/enquadramento.json', '"convite": {"gatilho"', '"convite": false', 'mix the audio again']) assert.ok(missing.message.includes(way), missing.message);

  const withoutIt = (because) => {
    const { planned, convite, semConvite, ...answer } = partsOf(fixture);
    assert.deepEqual([planned, convite, semConvite], [true, undefined, because], JSON.stringify(answer));
  };
  writeFraming(fixture, { convite: false });
  withoutIt(undefined);
  const calm = fs.readFileSync(inVideo(fixture.video, 'plano.json'));
  writeFraming(fixture, {});
  changePlano(fixture, (plano) => {
    plano.cenas.filter(({ inicio, tipo }) => tipo === 'ia' && inicio >= SECONDS / 2).forEach((cena) => { cena.funcao = 'sentir'; });
  });
  withoutIt('no-moment');
  fs.writeFileSync(inVideo(fixture.video, 'plano.json'), calm);

  writeFraming(fixture, conviteAt(135));
  const invalid = partsOf(fixture);
  assert.equal(invalid.reason, 'invalid-enquadramento');
  assert.deepEqual(invalid.problemas.map(({ cena }) => cena), [null]);
  assert.match(invalid.problemas[0].problema, /^convite would cover shot 15/);

  writeFraming(fixture, conviteAt(130));
  assert.equal(partsOf(fixture).reason, 'stale-mix');
  assert.equal(mix(fixture).sons.tocados, 1);
  const planned = partsOf(fixture);
  assert.equal(planned.planned, true, JSON.stringify(planned));
  assert.deepEqual(planned.convite, { cena: 14, cenas: [14], inicio: 130, fim: 130 + LASTS });
});

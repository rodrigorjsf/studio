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

const CLICKS_AT = [1.2, 2.2, 3.2];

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
  const [first, second] = answer.momentos;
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

test('a Short length, a vertical Vídeo and a channel that turned it off take no Convite, and refuse one', () => {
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
  assert.match(problemOf({ gatilho: { indice: 200, palavra: 'outra' } }), /gatilho word 200 is "palavra200"/);
  assert.match(problemOf({ gatilho: wordAt(99) }), /runs from 99 to 104.5 s: the whole of it must be between 100 and 160 s/);
  assert.match(problemOf({ gatilho: wordAt(155) }), /runs from 155 to 160.5 s/);
  assert.match(problemOf({ gatilho: wordAt(115) }), /would cover shot 12, whose clima is "tensao"/);
  assert.match(problemOf({ gatilho: wordAt(126) }), /would cover shot 13, which is there to be felt/);
  assert.match(problemOf({ gatilho: wordAt(135) }), /would cover shot 15, a card/);
});

test('the pointer clicks three times, as loud as the Kit asks, and a silent channel stays silent', () => {
  const fixture = longVideoWithScript({ framing: conviteAt(130) });
  assert.deepEqual(soundsOfVideo(fixture.video).sons, CLICKS_AT.map((at) => ({ cena: 14, som: 'tecla', segundo: 130 + at })));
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

  const withoutIt = () => {
    const { planned, convite, ...answer } = partsOf(fixture);
    assert.deepEqual([planned, convite], [true, undefined], JSON.stringify(answer));
  };
  writeFraming(fixture, { convite: false });
  withoutIt();
  const calm = fs.readFileSync(inVideo(fixture.video, 'plano.json'));
  writeFraming(fixture, {});
  changePlano(fixture, (plano) => {
    plano.cenas.filter(({ inicio, tipo }) => tipo === 'ia' && inicio >= SECONDS / 2).forEach((cena) => { cena.funcao = 'sentir'; });
  });
  withoutIt();
  fs.writeFileSync(inVideo(fixture.video, 'plano.json'), calm);

  writeFraming(fixture, conviteAt(135));
  const invalid = partsOf(fixture);
  assert.equal(invalid.reason, 'invalid-enquadramento');
  assert.deepEqual(invalid.problemas.map(({ cena }) => cena), [null]);
  assert.match(invalid.problemas[0].problema, /^convite would cover shot 15/);

  writeFraming(fixture, conviteAt(130));
  assert.equal(partsOf(fixture).reason, 'stale-mix');
  assert.equal(mix(fixture).sons.tocados, CLICKS_AT.length);
  const planned = partsOf(fixture);
  assert.equal(planned.planned, true, JSON.stringify(planned));
  assert.deepEqual(planned.convite, { cena: 14, inicio: 130, fim: 130 + LASTS });
});

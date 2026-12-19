import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import { URL_DO_VIDEO, gravadoComVideo, json } from './support/publicado.mjs';
import {
  FIRST_DAY, PROJETO, dayAt, daysFrom, historyEntry, publishedNarrado, reachInput, registrarAlcance, registrarMudanca,
} from './support/alcance.mjs';

after(cleanup);

const changesFile = (fixture) => path.join(fixture.video, 'mudancas-de-embalagem.json');
const WEEK = [[1000, 4], [1000, 4], [1000, 4], [1000, 4], [500, 6], [500, 6], [500, 6], [500, 6]];

function withWeek(change = {}) {
  const fixture = publishedNarrado();
  registrarAlcance(fixture.dir, reachInput(daysFrom(dayAt(1), WEEK), { ate: dayAt(8), ...change }));
  return fixture;
}

test('the date she changed a title is recorded with the Vídeo and the history lists it', () => {
  const fixture = publishedNarrado();

  const answer = registrarMudanca(fixture.dir, { mudou: 'titulo', em: dayAt(5) });

  assert.equal(answer.recorded, true);
  assert.deepEqual(answer.mudancas, [{ mudou: 'titulo', em: dayAt(5) }]);
  assert.deepEqual(historyEntry(fixture.dir).mudancas, [{ mudou: 'titulo', em: dayAt(5) }]);
});

test('a Vídeo with no change recorded has an empty list of changes', () => {
  assert.deepEqual(historyEntry(publishedNarrado().dir).mudancas, []);
});

test('a change of a thumbnail and one of a title are kept apart, oldest day first', () => {
  const fixture = publishedNarrado();
  registrarMudanca(fixture.dir, { mudou: 'miniatura', em: dayAt(9) });

  const { mudancas } = registrarMudanca(fixture.dir, { mudou: 'titulo', em: dayAt(5) });

  assert.deepEqual(mudancas, [{ mudou: 'titulo', em: dayAt(5) }, { mudou: 'miniatura', em: dayAt(9) }]);
});

test('the same change recorded twice stays one', () => {
  const fixture = publishedNarrado();
  registrarMudanca(fixture.dir, { mudou: 'titulo', em: dayAt(5) });

  const { mudancas } = registrarMudanca(fixture.dir, { mudou: 'titulo', em: dayAt(5) });

  assert.equal(mudancas.length, 1);
});

test('a change recorded by mistake is taken back by naming it with remover', () => {
  const fixture = publishedNarrado();
  registrarMudanca(fixture.dir, { mudou: 'titulo', em: dayAt(5) });
  registrarMudanca(fixture.dir, { mudou: 'miniatura', em: dayAt(6) });

  const answer = registrarMudanca(fixture.dir, { mudou: 'titulo', em: dayAt(5), remover: true });

  assert.deepEqual(answer.mudancas, [{ mudou: 'miniatura', em: dayAt(6) }]);
  assert.deepEqual(historyEntry(fixture.dir).mudancas, [{ mudou: 'miniatura', em: dayAt(6) }]);
});

test('taking back a change that was never recorded refuses and changes nothing', () => {
  const fixture = publishedNarrado();

  const answer = registrarMudanca(fixture.dir, { mudou: 'titulo', em: dayAt(5), remover: true });

  assert.equal(answer.recorded, false);
  assert.equal(answer.reason, 'unknown-change');
  assert.equal(fs.existsSync(changesFile(fixture)), false);
});

test('the days before and the days after the change are shown apart, the day of the change in neither, each with its impressions and its weighted rate', () => {
  const fixture = withWeek();
  registrarMudanca(fixture.dir, { mudou: 'miniatura', em: dayAt(5) });

  const [comparison] = historyEntry(fixture.dir).alcance.antesEDepois;

  assert.equal(comparison.mudou, 'miniatura');
  assert.equal(comparison.em, dayAt(5));
  assert.deepEqual(comparison.antes, {
    de: FIRST_DAY, ate: dayAt(4), dias: 4, impressoes: 4000, ctrPonderado: 4, faltam: [dayAt(0)],
  });
  assert.deepEqual(comparison.diaDaMudanca, { dia: dayAt(5), impressoes: 500, ctr: 6 });
  assert.deepEqual(comparison.depois, {
    de: dayAt(6), ate: dayAt(8), dias: 3, impressoes: 1500, ctrPonderado: 6, faltam: [],
  });
});

test('the comparison says nothing about the cause: it carries no verdict and says so in words', () => {
  const fixture = withWeek();
  registrarMudanca(fixture.dir, { mudou: 'titulo', em: dayAt(5) });

  const [comparison] = historyEntry(fixture.dir).alcance.antesEDepois;

  assert.deepEqual(Object.keys(comparison).sort(), ['antes', 'aviso', 'depois', 'diaDaMudanca', 'em', 'mudou']);
  assert.match(comparison.aviso, /Nothing here says the change caused any difference/);
});

test('the days of a window that have no report are listed as missing and add nothing to its impressions', () => {
  const fixture = publishedNarrado();
  const dias = [
    { dia: dayAt(1), impressoes: 1000, ctr: 4 },
    { dia: dayAt(3), impressoes: 1000, ctr: 4 },
    { dia: dayAt(7), impressoes: 400, ctr: 8 },
  ];
  registrarAlcance(fixture.dir, reachInput(dias, { ate: dayAt(8) }));
  registrarMudanca(fixture.dir, { mudou: 'titulo', em: dayAt(5) });

  const [{ antes, depois, diaDaMudanca }] = historyEntry(fixture.dir).alcance.antesEDepois;

  assert.deepEqual(antes.faltam, [dayAt(0), dayAt(2), dayAt(4)]);
  assert.equal(antes.dias, 2);
  assert.equal(antes.impressoes, 2000);
  assert.deepEqual(depois.faltam, [dayAt(6), dayAt(8)]);
  assert.equal(depois.impressoes, 400);
  assert.equal(diaDaMudanca, null);
});

test('a window with no day at all holds no impressions and no rate, never zero', () => {
  const fixture = withWeek();
  registrarMudanca(fixture.dir, { mudou: 'titulo', em: dayAt(0) });

  const [{ antes }] = historyEntry(fixture.dir).alcance.antesEDepois;

  assert.deepEqual(antes, {
    de: null, ate: null, dias: 0, impressoes: null, ctrPonderado: null, faltam: [],
  });
});

test('with two changes each one is compared over the days up to its neighbour, so a later change is not in an earlier one\'s window', () => {
  const fixture = withWeek();
  registrarMudanca(fixture.dir, { mudou: 'titulo', em: dayAt(3) });
  registrarMudanca(fixture.dir, { mudou: 'miniatura', em: dayAt(6) });

  const [first, second] = historyEntry(fixture.dir).alcance.antesEDepois;

  assert.deepEqual([first.antes.de, first.antes.ate, first.depois.de, first.depois.ate], [FIRST_DAY, dayAt(2), dayAt(4), dayAt(5)]);
  assert.deepEqual([second.antes.de, second.antes.ate, second.depois.de, second.depois.ate], [dayAt(4), dayAt(5), dayAt(7), dayAt(8)]);
});

test('a change on the same day as another is compared over the same days', () => {
  const fixture = withWeek();
  registrarMudanca(fixture.dir, { mudou: 'titulo', em: dayAt(5) });
  registrarMudanca(fixture.dir, { mudou: 'miniatura', em: dayAt(5) });

  const [first, second] = historyEntry(fixture.dir).alcance.antesEDepois;

  assert.deepEqual(first.antes, second.antes);
  assert.deepEqual(first.depois, second.depois);
});

test('a Vídeo with a change and no report has the change and no comparison', () => {
  const fixture = publishedNarrado();
  registrarMudanca(fixture.dir, { mudou: 'titulo', em: dayAt(5) });

  const entry = historyEntry(fixture.dir);

  assert.equal(entry.alcance, null);
  assert.equal(entry.mudancas.length, 1);
});

test('forgetting what was read from YouTube keeps the dates she typed', () => {
  const fixture = withWeek();
  registrarMudanca(fixture.dir, { mudou: 'titulo', em: dayAt(5) });

  run('esquecer-leituras', fixture.dir);
  const entry = historyEntry(fixture.dir);

  assert.equal(entry.alcance, null);
  assert.deepEqual(entry.mudancas, [{ mudou: 'titulo', em: dayAt(5) }]);
});

test('reading the daily numbers again keeps the dates she typed and compares them with the new days', () => {
  const fixture = withWeek();
  registrarMudanca(fixture.dir, { mudou: 'titulo', em: dayAt(5) });

  registrarAlcance(fixture.dir, reachInput([{ dia: dayAt(9), impressoes: 700, ctr: 7 }], { ate: dayAt(9) }));
  const [{ depois }] = historyEntry(fixture.dir).alcance.antesEDepois;

  assert.equal(depois.ate, dayAt(9));
  assert.equal(depois.dias, 4);
});

test('a change is refused as invalid input when its kind is neither a title nor a thumbnail, its day is not a day or a field is not accepted', () => {
  const fixture = publishedNarrado();
  const refusals = [
    { mudou: 'descricao', em: dayAt(5) },
    { mudou: 'titulo', em: '5 de dezembro' },
    { mudou: 'titulo', em: '2026-02-30' },
    { mudou: 'titulo' },
    { em: dayAt(5) },
    { mudou: 'titulo', em: dayAt(5), remover: 'sim' },
    { mudou: 'titulo', em: dayAt(5), efeito: 'melhorou' },
  ];

  for (const input of refusals) {
    const answer = registrarMudanca(fixture.dir, input);
    assert.equal(answer.recorded, false, JSON.stringify(input));
    assert.equal(answer.reason, 'invalid-input', JSON.stringify(input));
  }
  assert.equal(fs.existsSync(changesFile(fixture)), false);
});

test('a change is refused for a Vídeo that was not published, one that does not exist and one of a Projeto that is not narrated', () => {
  const fixture = publishedNarrado();
  const doc = path.join(fixture.video, 'video.md');
  fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace(/^url: .*\n/m, ''));
  const unpublished = registrarMudanca(fixture.dir, { mudou: 'titulo', em: dayAt(5) });
  const unknown = run('registrar-mudanca', fixture.dir, PROJETO, 'Não existe', json({ mudou: 'titulo', em: dayAt(5) })).out;
  const dir = gravadoComVideo('Dica rápida', 'Entregue');
  run('publicar', dir, 'Minha Empresa', 'Dica rápida', json({ url: URL_DO_VIDEO, publicadoEm: '2026-12-01' }));
  const gravado = run('registrar-mudanca', dir, 'Minha Empresa', 'Dica rápida', json({ mudou: 'titulo', em: dayAt(5) })).out;

  assert.equal(unpublished.reason, 'not-published');
  assert.equal(unknown.reason, 'unknown-video');
  assert.equal(gravado.reason, 'not-narrado');
  assert.equal(fs.existsSync(changesFile(fixture)), false);
});

test('the answer to a recorded change says the days are shown side by side and no cause is claimed', () => {
  const fixture = publishedNarrado();

  const { message } = registrarMudanca(fixture.dir, { mudou: 'titulo', em: dayAt(5) });

  assert.match(message, /side by side/);
  assert.match(message, /no cause/i);
});

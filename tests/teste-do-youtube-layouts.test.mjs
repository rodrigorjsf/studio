import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { VIDEOS_MEDIDOS_PARA_PESAR } from '../plugin/estudio/scripts/lib/limites.mjs';
import { cleanup } from './support/narrado.mjs';
import {
  gravadoComVideo, historyOf, json, publishedVideo,
} from './support/publicado.mjs';
import {
  NOW, THREE_LAYOUTS, addThumbnails, markAsShortOf, publishedWithThumbnails, registerTest, styledChannel, videoFolder,
} from './support/teste-do-youtube.mjs';

after(cleanup);

const row = (layout, testes, vitorias, semVencedor, podemPesar = false) => ({
  layout, testes, vitorias, semVencedor, podemPesar,
});

const layoutsOf = (dir) => historyOf(dir).layouts;

function testedVideo(dir, video, layouts, answer) {
  publishedWithThumbnails(dir, video, layouts);
  assert.equal(registerTest(dir, video, { teste: 'miniatura', ...answer }).recorded, true);
}

function channelWithFourTests() {
  const dir = styledChannel();
  testedVideo(dir, 'V1', ['colagem', 'mapa', 'documento'], { vencedor: 2 });
  testedVideo(dir, 'V2', ['colagem', 'objeto-gigante', 'mapa'], { vencedor: 1 });
  testedVideo(dir, 'V3', ['colagem', 'mapa', 'antes-e-depois'], { semVencedor: true });
  testedVideo(dir, 'V4', ['colagem', 'documento', 'objeto-gigante'], { vencedor: 3 });
  return dir;
}

const AFTER_FOUR_TESTS = [
  row('colagem', 4, 1, 1),
  row('objeto-gigante', 2, 1, 0),
  row('antes-e-depois', 1, 0, 1),
  row('documento', 2, 0, 0),
  row('mapa', 3, 1, 1),
];

test('the history gives each layout its tests, its wins and its tests with no winner, from the first test on', () => {
  const dir = styledChannel();
  testedVideo(dir, 'V1', THREE_LAYOUTS, { vencedor: 2 });
  assert.deepEqual(layoutsOf(dir).porLayout, [
    row('colagem', 1, 0, 0), row('objeto-gigante', 0, 0, 0), row('antes-e-depois', 0, 0, 0), row('documento', 1, 0, 0), row('mapa', 1, 1, 0),
  ]);
});

test('every test counts for each layout that took part in it, a win only for the layout that won, a test with no winner for all of them', () => {
  assert.deepEqual(layoutsOf(channelWithFourTests()).porLayout, AFTER_FOUR_TESTS);
});

test('the layouts are listed in the order of the Kit\'s family, tested or not', () => {
  const dir = styledChannel();
  assert.deepEqual(layoutsOf(dir).porLayout.map(({ layout }) => layout), ['colagem', 'objeto-gigante', 'antes-e-depois', 'documento', 'mapa']);
  assert.ok(layoutsOf(dir).porLayout.every(({ testes }) => testes === 0));
});

test('a layout below the limit is a hypothesis, and one at the limit may weigh: the limit is the one of the channel\'s numbers', () => {
  const dir = styledChannel();
  assert.equal(layoutsOf(dir).minimoParaPesar, VIDEOS_MEDIDOS_PARA_PESAR);
  for (let test = 1; test < VIDEOS_MEDIDOS_PARA_PESAR; test += 1) testedVideo(dir, `V${test}`, THREE_LAYOUTS, { vencedor: 1 });
  const below = layoutsOf(dir).porLayout.find(({ layout }) => layout === 'colagem');
  assert.deepEqual([below.testes, below.podemPesar], [VIDEOS_MEDIDOS_PARA_PESAR - 1, false]);

  testedVideo(dir, 'Último', THREE_LAYOUTS, { vencedor: 1 });
  const atLimit = layoutsOf(dir).porLayout.find(({ layout }) => layout === 'colagem');
  assert.deepEqual([atLimit.testes, atLimit.vitorias, atLimit.podemPesar], [VIDEOS_MEDIDOS_PARA_PESAR, VIDEOS_MEDIDOS_PARA_PESAR, true]);
});

test('each layout is weighed by its own tests: one that took part in fewer stays a hypothesis beside one that may weigh', () => {
  const dir = styledChannel();
  for (let test = 1; test <= VIDEOS_MEDIDOS_PARA_PESAR; test += 1) testedVideo(dir, `V${test}`, ['colagem', 'mapa', 'documento'], { vencedor: 2 });
  testedVideo(dir, 'Outro', ['colagem', 'objeto-gigante', 'antes-e-depois'], { vencedor: 2 });
  const byLayout = Object.fromEntries(layoutsOf(dir).porLayout.map((entry) => [entry.layout, entry]));
  assert.equal(byLayout.colagem.podemPesar, true);
  assert.equal(byLayout.mapa.podemPesar, true);
  assert.equal(byLayout['objeto-gigante'].podemPesar, false);
  assert.equal(byLayout['objeto-gigante'].vitorias, 1);
});

test('Vídeos with no recorded test change nothing', () => {
  const dir = channelWithFourTests();
  publishedWithThumbnails(dir, 'Sem teste');
  publishedWithThumbnails(dir, 'Disse que não fez');
  assert.equal(registerTest(dir, 'Disse que não fez', { teste: 'miniatura', semTeste: true }).recorded, true);
  publishedVideo(dir, 'Sem miniaturas');
  assert.deepEqual(layoutsOf(dir).porLayout, AFTER_FOUR_TESTS);
  const untested = historyOf(dir).videos.find(({ video }) => video === 'Sem teste');
  assert.equal(untested.testes, null);
});

test('a test of titles gives no layout a test, a win or a no-winner', () => {
  const dir = channelWithFourTests();
  publishedWithThumbnails(dir, 'Títulos');
  fs.writeFileSync(path.join(videoFolder(dir, 'Títulos'), 'embalagem.json'), json({ titulos: ['Um título', 'Outro título'], miniaturas: [] }));
  assert.equal(registerTest(dir, 'Títulos', { teste: 'titulo', vencedor: 'Um título' }).recorded, true);
  assert.deepEqual(layoutsOf(dir).porLayout, AFTER_FOUR_TESTS);
});

test('a Short never counts, even with a record of a test in its folder', () => {
  const dir = channelWithFourTests();
  publishedWithThumbnails(dir, 'Pompeia curto', ['colagem', 'mapa', 'documento']);
  markAsShortOf(dir, 'Pompeia curto', 'V1');
  fs.writeFileSync(path.join(videoFolder(dir, 'Pompeia curto'), 'teste-do-youtube.json'), json({
    miniatura: {
      resultado: 'vencedor', vencedor: 1, layout: 'colagem', layouts: ['colagem', 'mapa', 'documento'], registradoEm: NOW,
    },
    titulo: null,
  }));
  assert.deepEqual(layoutsOf(dir).porLayout, AFTER_FOUR_TESTS);
});

test('a record of a test that is damaged reads as no test, and the history still answers', () => {
  const dir = channelWithFourTests();
  addThumbnails(dir, 'V1', ['colagem', 'mapa', 'documento']);
  fs.writeFileSync(path.join(videoFolder(dir, 'V1'), 'teste-do-youtube.json'), '{ not json');
  const history = historyOf(dir);
  assert.equal(history.videos.find(({ video }) => video === 'V1').testes, null);
  assert.equal(history.layouts.porLayout.find(({ layout }) => layout === 'mapa').testes, 2);
});

test('a record that names a layout the studio does not draw is no test', () => {
  const dir = channelWithFourTests();
  fs.writeFileSync(path.join(videoFolder(dir, 'V1'), 'teste-do-youtube.json'), json({
    miniatura: {
      resultado: 'vencedor', vencedor: 1, layout: 'espiral', layouts: ['espiral', 'mapa'], registradoEm: NOW,
    },
    titulo: null,
  }));
  assert.equal(historyOf(dir).videos.find(({ video }) => video === 'V1').testes, null);
});

test('a Gravado Projeto\'s history has no layouts, since a Gravado Vídeo has no layout to learn from', () => {
  const dir = gravadoComVideo('Dica rápida', 'Entregue');
  assert.equal('layouts' in historyOf(dir, 'Minha Empresa'), false);
  assert.equal(historyOf(dir, 'Minha Empresa').videos[0].testes, null);
});

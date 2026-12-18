import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  canalAprovado, cleanup, run,
} from './support/narrado.mjs';
import {
  URL_DO_VIDEO, gravadoComVideo, historyOf, json, publishedVideo,
} from './support/publicado.mjs';
import {
  NARRADO, NOW, THREE_LAYOUTS, TITLES, addThumbnails, addTitles, markAsShortOf, publishedWithThumbnails, registerTest, styledChannel, videoFolder,
} from './support/teste-do-youtube.mjs';

after(cleanup);

const historyTestsOf = (dir, video) => historyOf(dir).videos.find((entry) => entry.video === video).testes;
const recordFile = (dir, video) => path.join(videoFolder(dir, video), 'teste-do-youtube.json');

function pompeiaWithThumbnails() {
  const dir = styledChannel();
  publishedWithThumbnails(dir, 'Pompeia');
  return dir;
}

test('the winning thumbnail is kept on the Vídeo with its layout and the layouts it won against', () => {
  const dir = pompeiaWithThumbnails();
  const answer = registerTest(dir, 'Pompeia', { teste: 'miniatura', vencedor: 2 });
  const kept = {
    miniatura: {
      resultado: 'vencedor', vencedor: 2, layout: 'mapa', layouts: THREE_LAYOUTS, registradoEm: NOW,
    },
    titulo: null,
  };
  assert.deepEqual(answer, {
    recorded: true, projeto: NARRADO, video: 'Pompeia', testes: kept,
  });
  assert.deepEqual(historyTestsOf(dir, 'Pompeia'), kept);
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('a test YouTube named no winner for is kept as such, with the layouts that took part', () => {
  const dir = pompeiaWithThumbnails();
  const { testes } = registerTest(dir, 'Pompeia', { teste: 'miniatura', semVencedor: true });
  assert.deepEqual(testes.miniatura, { resultado: 'sem-vencedor', layouts: THREE_LAYOUTS, registradoEm: NOW });
  assert.deepEqual(historyTestsOf(dir, 'Pompeia').miniatura, testes.miniatura);
});

test('the winning title is kept as the Vídeo holds it, found from her words whatever the accents and the case', () => {
  const dir = pompeiaWithThumbnails();
  addTitles(dir, 'Pompeia');
  const { testes } = registerTest(dir, 'Pompeia', { teste: 'titulo', vencedor: 'o DIA em que pompeia parou' });
  assert.deepEqual(testes.titulo, { resultado: 'vencedor', vencedor: TITLES[1], registradoEm: NOW });
  assert.equal(testes.miniatura, null);
});

test('a title test with no winner is kept, and the two tests of one Vídeo are kept apart', () => {
  const dir = pompeiaWithThumbnails();
  addTitles(dir, 'Pompeia');
  registerTest(dir, 'Pompeia', { teste: 'miniatura', vencedor: 3 });
  const { testes } = registerTest(dir, 'Pompeia', { teste: 'titulo', semVencedor: true });
  assert.deepEqual(testes.titulo, { resultado: 'sem-vencedor', registradoEm: NOW });
  assert.equal(testes.miniatura.vencedor, 3);
  assert.equal(testes.miniatura.layout, 'documento');
});

test('the titles of the Aposta, of the record and of the sheet are the Vídeo\'s own titles too', () => {
  const dir = pompeiaWithThumbnails();
  assert.equal(run('registrar-video', dir, NARRADO, 'Pompeia', json({ titulo: 'Pompeia sem filtro' })).out.recorded, true);
  fs.writeFileSync(path.join(videoFolder(dir, 'Pompeia'), 'folha-de-publicacao.json'), json({ titulos: ['A cidade que o vulcão guardou', 'Pompeia sem filtro'] }));
  const { testes } = registerTest(dir, 'Pompeia', { teste: 'titulo', vencedor: 'A cidade que o vulcão guardou' });
  assert.equal(testes.titulo.vencedor, 'A cidade que o vulcão guardou');
});

test('she may say she ran no test, and the Vídeo keeps that so nobody asks her again', () => {
  const dir = pompeiaWithThumbnails();
  const { testes } = registerTest(dir, 'Pompeia', { teste: 'miniatura', semTeste: true });
  assert.deepEqual(testes.miniatura, { resultado: 'sem-teste', registradoEm: NOW });
  assert.notEqual(historyTestsOf(dir, 'Pompeia'), null);
});

test('recording a test again replaces the one before', () => {
  const dir = pompeiaWithThumbnails();
  registerTest(dir, 'Pompeia', { teste: 'miniatura', vencedor: 1 });
  const { testes } = registerTest(dir, 'Pompeia', { teste: 'miniatura', semVencedor: true });
  assert.equal(testes.miniatura.resultado, 'sem-vencedor');
  assert.equal(historyTestsOf(dir, 'Pompeia').miniatura.resultado, 'sem-vencedor');
});

test('a Vídeo with no style in its Kit is tested among its thumbnail files, with no layout to credit', () => {
  const dir = canalAprovado(NARRADO);
  publishedVideo(dir, 'Pompeia');
  addThumbnails(dir, 'Pompeia', [null, null, null]);
  const { testes } = registerTest(dir, 'Pompeia', { teste: 'miniatura', vencedor: 2 });
  assert.deepEqual(testes.miniatura, {
    resultado: 'vencedor', vencedor: 2, layout: null, layouts: [], registradoEm: NOW,
  });
});

test('a Vídeo nobody recorded a test for has none, and its history reads as before', () => {
  const dir = pompeiaWithThumbnails();
  assert.equal(historyTestsOf(dir, 'Pompeia'), null);
  assert.equal(fs.existsSync(recordFile(dir, 'Pompeia')), false);
});

const REFUSED_WINNERS = [
  ['a thumbnail the Vídeo does not have', { teste: 'miniatura', vencedor: 4 }, 'unknown-thumbnail'],
  ['a thumbnail that is not a whole number', { teste: 'miniatura', vencedor: '2' }, 'unknown-thumbnail'],
  ['a title the Vídeo does not have', { teste: 'titulo', vencedor: 'Outro título qualquer' }, 'unknown-title'],
  ['a title that is a number', { teste: 'titulo', vencedor: 2 }, 'unknown-title'],
];

for (const [name, input, reason] of REFUSED_WINNERS) {
  test(`${name} is refused as the winner, and nothing is recorded`, () => {
    const dir = pompeiaWithThumbnails();
    addTitles(dir, 'Pompeia');
    const answer = registerTest(dir, 'Pompeia', input);
    assert.equal(answer.recorded, false, json(answer));
    assert.equal(answer.reason, reason);
    assert.equal(fs.existsSync(recordFile(dir, 'Pompeia')), false);
    assert.equal(historyTestsOf(dir, 'Pompeia'), null);
  });
}

test('the refusal of a thumbnail lists the thumbnails the Vídeo has, and of a title lists its titles', () => {
  const dir = pompeiaWithThumbnails();
  addTitles(dir, 'Pompeia');
  assert.deepEqual(registerTest(dir, 'Pompeia', { teste: 'miniatura', vencedor: 7 }).miniaturas, [1, 2, 3]);
  assert.deepEqual(registerTest(dir, 'Pompeia', { teste: 'titulo', vencedor: 'x' }).titulos, TITLES);
});

test('a thumbnail replaced after its layout was recorded is no thumbnail of the Vídeo to win', () => {
  const dir = pompeiaWithThumbnails();
  fs.writeFileSync(path.join(videoFolder(dir, 'Pompeia'), 'entrega', 'miniatura-2.jpg'), 'outra miniatura');
  const answer = registerTest(dir, 'Pompeia', { teste: 'miniatura', vencedor: 2 });
  assert.equal(answer.reason, 'unknown-thumbnail');
  assert.deepEqual(answer.miniaturas, [1, 3]);
});

test('a test needs two things to compare: one thumbnail or one title is no test', () => {
  const dir = styledChannel();
  publishedWithThumbnails(dir, 'Pompeia', ['colagem']);
  assert.equal(registerTest(dir, 'Pompeia', { teste: 'miniatura', vencedor: 1 }).reason, 'nothing-to-compare');
  assert.equal(registerTest(dir, 'Pompeia', { teste: 'miniatura', semVencedor: true }).reason, 'nothing-to-compare');
  assert.equal(registerTest(dir, 'Pompeia', { teste: 'titulo', semVencedor: true }).reason, 'nothing-to-compare');
  addTitles(dir, 'Pompeia', ['Só um título']);
  assert.equal(registerTest(dir, 'Pompeia', { teste: 'titulo', vencedor: 'Só um título' }).reason, 'nothing-to-compare');
  assert.equal(fs.existsSync(recordFile(dir, 'Pompeia')), false);
});

test('no test is recorded for a Vídeo that was not published, whatever the answer', () => {
  const dir = styledChannel();
  assert.equal(run('novo-video', dir, NARRADO, 'Pompeia').out.created, true);
  assert.equal(run('registrar-video', dir, NARRADO, 'Pompeia', json({ status: 'Entregue' })).out.recorded, true);
  addThumbnails(dir, 'Pompeia', THREE_LAYOUTS);
  for (const input of [{ teste: 'miniatura', vencedor: 1 }, { teste: 'miniatura', semVencedor: true }, { teste: 'miniatura', semTeste: true }]) {
    const answer = registerTest(dir, 'Pompeia', input);
    assert.deepEqual([answer.recorded, answer.reason], [false, 'not-published']);
  }
  assert.equal(fs.existsSync(recordFile(dir, 'Pompeia')), false);
});

const BAD_INPUTS = [
  ['a text that is not JSON', 'o da esquerda'],
  ['a JSON that is not an object', '[1]'],
  ['no kind of test', { vencedor: 1 }],
  ['a kind of test that does not exist', { teste: 'descricao', vencedor: 1 }],
  ['no answer', { teste: 'miniatura' }],
  ['a winner and no winner together', { teste: 'miniatura', vencedor: 1, semVencedor: true }],
  ['no winner and no test together', { teste: 'miniatura', semVencedor: true, semTeste: true }],
  ['a no-winner answer that is false', { teste: 'miniatura', semVencedor: false }],
  ['an answer of another kind', { teste: 'miniatura', vencedor: 1, motivo: 'gostei' }],
];

for (const [name, input] of BAD_INPUTS) {
  test(`${name} is refused as invalid input, and nothing is recorded`, () => {
    const dir = pompeiaWithThumbnails();
    const answer = registerTest(dir, 'Pompeia', input);
    assert.equal(answer.recorded, false, json(answer));
    assert.equal(answer.reason, 'invalid-input');
    assert.equal(typeof answer.message, 'string');
    assert.equal(fs.existsSync(recordFile(dir, 'Pompeia')), false);
  });
}

test('a Short has no test to record', () => {
  const dir = pompeiaWithThumbnails();
  publishedWithThumbnails(dir, 'Pompeia curto');
  markAsShortOf(dir, 'Pompeia curto', 'Pompeia');
  const short = registerTest(dir, 'Pompeia curto', { teste: 'miniatura', vencedor: 1 });
  assert.deepEqual([short.recorded, short.reason, short.videoLongo], [false, 'not-long-video', 'Pompeia']);
  assert.equal(fs.existsSync(recordFile(dir, 'Pompeia curto')), false);
});

test('a Gravado Vídeo has no thumbnail layouts to learn from, so no test is recorded for it', () => {
  const dir = gravadoComVideo('Dica rápida', 'Entregue');
  assert.equal(run('publicar', dir, 'Minha Empresa', 'Dica rápida', json({ url: URL_DO_VIDEO })).out.published, true);
  const answer = run('registrar-teste', dir, 'Minha Empresa', 'Dica rápida', json({ teste: 'miniatura', semTeste: true })).out;
  assert.deepEqual([answer.recorded, answer.reason], [false, 'not-narrado']);
});

test('an unknown Projeto and an unknown Vídeo are named', () => {
  const dir = pompeiaWithThumbnails();
  assert.equal(run('registrar-teste', dir, 'Outro canal', 'Pompeia', json({ teste: 'miniatura', semTeste: true })).out.reason, 'unknown-projeto');
  assert.equal(registerTest(dir, 'Inexistente', { teste: 'miniatura', semTeste: true }).reason, 'unknown-video');
});

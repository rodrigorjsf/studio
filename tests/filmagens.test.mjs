import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clipFormatRefusal, clipShownRefusal, clipDrawingRefusal, clipSizeRefusal, footageRefusals, shotFootageProblem,
} from '../plugin/estudio/scripts/lib/filmagens.mjs';

const LONG = { largura: 1920, altura: 1080 };
const SHORT = { largura: 1080, altura: 1920 };

const EVENT = {
  registro: 'acontecimento', gravadoEm: '6 de novembro de 2015', filmadoPor: 'EBC', cessao: null, comprova: 'Bento Rodrigues, 6 November 2015', revisaoPendente: false,
};
const clipOf = (filmagem, autor = 'EBC') => ({ tipo: 'video', autor, filmagem: { ...EVENT, ...filmagem } });
const reasonsOf = (entry, shot) => footageRefusals(entry, shot).map(({ reason }) => reason);

test('footage its own author filmed, dated and named by its page, is taken for the event', () => {
  assert.deepEqual(reasonsOf(clipOf(), { registro: 'acontecimento' }), []);
  assert.deepEqual(reasonsOf(clipOf({ filmadoPor: 'ebc ' }), { registro: 'acontecimento' }), []);
});

test('who publishes a clip cannot free what somebody else filmed: it takes the words of whoever filmed it', () => {
  const [refusal] = footageRefusals(clipOf({ filmadoPor: 'MPF-MG' }), { registro: 'acontecimento' });

  assert.equal(refusal.reason, 'footage-owner-unproven');
  assert.deepEqual([refusal.filmadoPor, refusal.autor], ['MPF-MG', 'EBC']);
  assert.deepEqual(reasonsOf(clipOf({ filmadoPor: 'MPF-MG', cessao: undefined })), ['footage-owner-unproven']);
  assert.deepEqual(reasonsOf(clipOf({ filmadoPor: 'MPF-MG', cessao: 'The MPF-MG frees its footage under CC BY 3.0: https://mpf.example/licenca' })), []);
});

test('a sentence that frees nothing is no permission: the words come with the address they are at', () => {
  for (const cessao of ['Nenhuma autorização encontrada na página', 'liberado pelo MPF-MG']) {
    assert.deepEqual(reasonsOf(clipOf({ filmadoPor: 'MPF-MG', cessao })), ['footage-owner-unproven'], cessao);
  }
});

test('every fault of a clip is told at once, so one correction settles them', () => {
  assert.deepEqual(reasonsOf(clipOf({ comprova: null, filmadoPor: 'MPF-MG', revisaoPendente: true })), ['footage-not-described', 'footage-owner-unproven', 'licence-review-pending']);
  assert.deepEqual(reasonsOf({ tipo: 'video', autor: 'EBC' }), ['footage-not-described']);
});

test('an entry with no author never passes for its own filmmaker', () => {
  assert.deepEqual(reasonsOf({ ...clipOf(), autor: undefined }), ['footage-owner-unproven']);
});

test('a clip whose licence nobody confirmed yet is refused, and so is one that does not say', () => {
  assert.deepEqual(reasonsOf(clipOf({ revisaoPendente: true })), ['licence-review-pending']);
  assert.deepEqual(reasonsOf(clipOf({ revisaoPendente: undefined })), ['footage-not-described']);
});

test('footage of the event needs its date and the words of its page; an illustration needs neither', () => {
  for (const missing of ['gravadoEm', 'comprova']) assert.deepEqual(reasonsOf(clipOf({ [missing]: null })), ['footage-not-described'], missing);
  assert.deepEqual(reasonsOf(clipOf({ registro: 'ilustracao', gravadoEm: null, comprova: null }), { registro: 'ilustracao' }), []);
});

test('an illustration never answers a shot of the event, and footage of the event may answer a shot of an illustration', () => {
  assert.deepEqual(reasonsOf(clipOf({ registro: 'ilustracao' }), { registro: 'acontecimento' }), ['footage-not-the-event']);
  assert.deepEqual(reasonsOf(clipOf(), { registro: 'ilustracao' }), []);
});

test('an illustration needs 720 pixels on its shorter side, footage of the event 360', () => {
  const size = (largura, altura) => ({ largura, altura });
  assert.equal(clipSizeRefusal(size(1280, 720), 'ilustracao'), null);
  assert.equal(clipSizeRefusal(size(1280, 718), 'ilustracao').minimo, 720);
  assert.equal(clipSizeRefusal(size(640, 360), 'acontecimento'), null);
  assert.equal(clipSizeRefusal(size(426, 240), 'acontecimento').minimo, 360);
  assert.equal(clipSizeRefusal(size(640, 360), undefined).reason, 'clip-too-small', 'a clip that does not say what it is gets no exception');
});

const drawn = (clip, { segundos = 4, quadro, frame = LONG } = {}) => clipDrawingRefusal(clip, { segundos, quadro, frame });
const clip = (largura, altura, duracao = 5) => ({ largura, altura, duracao });

test('a clip shorter than its shot is refused, since its last frame would stand still', () => {
  assert.equal(drawn(clip(1920, 1080, 4)), null);
  assert.equal(drawn(clip(1920, 1080, 3.97)), null, 'a frame short is no freeze anybody sees');
  assert.equal(drawn(clip(1920, 1080, 3)).reason, 'clip-too-short');
  assert.equal(drawn(null).reason, 'clip-unreadable');
});

test('a clip under 720p is drawn whole and at most twice its size, and the refusal names the size that fits', () => {
  const refusal = drawn(clip(640, 360));
  assert.deepEqual([refusal.reason, refusal.escalaMaxima], ['clip-too-enlarged', 0.66]);
  assert.equal(drawn(clip(640, 360), { quadro: { modo: 'inteiro' } }).reason, 'clip-too-enlarged');
  assert.equal(drawn(clip(640, 360), { quadro: { modo: 'cobrir', escala: 0.5 } }).reason, 'clip-too-enlarged');
  assert.equal(drawn(clip(640, 360), { quadro: { modo: 'inteiro', escala: refusal.escalaMaxima } }), null);
  assert.equal(drawn(clip(1280, 720)), null, 'a 720p clip fills the frame');
  assert.equal(drawn(clip(640, 360), { frame: SHORT, quadro: { modo: 'inteiro' } }), null, 'a wide clip fits whole in a vertical frame under twice its size');
  assert.equal(drawn(clip(1280, 720), { frame: SHORT }).escalaMaxima, 1, 'a wide 720p clip that fills a vertical frame is stretched past twice its size');
  assert.equal(drawn(clip(1920, 1080), { frame: SHORT }), null);
});

test('the share of the frame a clip takes is a number above 0 and at most 1', () => {
  for (const escala of [0, -1, '0.5', 1.4]) assert.equal(drawn(clip(1920, 1080), { quadro: { modo: 'inteiro', escala } })?.reason, 'clip-too-enlarged', String(escala));
});

test('a clip is written as a file the edit plays as one', () => {
  for (const file of ['cena-1.mp4', 'cena-1.MOV', 'cena-1.webm']) assert.equal(clipFormatRefusal(file), null, file);
  for (const file of ['cena-1.mkv', 'cena-1.ogv']) assert.equal(clipFormatRefusal(file).reason, 'clip-format', file);
});

test('an illustration is known by its page whatever the way its address is written, and a Short may show what its long Vídeo shows', () => {
  const shownAs = (pagina, other, place = {}) => clipShownRefusal({
    cena: 3, tipo: 'video', filmagem: { registro: 'ilustracao' }, urls: { pagina },
  }, [{
    pagina: other, video: 'Pompeia', onde: 'cena 9', mesmoVideo: false, mesmaFamilia: false, ...place,
  }])?.reason;
  assert.equal(shownAs('https://commons.wikimedia.org/wiki/File:Mar_bravo.webm', 'https://commons.wikimedia.org/wiki/File:Mar%20bravo.webm/'), 'clip-already-shown');
  assert.equal(shownAs('https://www.pexels.com/pt-br/video/ondas-123/', 'https://www.pexels.com/video/ondas-123/'), 'clip-already-shown');
  assert.equal(shownAs('https://www.youtube.com/watch?v=AbC', 'https://www.youtube.com/watch?v=abc'), undefined);
  const page = 'https://www.pexels.com/video/ondas-123/';
  assert.equal(shownAs(page, page, { mesmaFamilia: true }), undefined);
  assert.equal(shownAs(page, page, { mesmoVideo: true, mesmaFamilia: true }), 'clip-already-shown');
  assert.equal(shownAs(page, page, { mesmoVideo: true, mesmaFamilia: true, onde: 'cena 3' }), undefined);
});

test('only an arquivo shot whose midia is video says what its clip is', () => {
  const filmed = { tipo: 'arquivo', midia: 'video', registro: 'ilustracao' };
  assert.equal(shotFootageProblem(filmed), null);
  assert.equal(shotFootageProblem({ tipo: 'arquivo' }), null);
  assert.equal(shotFootageProblem({ tipo: 'arquivo', midia: 'imagem' }), null);
  assert.match(shotFootageProblem({ ...filmed, midia: 'filme' }), /^midia must be one of/);
  assert.match(shotFootageProblem({ ...filmed, registro: undefined }), /needs its registro/);
  assert.match(shotFootageProblem({ ...filmed, midia: 'imagem' }), /^registro is about a clip/);
  assert.match(shotFootageProblem({ ...filmed, tipo: 'ia' }), /^midia is about archive footage/);
  assert.match(shotFootageProblem({ ...filmed, pagina: 'File:Mar.webm' }), /^pagina must be the web address/);
  assert.match(shotFootageProblem({ ...filmed, gravadoEm: '' }), /^gravadoEm must be/);
});

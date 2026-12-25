import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { framingProblems } from '../plugin/estudio/scripts/lib/enquadramento.mjs';
import { PROJETO, RENDER_CENAS, VIDEO, videoComRender, wordsOf } from './support/construcao.mjs';
import { cleanup, run } from './support/narrado.mjs';

after(cleanup);

const palavras = wordsOf(12);
const cue = (indice) => ({ indice, palavra: `palavra${indice}` });
const LIVING_IMAGE = { ...RENDER_CENAS[2], tratamento: 'viva' };
const CENAS = [RENDER_CENAS[0], RENDER_CENAS[1], LIVING_IMAGE];
const problemsOf = (quadros, { cenas = CENAS, curto } = {}) => framingProblems({ framing: { cenas: quadros }, cenas, palavras, curto }).map(({ cena, problema }) => `${cena}: ${problema}`);
const circle = { tipo: 'circulo', em: [50, 40], raio: 8, gatilho: cue(9) };

test('marks on the words of their shot, living regions and depth pass as they are', () => {
  assert.deepEqual(problemsOf({
    1: { marcas: [{ tipo: 'texto', em: [50, 20], texto: 'Aqui', gatilho: cue(1) }], posicao: [50, 40] },
    3: { marcas: [circle, { tipo: 'seta', de: [10, 10], ate: [40, 40], gatilho: cue(10) }], vivo: [{ tipo: 'fumaca', em: [50, 20], raio: [30, 20] }], profundidade: 0.6 },
  }), []);
});

test('a framing file with nothing new, or none at all, has no problem', () => {
  assert.deepEqual(problemsOf({ 1: { camera: 'aproximar' } }), []);
  assert.deepEqual(framingProblems({ framing: null, cenas: CENAS, palavras }), []);
});

test('a mark lands on a word said during its shot, and says which word it is on', () => {
  assert.match(problemsOf({ 3: { marcas: [{ ...circle, gatilho: undefined }] } })[0], /^3: marca 1: needs a gatilho/);
  assert.match(problemsOf({ 3: { marcas: [{ ...circle, gatilho: cue(1) }] } })[0], /"palavra1" is said at 0.5 s, outside this shot \(4 to 6 s\)/);
  assert.match(problemsOf({ 3: { marcas: [{ ...circle, gatilho: { indice: 9, palavra: 'outra' } }] } })[0], /gatilho word 9 is "palavra9", not "outra"/);
});

test('a mark the studio cannot draw where it is asked is refused with what is wrong', () => {
  assert.match(problemsOf({ 3: { marcas: [{ ...circle, tipo: 'estrela' }] } })[0], /tipo must be one of: circulo, seta, linha, risco, texto/);
  assert.match(problemsOf({ 3: { marcas: [{ ...circle, em: [50, 140] }] } })[0], /em must be \[x%, y%\]/);
  assert.match(problemsOf({ 3: { marcas: [{ ...circle, raio: 0 }] } })[0], /raio must be/);
  assert.match(problemsOf({ 3: { marcas: Array.from({ length: 6 }, () => circle) } })[0], /at most 5 marcas/);
  assert.match(problemsOf({ 2: { marcas: [{ ...circle, gatilho: cue(5) }] } })[0], /not over a card or a clip/);
  assert.match(problemsOf({ 1: { modo: 'inteiro', marcas: [{ ...circle, gatilho: cue(1) }] } })[0], /leave out modo "inteiro" and ate/);
});

test('a written mark keeps whole inside the frame, in the wide one and in the tall one', () => {
  const written = (texto, x) => ({ 3: { marcas: [{ tipo: 'texto', em: [x, 20], texto, gatilho: cue(9) }] } });
  assert.deepEqual(problemsOf(written('Faltaram 2 andares', 70)), []);
  assert.match(problemsOf(written('Faltaram 2 andares', 90))[0], /cut at the side of the frame: put its em x between 23 and 77/);
  assert.match(problemsOf(written('Faltaram 2 andares', 70), { curto: true })[0], /between 35 and 65/);
  assert.match(problemsOf(written('Uma frase comprida demais para o quadro', 50), { curto: true })[0], /too long for the width/);
});

test('a shot there to be felt takes no mark', () => {
  const cenas = [CENAS[0], CENAS[1], { ...RENDER_CENAS[2], funcao: 'sentir' }];
  assert.match(problemsOf({ 3: { marcas: [circle] } }, { cenas })[0], /never go on a shot that is there to be felt/);
});

test('fire, smoke and water move only in an AI image drawn as a living photo, never in an archive photo', () => {
  const vivo = [{ tipo: 'fogo', em: [50, 50], raio: 10 }];
  assert.match(problemsOf({ 1: { vivo } })[0], /an archive photo keeps what its record shows/);
  assert.match(problemsOf({ 3: { vivo } }, { cenas: RENDER_CENAS })[0], /needs "tratamento": "viva"/);
  assert.match(problemsOf({ 3: { vivo: [{ ...vivo[0], tipo: 'vento' }] } })[0], /tipo must be one of: fogo, fumaca, agua/);
  assert.match(problemsOf({ 3: { profundidade: 4 } })[0], /profundidade must be a number from 0/);
  assert.match(problemsOf({ 3: { vivo, modo: 'inteiro' } })[0], /leave out modo "inteiro"/);
});

test('an empty list asks for nothing, so it is never refused', () => {
  assert.deepEqual(problemsOf({ 1: { vivo: [] }, 3: { marcas: [], modo: 'inteiro' } }), []);
});

test('no still is drawn from a framing file with a problem: the answer names the shot', () => {
  const { dir, video } = videoComRender({ assets: { 'verde.png': 'unseen', 'azul.png': 'unseen' } });
  fs.mkdirSync(path.join(video, 'construcao'), { recursive: true });
  fs.writeFileSync(path.join(video, 'construcao', 'enquadramento.json'), JSON.stringify({ cenas: { 3: { marcas: [{ ...circle, gatilho: cue(1) }] } } }));
  const { out } = run('comandos-de-render', dir, PROJETO, VIDEO, JSON.stringify({ quadros: [{ quadro: 10, arquivo: 'a.png' }] }));
  assert.equal(out.answered, false);
  assert.equal(out.reason, 'invalid-enquadramento');
  assert.deepEqual(out.problemas.map(({ cena }) => cena), [3]);
});

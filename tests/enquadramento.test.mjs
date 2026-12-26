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
  assert.match(problemsOf({ 3: { marcas: [{ ...circle, tipo: 'estrela' }] } })[0], /tipo must be one of: circulo, seta, linha, risco, grifo, texto/);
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

test('no still is drawn of a shot whose framing has a problem: the answer names it', () => {
  const { dir, video } = videoComRender({ assets: { 'verde.png': 'unseen', 'azul.png': 'unseen' } });
  fs.mkdirSync(path.join(video, 'construcao'), { recursive: true });
  fs.writeFileSync(path.join(video, 'construcao', 'enquadramento.json'), JSON.stringify({ cenas: { 3: { marcas: [{ ...circle, gatilho: cue(1) }] } } }));
  const stillOf = ({ inicio }) => run('comandos-de-render', dir, PROJETO, VIDEO, JSON.stringify({ quadros: [{ quadro: Math.round(inicio * 30) + 5, arquivo: 'a.png' }] })).out;
  assert.equal(stillOf(RENDER_CENAS[0]).answered, true, 'the framing of another shot does not hold this still');
  const out = stillOf(RENDER_CENAS[2]);
  assert.equal(out.answered, false);
  assert.equal(out.reason, 'invalid-enquadramento');
  assert.deepEqual(out.problemas.map(({ cena }) => cena), [3]);
});

const COLLAGE = [
  { ...RENDER_CENAS[0], funcao: 'provar', tratamento: 'colagem' },
  { ...RENDER_CENAS[2], inicio: RENDER_CENAS[0].fim, funcao: 'explicar', tratamento: 'colagem' },
];
const collageProblems = (quadros, cenas = COLLAGE) => problemsOf(quadros, { cenas });
const OUTLINE = [[10, 10], [60, 5], [90, 80], [20, 95]];
const highlight = { tipo: 'grifo', de: [10, 40], ate: [80, 40], gatilho: cue(1) };

test('a collage takes the outline, the name, the marks and where the camera closes in, each as it can be drawn', () => {
  assert.deepEqual(collageProblems({ 1: { nome: 'O laudo', marcas: [{ ...highlight, grossura: 4 }], foco: [50, 40], zoom: 2, entrada: 'corte' }, 2: { recorte: OUTLINE, aviso: 'Imagem ilustrativa', sons: [{ som: 'passagem' }] } }), []);
  for (const [quadros, message] of [
    [{ 1: { recorte: OUTLINE } }, /^1: recorte cuts the picture: a record that is there to provar is laid whole/],
    [{ 2: { recorte: [[10, 10], [60, 5]] } }, /^2: recorte must be the outline of the subject, 4 to 80 points/],
    [{ 2: { recorte: [[10, 10], [14, 10], [14, 90], [10, 90]] } }, /recorte is too thin/],
    [{ 2: { zoom: 0.08 } }, /zoom must be a number from 1 to 4/],
    [{ 2: { modo: 'inteiro', camera: 'aproximar' } }, /takes only recorte, nome, .*: leave out modo, camera/],
    [{ 2: { entrada: 'fusao' } }, /entrada is for a shot that begins: this one goes on with the colagem/],
    [{ 1: { marcas: [{ ...highlight, grossura: 60 }] } }, /grossura must be the height of the written line/],
    [{ 1: { nome: 'x'.repeat(41) } }, /nome must be one line of at most 40 characters/],
  ]) assert.match(collageProblems(quadros).join('\n'), message);
});

test('an outline or a name is for a collage only', () => {
  assert.match(problemsOf({ 3: { recorte: OUTLINE, nome: 'A praça' } }).join('\n'), /3: recorte is for a picture laid on a collage: it needs "tratamento": "colagem"[^]*3: nome is for/);
});

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { REALISTIC, SHOTS, videoComAnimacoes } from './support/animacao.mjs';
import { PROJETO, VIDEO } from './support/construcao.mjs';
import { cleanup, run } from './support/narrado.mjs';
import { animationShotProblem, animationsOf } from '../plugin/estudio/scripts/lib/animacao-plano.mjs';
import { framingProblems } from '../plugin/estudio/scripts/lib/enquadramento.mjs';
import { narradoProblems } from '../plugin/estudio/scripts/lib/plano-narrado.mjs';
import { shotLookProblem } from '../plugin/estudio/scripts/lib/visuais.mjs';

after(cleanup);

const [, realistic, , explanatory] = SHOTS;

test('an animacao shot says its level, its model, what it makes understood and its measures', () => {
  assert.equal(animationShotProblem(realistic), null);
  assert.equal(animationShotProblem(explanatory), null);
  assert.equal(animationShotProblem({ ...realistic, inicio: 4.1, fim: 16.1 }), null, 'twelve seconds, whatever the subtraction leaves over');
  for (const [change, wanted] of [
    [{ nivel: undefined }, /needs its nivel: realista/],
    [{ nivel: 'maquete' }, /needs its nivel/],
    [{ modelo: 'O Barco' }, /needs modelo/],
    [{ entende: ' ' }, /needs entende/],
    [{ medidas: [] }, /needs its medidas/],
    [{ medidas: ['24 m', ''] }, /needs its medidas/],
    [{ inicio: 1, fim: 14 }, /at most 12 s \(this one 13 s\)/],
    [{ inicio: 1, fim: 13.02 }, /at most 12 s \(this one 12.02 s\)/],
  ]) assert.match(animationShotProblem({ ...realistic, ...change }), wanted, JSON.stringify(change));
});

test('a maquette is there to situate or to explain, and only an animacao has a level', () => {
  for (const funcao of ['situar', 'explicar']) assert.equal(animationShotProblem({ ...explanatory, funcao }), null);
  assert.match(animationShotProblem({ ...explanatory, funcao: 'mostrar' }), /explicativa animacao is there to situar or explicar/);
  assert.equal(animationShotProblem({ ...realistic, funcao: 'mostrar' }), null);
  assert.match(animationShotProblem({ ...SHOTS[0], nivel: 'realista' }), /only an animacao shot has it/);
  assert.equal(animationShotProblem(SHOTS[0]), null);
});

test('an animation never proves and never stands for what is felt', () => {
  for (const funcao of ['provar', 'sentir']) assert.match(shotLookProblem([{ ...realistic, funcao }], 0, true), new RegExp(`there to ${funcao} cannot be drawn as animacao`));
  for (const funcao of ['situar', 'mostrar', 'explicar']) assert.equal(shotLookProblem([{ ...realistic, funcao }], 0, true), null);
});

test('the Plano tells what its animations add up to', () => {
  assert.equal(animationsOf([SHOTS[0]]), null);
  assert.deepEqual(animationsOf(SHOTS), {
    realistas: 1, explicativas: 1, modelos: ['barco'], segundos: 4,
  });
});

test('a new Plano has one realistic shot to draw at most, and an approved one goes on with what it has', () => {
  const problemsOf = (cenas, more = {}) => narradoProblems(cenas, { palavras: [], duracao: 6, ...more }).problems.filter((problem) => problem.includes('at most 1'));
  const [first, second, card] = [realistic, { ...explanatory, nivel: 'realista' }, SHOTS[2]];

  assert.match(problemsOf([SHOTS[0], first, card, second])[0], /^cenas 2, 4 are realista/);
  assert.deepEqual(problemsOf([SHOTS[0], first, card, explanatory]), []);
  const drawn = { ...second, ativo: 'animacoes/04_barco.mp4' };
  assert.deepEqual(problemsOf([SHOTS[0], first, card, drawn], { curto: true }), [], 'a Short shows the clip its long Vídeo drew');
  assert.equal(problemsOf([SHOTS[0], first, card, drawn]).length, 1, 'a long Vídeo draws every one of its own');
  assert.deepEqual(problemsOf([SHOTS[0], first, card, second], { aprovado: true }), []);
});

test('plano answers the animations beside the mix, and an animation costs nothing', () => {
  const prepared = videoComAnimacoes({ scripts: false });

  const { out } = run('plano', prepared.dir, PROJETO, VIDEO);

  assert.deepEqual(out.problemas.plano, []);
  assert.deepEqual([out.animacoes.realistas, out.animacoes.explicativas], [1, 1]);
  assert.deepEqual(out.mix, {
    arquivo: 0.25, ia: 0, animacao: 0.5, cartao: 0.25,
  });
  assert.equal(out.imagensDeIa.usd, 0);
});

test('a realistic animation says it is a reconstruction, and takes no camera of the framing file', () => {
  const problemsOf = (quadro) => framingProblems({ framing: { cenas: { [REALISTIC]: quadro } }, cenas: SHOTS, palavras: [] }).map(({ cena, problema }) => [cena, problema]);

  assert.deepEqual(problemsOf({ aviso: 'Reconstituição ilustrativa', entrada: 'corte', escurecer: 0.2 }), []);
  assert.deepEqual(problemsOf({ aviso: 'Reconstituição ilustrativa', foco: [40, 50], modo: 'inteiro' }), [], 'a Short shows a wide clip cropped or whole');
  const [[cena, missing]] = problemsOf({});
  assert.equal(cena, REALISTIC);
  assert.match(missing, /needs aviso, like "Reconstituição ilustrativa"/);
  assert.match(problemsOf({ aviso: 'Reconstituição', zoom: 1.2, marcas: [] })[0][1], /leave out zoom, marcas/);
});

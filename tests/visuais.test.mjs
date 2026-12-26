import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { changePlano, planoNarrado, videoPlanejando, writePlano, PROJETO, VIDEO } from './support/construcao.mjs';
import { cleanup, run } from './support/narrado.mjs';
import { shotLookProblem } from '../plugin/estudio/scripts/lib/visuais.mjs';

after(cleanup);

const SHOT_SECONDS = 6;
const NARRATION_SECONDS = 60;
const checkPlano = (fixture) => run('plano', fixture.dir, PROJETO, VIDEO).out;
const photo = (extra = {}) => ({ tipo: 'arquivo', visual: 'fotografia de arquivo', fonte: 'wikimedia-commons', busca: 'vesuvio 1944', ...extra });
const image = (extra = {}) => ({ tipo: 'ia', visual: 'a cidade ao amanhecer', semRegistro: 'nenhuma fotografia da cena sobreviveu', ...extra });
const card = (extra = {}) => ({ tipo: 'cartao', visual: 'cartão com a data', texto: '24 de agosto', ...extra });
const clip = (extra = {}) => photo({ midia: 'video', registro: 'ilustracao', visual: 'mar agitado', ...extra });

function fixtureWith(shots) {
  const fixture = videoPlanejando({ duracao: NARRATION_SECONDS });
  const cenas = shots.map((shot, index) => ({
    ...shot, inicio: index * SHOT_SECONDS, fim: (index + 1) * SHOT_SECONDS, gatilho: { indice: index * SHOT_SECONDS * 2, palavra: `palavra${index * SHOT_SECONDS * 2}` },
  }));
  writePlano(fixture.video, planoNarrado({ ...fixture, cenas }));
  return fixture;
}

const tenShots = (first, rest = photo({ funcao: 'provar' })) => [first, ...Array.from({ length: 9 }, () => rest)];
const problemsOf = (first, rest) => checkPlano(fixtureWith(tenShots(first, rest))).problemas.plano;

test('a Plano from before purposes existed stays valid and has no word on its looks', () => {
  const answer = checkPlano(fixtureWith(tenShots(photo(), photo())));
  assert.deepEqual(answer.problemas.plano, []);
  assert.equal(answer.visuais, null);
});

test('once one shot states what it is there for, every shot must', () => {
  assert.equal(problemsOf(photo({ funcao: 'mostrar' }), photo()).length, 9);
  assert.match(problemsOf(photo(), photo({ funcao: 'mostrar' }))[0], /cena 1: needs its funcao/);
});

test('each purpose takes only the looks that can do it', () => {
  const refused = [
    [card({ funcao: 'mostrar' }), /mostrar cannot be drawn as cartao/],
    [image({ funcao: 'sentir', tratamento: 'viva' }), /sentir cannot be drawn as viva/],
    [photo({ funcao: 'provar', tratamento: 'viva' }), /provar cannot be drawn as viva/],
    [photo({ funcao: 'sentir', tratamento: 'colagem' }), /sentir cannot be drawn as colagem/],
    [photo({ funcao: 'mostrar', tratamento: 'colagem' }), /mostrar cannot be drawn as colagem/],
    [image({ funcao: 'provar', tratamento: 'colagem' }), /an AI image proves nothing/],
    [photo({ funcao: 'enfeitar' }), /funcao must be one of: situar, mostrar, explicar, provar, sentir/],
  ];
  for (const [shot, message] of refused) assert.match(problemsOf(shot).join('\n'), message);
  for (const shot of [
    image({ funcao: 'mostrar', tratamento: 'viva' }), photo({ funcao: 'sentir' }), card({ funcao: 'situar' }), clip({ funcao: 'mostrar' }), photo({ funcao: 'explicar', tratamento: 'viva' }),
    photo({ funcao: 'provar', tratamento: 'colagem' }), image({ funcao: 'explicar', tratamento: 'colagem' }),
  ]) assert.deepEqual(problemsOf(shot), [], JSON.stringify(shot));
});

test('what an AI drew never shares a collage with evidence, and each picture of one has the time to land', () => {
  const laid = (shot, funcao) => shot({ funcao, tratamento: 'colagem' });
  const between = (middle) => [laid(photo, 'provar'), middle, laid(photo, 'provar'), ...Array.from({ length: 7 }, () => photo({ funcao: 'mostrar' }))];
  const problems = (shots) => checkPlano(fixtureWith(shots)).problemas.plano;
  assert.match(problems(between(laid(image, 'explicar'))).join(), /^cena 2: an AI image shares this collage/);
  assert.deepEqual(problems(between(laid(photo, 'explicar'))), []);
  assert.deepEqual(problems([laid(image, 'explicar'), laid(photo, 'explicar'), photo({ funcao: 'mostrar' }), laid(photo, 'provar'), ...between(photo({ funcao: 'mostrar' })).slice(4)]), []);

  const hurried = [0, 1.2].map((inicio, n) => ({ ...laid(photo, 'explicar'), inicio, fim: [1.2, 4][n] }));
  assert.match(shotLookProblem(hurried, 0, true), /lands and is seen in 1\.5 s or more: this shot lasts 1\.2 s/);
  const justEnough = hurried.map((cena, index) => ({ ...cena, inicio: 3.1 + index * 1.5, fim: index === 0 ? 4.6 : 4.6 + 1.5 }));
  assert.equal(shotLookProblem(justEnough, 0, true), null);
  assert.equal(shotLookProblem(hurried, 1, true), null);
});

test('a treatment is for a still picture: not for a card, not for a clip, and only one the studio draws', () => {
  assert.match(problemsOf(card({ funcao: 'situar', tratamento: 'viva' })).join(), /only an arquivo or ia shot has it/);
  assert.match(problemsOf(clip({ funcao: 'mostrar', tratamento: 'viva' })).join(), /a clip moves by itself/);
  assert.match(problemsOf(photo({ funcao: 'mostrar', tratamento: 'neon' })).join(), /tratamento must be one of: limpo, viva, colagem/);
});

test('the answer says how the looks share the Vídeo and where they stop changing, without refusing it', () => {
  const flat = checkPlano(fixtureWith(tenShots(photo({ funcao: 'provar' }))));
  assert.deepEqual(flat.problemas.plano, []);
  assert.deepEqual(flat.visuais.porVisual, { limpo: 1 });
  assert.equal(flat.visuais.trocas, 0);
  assert.match(flat.visuais.avisos.join('\n'), /the first 60 s have one look only \(limpo\)/);
  assert.match(flat.visuais.avisos.join('\n'), /cenas 1 to 10 keep one look \(limpo\) for 60 s; change it before 30 s/);

  const mixed = checkPlano(fixtureWith([
    image({ funcao: 'mostrar', tratamento: 'viva' }), photo({ funcao: 'provar' }), image({ funcao: 'mostrar', tratamento: 'viva' }), clip({ funcao: 'mostrar' }), photo({ funcao: 'sentir' }),
    image({ funcao: 'mostrar', tratamento: 'viva' }), photo({ funcao: 'provar' }), image({ funcao: 'explicar', tratamento: 'viva' }), clip({ funcao: 'situar' }), photo({ funcao: 'sentir' }),
  ]));
  assert.deepEqual(mixed.problemas.plano, []);
  assert.deepEqual(mixed.visuais, { porVisual: { viva: 0.4, limpo: 0.4, filmagem: 0.2 }, trocas: 9, avisos: [] });
});

test('too many cards are named, as they stop being the number to remember', () => {
  const shots = tenShots(card({ funcao: 'situar' }), image({ funcao: 'mostrar', tratamento: 'viva' }));
  shots[5] = card({ funcao: 'explicar' });
  const fixture = fixtureWith(shots);
  assert.match(checkPlano(fixture).visuais.avisos.join('\n'), /cards take 20% of the Vídeo; keep them under 10%/);
  changePlano(fixture, (plano) => { plano.cenas[5] = { ...plano.cenas[5], ...photo({ funcao: 'provar' }) }; });
  assert.doesNotMatch(checkPlano(fixture).visuais.avisos.join('\n'), /cards take/);
});

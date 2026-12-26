import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageRepeats, isReuse, reuseProblem } from '../plugin/estudio/scripts/lib/imagem-repetida.mjs';

const arquivo = (busca, extra = {}) => ({ tipo: 'arquivo', busca, visual: 'fotografia', ...extra });
const CARTAO = { tipo: 'cartao', texto: 'Dia 1' };

test('two shots with one file are an aviso, until the later one says it shows the earlier picture again', () => {
  const cenas = [arquivo('vesuvio', { ativo: 'ativos/v.jpg' }), CARTAO, arquivo('pompeia', { ativo: 'ativos/v.jpg' })];
  assert.deepEqual(imageRepeats(cenas), [
    'cena 3: shows the same file as shot 1 (ativos/v.jpg): give it another picture, or write "reaproveitamento": 1 when the story comes back to it on purpose',
  ]);
  assert.deepEqual(imageRepeats([cenas[0], CARTAO, { ...cenas[2], reaproveitamento: 1 }]), []);
});

test('two shots that ask for one picture are an aviso only while neither has its file', () => {
  const asked = [arquivo('Vesúvio 1944'), arquivo('vesuvio, 1944')];
  assert.match(imageRepeats(asked)[0], /^cena 2: asks for the same picture as shot 1/);
  assert.deepEqual(imageRepeats([{ ...asked[0], ativo: 'ativos/a.jpg' }, { ...asked[1], ativo: 'ativos/b.jpg' }]), []);
});

test('a generated picture is compared by what it shows, and never with an archive one', () => {
  const ia = { tipo: 'ia', visual: 'a cidade ao amanhecer' };
  assert.equal(imageRepeats([ia, { ...ia }]).length, 1);
  assert.deepEqual(imageRepeats([ia, arquivo('a cidade ao amanhecer')]), []);
});

test('a reuse names an earlier shot that shows the picture itself', () => {
  const cenas = (extra) => [arquivo('a'), CARTAO, arquivo('a', { reaproveitamento: 1 }), arquivo('a', extra)];
  const problemOf = (reaproveitamento, extra = {}) => reuseProblem(cenas({ reaproveitamento, ...extra }), 4);
  assert.equal(problemOf(1), null);
  assert.match(problemOf(9), /must be the number of an earlier shot, not 9/);
  assert.match(problemOf('1'), /must be the number of an earlier shot, not "1"/);
  assert.match(problemOf(4), /does not come before this one/);
  assert.match(problemOf(2), /shot 2 is neither arquivo nor ia/);
  assert.match(reuseProblem([arquivo('a'), { tipo: 'desenho', reaproveitamento: 1 }], 2), /this shot is neither arquivo nor ia/);
  assert.match(problemOf(3), /shot 3, which is itself a reuse/);
  assert.equal(reuseProblem(cenas(), 4), null);
  assert.match(reuseProblem([arquivo('a', { ativo: 'ativos/a.jpg' }), arquivo('a', { ativo: 'ativos/b.jpg', reaproveitamento: 1 })], 2), /hold different files/);
  assert.match(reuseProblem([arquivo('a'), { tipo: 'ia', visual: 'a', reaproveitamento: 1 }], 2), /shot 1 again, which is arquivo: give this shot the same tipo/);
});

test('a shot is a reuse only while its declaration holds', () => {
  const [first, again] = [arquivo('a', { ativo: 'ativos/a.jpg' }), arquivo('a', { reaproveitamento: 1 })];
  assert.equal(isReuse([first, again], 2), true);
  assert.equal(isReuse([first, { ...again, ativo: 'ativos/b.jpg' }], 2), false);
  assert.equal(isReuse([first, again], 1), false);
});

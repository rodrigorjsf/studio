import { test } from 'node:test';
import assert from 'node:assert/strict';
import { antesDaConta, comConta, comNumero, estadoDe, passosDoPalco, quantoDe } from '../plugin/estudio/template/src/_shared/palco.ts';

const FPS = 30;
const WORDS = [0, 1, 2, 3, 4, 5].map((s) => ({ s, e: s + 0.8 }));

test('a measure is written as it was given, with its decimals and with no dot inside a year', () => {
  assert.deepEqual([comConta('{n} m', 2.5, 1), comConta('{n} km', 75, 1), comConta('{n}', 1974, 1), comConta('{n} t', 12000, 1)], ['2,5 m', '75 km', '1974', '12.000 t']);
  assert.equal(comConta('{n} m', 2.5, 0.5), '1,3 m');
  assert.equal(comConta('no alto', undefined, 1), 'no alto');
});

test('a counting number starts where the count starts and ends as the drawing wrote it', () => {
  const read = (texto, { de, ate }, second) => {
    const passos = passosDoPalco([{ tipo: 'desenho', ativo: 'a.svg', inicio: 0, fim: 9 }], 0, () => [{ acao: 'contar', alvo: 'x', de, ate, gatilho: { indice: 2 } }], WORDS, FPS);
    return comNumero(texto, estadoDe('x', passos, second, { conta: antesDaConta(passos, 'x') }).conta);
  };
  for (const [texto, count, before, after] of [
    ['2,5 km', { ate: 2.5 }, '0,0 km', '2,5 km'], ['1974', { de: 1970, ate: 1974 }, '1970', '1974'], ['1.500 casas', { ate: 1500 }, '0 casas', '1.500 casas'], ['12.000', { ate: 12000 }, '0', '12.000'],
  ]) assert.deepEqual([read(texto, count, 1.9), read(texto, count, 5)], [before, after], texto);
});

test('a step on a word said just before its shot begins with the shot', () => {
  const [step] = passosDoPalco([{ tipo: 'maquete', ativo: 'a.json', inicio: 3.45, fim: 9 }], 0, () => [{ acao: 'camera', gatilho: { indice: 3 } }], WORDS, FPS);
  assert.equal(step.inicio, Math.round(3.45 * FPS) / FPS);
});

test('the first frame of a stage already stands as it opens, wherever between two frames its shot begins', () => {
  for (let hundredths = 200; hundredths < 300; hundredths += 1) {
    const inicio = hundredths / 100;
    const passos = passosDoPalco([{ tipo: 'maquete', ativo: 'a.json', inicio, fim: 9 }], 0, () => [{ acao: 'sumir', alvo: 'x' }, { acao: 'camera', alvo: 'x' }], WORDS, FPS);
    const firstFrame = Math.round(inicio * FPS) / FPS;
    assert.equal(estadoDe('x', passos, firstFrame).presente, 0, `a shot from ${inicio} s`);
    assert.equal(quantoDe(passos[1], firstFrame), 1, `the camera of a shot from ${inicio} s`);
  }
});

test('a building lit whole after one of its floors is lit whole', () => {
  const passos = passosDoPalco([{ tipo: 'maquete', ativo: 'a.json', inicio: 0, fim: 9 }], 0, () => [
    { acao: 'realcar', alvo: 'x', andares: [6, 6], gatilho: { indice: 1 } }, { acao: 'normal', alvo: 'x', gatilho: { indice: 2 } }, { acao: 'realcar', alvo: 'x', gatilho: { indice: 4 } },
  ], WORDS, FPS);
  assert.deepEqual([1.9, 3.9, 5].map((second) => { const { andares, realce } = estadoDe('x', passos, second); return [andares, realce]; }), [[[6, 6], 1], [[6, 6], 0], [null, 1]]);
});

test('two numbers are a way along the ground of a maquette, and as they are on a drawing', () => {
  const moved = (tipo, por) => passosDoPalco([{ tipo, ativo: 'a', inicio: 0, fim: 9 }], 0, () => [{ acao: 'mover', alvo: 'x', por }], WORDS, FPS)[0].por;
  assert.deepEqual([moved('maquete', [4, 20]), moved('maquete', [4, 2, 20]), moved('desenho', [4, 20])], [[4, 0, 20], [4, 2, 20], [4, 20]]);
});

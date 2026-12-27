import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aspectsSaidIn, mayBeTheColourOf } from '../plugin/estudio/scripts/lib/animacao-afirmacoes.mjs';

test('a claim is read for the colour, the material, the size and the number of parts it gives', () => {
  for (const [frase, aspects] of [
    ['O fundo do casco era branco.', ['cor']],
    ['As telhas, avermelhadas, eram de amianto.', ['cor', 'material']],
    ['O prédio tinha dezoito andares.', ['medida', 'quantidade']],
    ['A onda tinha dezesseis metros.', ['medida', 'quantidade']],
    ['O barco media 24m de ponta a ponta.', ['medida']],
    ['A barragem tinha cento e dez metros de altura.', ['medida', 'quantidade']],
    ['A fachada tinha vinte e uma colunas.', ['quantidade']],
    ['Havia uma única escada.', ['quantidade']],
    ['Uma dúzia de janelas ficava aberta.', ['quantidade']],
    ['O barco inclinou 12,5 graus.', ['medida', 'quantidade']],
    ['As paredes eram de azulejo.', ['material']],
    ['O fogo começou na avenida Rio Branco.', []],
  ]) assert.deepEqual(aspectsSaidIn(frase), aspects, frase);
});

test('hours, people and money say nothing of how a thing looks', () => {
  for (const frase of [
    'O fogo começou às nove da noite.', 'Morreram 188 pessoas, duas delas crianças.', 'Ela foi a única sobrevivente.', 'O processo durou vinte e três anos.', 'Dois dos donos foram condenados.', 'A multa foi de 250 milhões de reais.',
  ]) assert.deepEqual(aspectsSaidIn(frase), [], frase);
});

test('a colour is held against the one its claim names, with room for dirt and weather', () => {
  const white = 'O fundo do barco era branco.';
  for (const hex of ['#FFFFFF', '#F2F0EA', '#C9C4B4']) assert.equal(mayBeTheColourOf(white, hex), true, hex);
  for (const hex of ['#FF9A4A', '#8B1A1A', '#1E3A5F', '#202020']) assert.equal(mayBeTheColourOf(white, hex), false, hex);

  assert.equal(mayBeTheColourOf('A lama era marrom.', '#6B3A1E'), true);
  assert.equal(mayBeTheColourOf('A faixa era vermelha.', '#B3261E'), true);
  assert.equal(mayBeTheColourOf('A faixa era azul.', '#B3261E'), false);
  assert.equal(mayBeTheColourOf('O casco era branco, com uma faixa azul.', '#1E3A8F'), true, 'either of the two');
  for (const [claim, hex] of [['O barro era marrom-claro.', '#C4A484'], ['O mar era verde.', '#4A6165'], ['A lona era amarelo-claro.', '#F5EBC8']]) {
    assert.equal(mayBeTheColourOf(claim, hex), true, `${claim} ${hex}`);
  }
  assert.equal(mayBeTheColourOf('A água tinha cor de barro.', '#6B3A1E'), true, 'no colour this knows');
});

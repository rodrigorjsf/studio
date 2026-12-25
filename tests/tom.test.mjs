import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as template from '../plugin/estudio/template/src/_shared/tom.ts';
import * as studio from '../plugin/estudio/scripts/lib/tom.mjs';

const OWN_NUMBERS = { brilho: 0.85, saturacao: 0.8, azul: 0.15 };

test('a Vídeo or a shot names its look, a shot wins over the Vídeo, and the template and the Prova pick the same one', () => {
  const cases = [
    [undefined, undefined],
    [undefined, 'claro'],
    [undefined, 'sombrio'],
    [true, 'sombrio'],
    [false, 'claro'],
    ['sombrio', 'claro'],
    ['claro', undefined],
    [null, 'claro'],
    [undefined, false],
    ['claro', false],
    [OWN_NUMBERS, 'claro'],
    [undefined, OWN_NUMBERS],
  ];
  for (const [ofShot, ofVideo] of cases) {
    const label = JSON.stringify([ofShot, ofVideo]);
    assert.deepEqual(studio.tomDaCena(ofShot, ofVideo) ?? undefined, template.tomDaCena(ofShot, ofVideo), label);
  }
  assert.equal(template.tomDaCena(false, 'claro'), undefined);
  assert.deepEqual(template.tomDaCena(null, 'claro'), template.tomDaCena('claro', undefined), 'an empty `tom` follows the Vídeo');
  assert.deepEqual(template.tomDaCena('sombrio', 'claro'), template.tomDaCena(undefined, 'sombrio'));
});

test('the bright look keeps the light and the colour of the picture, and the dark one takes most of both', () => {
  const claro = template.tomDaCena('claro', undefined);
  const sombrio = template.tomDaCena('sombrio', undefined);
  assert.deepEqual([claro.brilho, claro.saturacao, claro.azul], [1, 1, 0]);
  assert.ok(sombrio.brilho < 0.7 && sombrio.saturacao < 0.4);
  assert.ok(template.sombraDe(claro) < template.sombraDe(sombrio));
});

test('numbers written before `sombra` existed keep the full dark edges they had', () => {
  assert.equal(template.sombraDe(OWN_NUMBERS), 1);
  assert.equal(studio.sombraDe(OWN_NUMBERS), 1);
  assert.equal(template.sombraDe({ ...OWN_NUMBERS, sombra: 0 }), 0);
});

test('a look nobody defined stops the render in words, and is not a look for the Prova', () => {
  assert.throws(() => template.tomDaCena('clara', undefined), /Tom desconhecido: "clara"\. Os tons são: claro, sombrio/);
  assert.equal(studio.tomDaCena('clara', undefined), null);
  assert.deepEqual([studio.isTomChosen('clara'), studio.isTomChosen({ brilho: 1 }), studio.isTomChosen(OWN_NUMBERS), studio.isTomChosen('claro')], [false, false, true, true]);
});

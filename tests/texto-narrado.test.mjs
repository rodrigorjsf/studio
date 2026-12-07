import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captionWordsOf, cardTextOf } from '../plugin/estudio/template/src/_shared/texto-narrado.ts';

const locked = (...words) => words.map((w, index) => ({ w, s: index, e: index + 0.5 }));

test('a caption shows a decimal number and a hyphenated word as the script writes them, timed on their first piece', () => {
  const trechos = [{ texto: 'A dose chegou a 50,9 vezes o limite nos ferros-velhos.' }];
  const words = locked('A', 'dose', 'chegou', 'a', '50', '9', 'vezes', 'o', 'limite', 'nos', 'ferros', 'velhos');
  assert.deepEqual(captionWordsOf(words, trechos).map(({ texto, inicio }) => `${texto}@${inicio}`), [
    'A@0', 'dose@1', 'chegou@2', 'a@3', '50,9@4', 'vezes@6', 'o@7', 'limite@8', 'nos@9', 'ferros-velhos@10',
  ]);
});

test('words are never joined across a space, a sentence end or two stretches', () => {
  const trechos = [{ texto: 'Era 1987. Em Goiânia' }, { texto: '-o caso' }];
  const words = locked('Era', '1987', 'Em', 'Goiânia', 'o', 'caso');
  assert.deepEqual(captionWordsOf(words, trechos).map(({ texto }) => texto), ['Era', '1987', 'Em', 'Goiânia', 'o', 'caso']);
});

test('captions keep the locked words when the stretches do not match them, or are missing', () => {
  const words = locked('50', '9');
  assert.deepEqual(captionWordsOf(words, [{ texto: '50,8' }]).map(({ texto }) => texto), ['50', '9']);
  assert.deepEqual(captionWordsOf(words, null).map(({ texto }) => texto), ['50', '9']);
});

test('a card\'s source, on its own line or after the title, is taken out of the title', () => {
  assert.deepEqual(cardTextOf('Césio-137: 19 g\nFonte: IAEA, 1988'), { titulo: 'Césio-137: 19 g', fonte: 'Fonte: IAEA, 1988' });
  assert.deepEqual(cardTextOf('112 mil pessoas monitoradas Fonte: CNEN'), { titulo: '112 mil pessoas monitoradas', fonte: 'Fonte: CNEN' });
  assert.deepEqual(cardTextOf('Goiânia, 1987'), { titulo: 'Goiânia, 1987', fonte: null });
});

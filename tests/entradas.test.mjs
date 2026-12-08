import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CLIMA_ENTRADA, ENTRADAS, ENTRADA_FRAMES, FECHAMENTO_FRAMES, FLASH_OUT_FRAMES, arrivalsOf, isFusao,
} from '../plugin/estudio/scripts/lib/entradas.mjs';

const shared = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'plugin', 'estudio', 'template', 'src', '_shared');
const movimento = fs.readFileSync(path.join(shared, 'movimento.tsx'), 'utf8');

test('the Prova knows the same arrivals, lengths and moods as the template draws', () => {
  assert.deepEqual(JSON.parse(`[${/const ENTRADAS: Entrada\[\] = \[(.*?)\];/.exec(movimento)[1].replaceAll("'", '"')}]`), ENTRADAS);
  for (const [entrada, frames] of Object.entries(ENTRADA_FRAMES)) assert.match(movimento, new RegExp(`\\b${entrada}: ${frames}\\b`), entrada);
  for (const [clima, entrada] of Object.entries(CLIMA_ENTRADA)) assert.match(movimento, new RegExp(`${clima}: \\{camera: '\\w+', entrada: '${entrada}'\\}`), clima);
  assert.match(movimento, new RegExp(`const FLASH_OUT_FRAMES = ${FLASH_OUT_FRAMES};`));
  assert.match(movimento, new RegExp(`const FECHAMENTO_FRAMES = ${FECHAMENTO_FRAMES};`));
});

test('each scene\'s arrival follows its framing, then its mood, then the Kit, and the first scene never arrives', () => {
  const kit = { movimento: { transicao: 'corte seco e fusão lenta', entradaMs: 600 } };
  assert.equal(isFusao(kit.movimento.transicao), true);
  assert.deepEqual(arrivalsOf([{}, {}, {}, {}], kit, { cenas: { 1: { entrada: 'flash' }, 2: { clima: 'tensao' }, 3: { entrada: 'luz', clima: 'impacto' } } }), [
    { entrada: 'corte', quadros: 0, antes: 0 },
    { entrada: 'preto', quadros: 12, antes: 12 },
    { entrada: 'luz', quadros: 18, antes: 0 },
    { entrada: 'fusao', quadros: 18, antes: 0 },
  ]);
  assert.deepEqual(arrivalsOf([{}, {}], { movimento: { transicao: 'corte seco' } }, null).map(({ entrada }) => entrada), ['corte', 'corte']);
});

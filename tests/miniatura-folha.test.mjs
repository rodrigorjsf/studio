import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup } from './support/narrado.mjs';
import {
  MINIATURAS, folha, videoParaEmbalar, writeFile,
} from './support/folha.mjs';
import { giveKitStyle, recordThumbnails } from './support/miniatura.mjs';

after(cleanup);

const FOUR_BESIDES_THE_COLLAGE = ['colagem', 'objeto-gigante', 'antes-e-depois', 'mapa'];
const COLLAGE_AND_TWO = ['colagem', 'objeto-gigante', 'mapa'];

function styledVideo(layouts, recorded) {
  const prepared = videoParaEmbalar();
  giveKitStyle(prepared.dir, layouts);
  recordThumbnails(prepared.video, recorded);
  return prepared;
}

const sheetText = (video) => fs.readFileSync(path.join(video, 'entrega', 'folha-de-publicacao.md'), 'utf8').replace(/\r\n/g, '\n');

test('a Kit with the collage and two other layouts holds the sheet when none of the three thumbnails is the collage, and the refusal says so', () => {
  const { dir, video } = styledVideo(FOUR_BESIDES_THE_COLLAGE, { 1: 'objeto-gigante', 2: 'antes-e-depois', 3: 'mapa' });
  const out = folha(dir).out;

  assert.equal(out.generated, false, JSON.stringify(out));
  assert.equal(out.reason, 'collage-missing');
  assert.match(out.message, /colagem/);
  assert.equal(fs.existsSync(path.join(video, 'entrega', 'folha-de-publicacao.md')), false);
});

test('the collage is missing as well when only two of its three thumbnails were made with a layout', () => {
  const { dir } = styledVideo(COLLAGE_AND_TWO, { 1: 'objeto-gigante', 2: 'mapa' });

  assert.equal(folha(dir).out.reason, 'collage-missing');
});

test('with the collage among three different layouts the sheet is made, names each thumbnail with its layout, and lists no layout as missing', () => {
  const { dir, video } = styledVideo(COLLAGE_AND_TWO, { 1: 'mapa', 2: 'colagem', 3: 'objeto-gigante' });
  const out = folha(dir).out;

  assert.equal(out.generated, true, JSON.stringify(out));
  assert.deepEqual(out.miniaturas, MINIATURAS);
  assert.deepEqual(out.layouts, [
    { arquivo: MINIATURAS[0], layout: 'mapa' }, { arquivo: MINIATURAS[1], layout: 'colagem' }, { arquivo: MINIATURAS[2], layout: 'objeto-gigante' },
  ]);
  assert.equal('layoutsFaltando' in out, false);
  assert.match(sheetText(video), /- entrega\/miniatura-2\.jpg \(colagem\)/);
});

test('a thumbnail with no layout recorded is refused while the Kit has a style, naming it', () => {
  const { dir } = styledVideo(COLLAGE_AND_TWO, { 1: 'colagem', 2: 'mapa' });
  const out = folha(dir).out;

  assert.equal(out.generated, false);
  assert.equal(out.reason, 'thumbnail-layout-unrecorded');
  assert.deepEqual(out.miniaturas, [3]);
});

test('a thumbnail file replaced after its layout was recorded counts as one with no layout recorded', () => {
  const { dir, video } = styledVideo(COLLAGE_AND_TWO, { 1: 'colagem', 2: 'mapa', 3: 'objeto-gigante' });
  writeFile(video, 'entrega/miniatura-3.jpg', 'outra miniatura');
  const out = folha(dir).out;

  assert.equal(out.reason, 'thumbnail-layout-unrecorded');
  assert.deepEqual(out.miniaturas, [3]);
});

test('two thumbnails recorded with the same layout are refused, naming the layout', () => {
  const { dir } = styledVideo(COLLAGE_AND_TWO, { 1: 'colagem', 2: 'mapa', 3: 'mapa' });
  const out = folha(dir).out;

  assert.equal(out.generated, false);
  assert.equal(out.reason, 'thumbnail-layouts-repeated');
  assert.deepEqual(out.layouts, ['mapa']);
});

test('a Kit with two layouts still makes the sheet with two thumbnails, and says which layouts are missing for a third', () => {
  const { dir, video } = styledVideo(['colagem', 'mapa'], { 1: 'colagem', 2: 'mapa' });
  const out = folha(dir).out;

  assert.equal(out.generated, true, JSON.stringify(out));
  assert.deepEqual(out.miniaturas, MINIATURAS.slice(0, 2));
  assert.deepEqual(out.layoutsFaltando, ['objeto-gigante', 'antes-e-depois', 'documento']);
  assert.equal(sheetText(video).includes(MINIATURAS[2]), false);
});

test('a Kit with the collage alone makes the sheet with one thumbnail and lists the four other layouts as missing', () => {
  const { dir } = styledVideo(['colagem'], { 1: 'colagem' });
  const out = folha(dir).out;

  assert.equal(out.generated, true, JSON.stringify(out));
  assert.deepEqual(out.miniaturas, MINIATURAS.slice(0, 1));
  assert.deepEqual(out.layoutsFaltando, ['objeto-gigante', 'antes-e-depois', 'documento', 'mapa']);
});

test('a thumbnail of a Kit with two layouts that is gone is still named as missing', () => {
  const { dir, video } = styledVideo(['colagem', 'mapa'], { 1: 'colagem', 2: 'mapa' });
  fs.rmSync(path.join(video, 'entrega', 'miniatura-2.jpg'));
  const out = folha(dir).out;

  assert.equal(out.reason, 'thumbnails-missing');
  assert.deepEqual(out.faltam, [2]);
});

test('a Kit with no thumbnail style asks for no layout: three thumbnails and nothing recorded, as before', () => {
  const { dir } = videoParaEmbalar();
  const out = folha(dir).out;

  assert.equal(out.generated, true, JSON.stringify(out));
  assert.deepEqual(out.miniaturas, MINIATURAS);
  assert.equal('layouts' in out, false);
  assert.equal('layoutsFaltando' in out, false);
});

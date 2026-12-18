import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import { filesUnder } from './support/files-under.mjs';
import {
  ALL_LAYOUTS, ART, PROJETO, VIDEO, videoComEstilo,
} from './support/miniatura.mjs';
import { seedSharedBundle } from './support/shared-bundle.mjs';
import { needsRender, tools } from './support/tools.mjs';

export const resourceClasses = ['render'];

after(cleanup);

let fixture = null;

before(async () => {
  if (needsRender.skip) return;
  fixture = videoComEstilo({ withTemplate: true, layouts: ALL_LAYOUTS });
  await seedSharedBundle(fixture.dir);
});

const request = (numero, layout, overrides = {}) => ({
  numero, origem: 'gerada', arquivo: ART, layout, frase: 'Plínio viu tudo', ...(layout === 'mapa' && { detalhe: { x: 0.7, y: 0.3 } }), ...overrides,
});

const miniatura = (input) => run('miniatura', fixture.dir, PROJETO, VIDEO, JSON.stringify(input), tools.ffmpeg, tools.ffprobe).out;

const thumbnailOf = (numero) => path.join(fixture.video, 'entrega', `miniatura-${numero}.jpg`);

test('a layout already used by another thumbnail of the Vídeo is refused, naming the thumbnail that has it, and no file is made', needsRender, () => {
  assert.equal(miniatura(request(1, 'colagem')).made, true);
  const before = filesUnder(fixture.video);

  const refused = miniatura(request(2, 'colagem'));
  assert.equal(refused.made, false, JSON.stringify(refused));
  assert.equal(refused.reason, 'layout-already-used', JSON.stringify(refused));
  assert.equal(refused.layout, 'colagem');
  assert.equal(refused.numero, 1);
  assert.deepEqual(filesUnder(fixture.video), before);
  assert.equal(fs.existsSync(thumbnailOf(2)), false);

  assert.equal(miniatura(request(2, 'objeto-gigante')).made, true);
});

test('redoing the same thumbnail with its own layout is accepted, and with a layout the others hold it is refused', needsRender, () => {
  const redone = miniatura(request(1, 'colagem', { frase: 'Eles sabiam bem' }));
  assert.equal(redone.made, true, JSON.stringify(redone));
  assert.equal(redone.frase, 'Eles sabiam bem');

  const refused = miniatura(request(1, 'objeto-gigante'));
  assert.equal(refused.reason, 'layout-already-used', JSON.stringify(refused));
  assert.equal(refused.numero, 2);
});

test('a thumbnail redone with another layout frees the layout it had for the other thumbnails', needsRender, () => {
  assert.equal(miniatura(request(2, 'mapa')).made, true);

  const taken = miniatura(request(1, 'objeto-gigante'));
  assert.equal(taken.made, true, JSON.stringify(taken));
});

test('a layout whose thumbnail file is gone is free again', needsRender, () => {
  assert.equal(miniatura(request(3, 'objeto-gigante')).reason, 'layout-already-used');
  fs.rmSync(thumbnailOf(1));

  const taken = miniatura(request(3, 'objeto-gigante'));
  assert.equal(taken.made, true, JSON.stringify(taken));
});

test('a thumbnail file replaced by another file no longer holds its layout', needsRender, () => {
  assert.equal(miniatura(request(1, 'colagem')).made, true);
  fs.writeFileSync(thumbnailOf(3), 'outro arquivo');

  const taken = miniatura(request(2, 'objeto-gigante'));
  assert.equal(taken.made, true, JSON.stringify(taken));
});

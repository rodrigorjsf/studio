import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import { filesUnder } from './support/files-under.mjs';
import {
  ALL_LAYOUTS, ART, ART_COLOR, ESTILO, PROJETO, VIDEO, videoComEstilo,
} from './support/miniatura.mjs';
import { recordAsset } from './support/construcao.mjs';
import {
  boundsOf, isNear, lumaOf, pixelAt, pixelsMatching, pixelsOf, rgbOf, withoutFrame,
} from './support/pixels.mjs';
import { seedSharedBundle } from './support/shared-bundle.mjs';
import {
  needsRender, solidImage, streamsOf, tools,
} from './support/tools.mjs';

export const resourceClasses = ['render'];

after(cleanup);

const SIZE = { width: 1280, height: 720 };
const { claro, escuro, destaque } = ESTILO.cores;
const FRAME = ESTILO.moldura;
const KIT_FONT_GLYPH_IN_EM = { width: 0.44, height: 0.72 };
const FIRST_LINE_PX = 118;
const LONGEST_PHRASE = 'O que ninguém contava';
const ONE_LETTER_TOO_LONG = 'O que ninguém contavam';
const FIRST_LINE_OF_LONGEST = 'O que';
const DOCUMENT_COLOR = '#7A5C3A';
const DOCUMENT_FILE = 'ativos/retrato.png';
const DETAIL = { x: 0.5, y: 0.25 };
const RING_RADIUS = 64;
const DETAIL_LAYOUTS = ['documento', 'mapa'];
const ASIDE_OF_THE_DIVIDER = { from: 580, to: 700 };

let fixture = null;

before(async () => {
  if (needsRender.skip) return;
  fixture = videoComEstilo({ withTemplate: true, layouts: ALL_LAYOUTS });
  solidImage(path.join(fixture.video, ...DOCUMENT_FILE.split('/')), DOCUMENT_COLOR, '800x600');
  recordAsset(fixture.dir, DOCUMENT_FILE, 1);
  await seedSharedBundle(fixture.dir);
});

const request = (layout, overrides = {}) => ({
  numero: 1,
  origem: layout === 'documento' ? 'arquivo' : 'gerada',
  arquivo: layout === 'documento' ? `videos/${VIDEO}/${DOCUMENT_FILE}` : ART,
  layout,
  frase: LONGEST_PHRASE,
  ...(DETAIL_LAYOUTS.includes(layout) && { detalhe: DETAIL }),
  ...overrides,
});

const miniatura = (input) => run('miniatura', fixture.dir, PROJETO, VIDEO, JSON.stringify(input), tools.ffmpeg, tools.ffprobe);

const thumbnailOf = (numero) => path.join(fixture.video, 'entrega', `miniatura-${numero}.jpg`);

const imageOf = (numero = 1) => pixelsOf(thumbnailOf(numero), SIZE);

const boxRegion = (image, layout) => (layout === 'objeto-gigante'
  ? { x0: FRAME + 4, y0: FRAME + 4, x1: image.width - FRAME - 4, y1: 340 }
  : { x0: FRAME + 4, y0: 380, x1: image.width - FRAME - 4, y1: image.height - FRAME - 4 });

const boxPixels = (image, layout) => {
  const region = boxRegion(image, layout);
  return pixelsMatching(image, destaque, { inside: region }).filter(({ x }) => x < ASIDE_OF_THE_DIVIDER.from || x > ASIDE_OF_THE_DIVIDER.to);
};

for (const layout of ALL_LAYOUTS) {
  test(`${layout}: with the longest phrase accepted the still is 1280 by 720 under 2 MB, in the Kit colors, with its text inside the frame`, needsRender, () => {
    const { code, out } = miniatura(request(layout));
    assert.equal(code, 0);
    assert.equal(out.made, true, JSON.stringify(out));
    assert.equal(out.layout, layout);
    assert.equal(out.arquivo, 'entrega/miniatura-1.jpg');
    const file = thumbnailOf(1);
    assert.deepEqual(streamsOf(file, 'codec_name,width,height').map(({ codec_name: codec, width, height }) => ({ codec, width, height })), [{ codec: 'mjpeg', width: 1280, height: 720 }]);
    assert.equal(out.bytes, fs.statSync(file).size);
    assert.ok(out.bytes < 2 * 1024 * 1024);

    const image = imageOf();
    for (const [x, y] of [[3, 360], [1276, 360], [640, 3], [640, 716]]) assert.ok(isNear(pixelAt(image, x, y), destaque, 30), `(${x}, ${y}) is not the accent color of the frame`);
    const inner = withoutFrame(image, FRAME + 4);
    const light = pixelsMatching(image, claro, { inside: inner });
    const firstLineBoxes = FIRST_LINE_OF_LONGEST.replaceAll(' ', '').length;
    const expected = firstLineBoxes * KIT_FONT_GLYPH_IN_EM.width * FIRST_LINE_PX * KIT_FONT_GLYPH_IN_EM.height * FIRST_LINE_PX;
    assert.ok(light.length > expected * 0.9, `${light.length} pixels of the light color, at least ${Math.round(expected * 0.9)} expected from the Kit font`);
    assert.ok(pixelsMatching(image, escuro, { inside: inner, tolerance: 12 }).length > 5000, 'the outline and the text in the box in the dark color');

    const box = boundsOf(boxPixels(image, layout));
    assert.ok(box.x1 > 1100, `the phrase ends at ${box.x1}: it is not the longest one`);
    assert.ok(box.x0 >= FRAME + 10 && box.x1 <= 1280 - FRAME - 10 && box.y0 >= FRAME + 10 && box.y1 <= 720 - FRAME - 10, JSON.stringify(box));
  });

  test(`${layout}: a phrase one letter longer than the longest is refused as text-does-not-fit, and the thumbnail it redoes keeps the file it had`, needsRender, () => {
    const made = miniatura(request(layout)).out;
    assert.equal(made.made, true, JSON.stringify(made));
    const kept = fs.readFileSync(thumbnailOf(1));
    const before = filesUnder(fixture.video);

    const refused = miniatura(request(layout, { frase: ONE_LETTER_TOO_LONG })).out;
    assert.equal(refused.made, false, JSON.stringify(refused));
    assert.equal(refused.reason, 'text-does-not-fit', JSON.stringify(refused));
    assert.deepEqual(filesUnder(fixture.video), before);
    assert.deepEqual(fs.readFileSync(thumbnailOf(1)), kept);
  });
}

test('objeto-gigante puts the phrase and the shadow at the top left, and leaves the rest of the art as it is', needsRender, () => {
  assert.equal(miniatura(request('objeto-gigante')).out.made, true);
  const image = imageOf();
  const artLuma = lumaOf(rgbOf(ART_COLOR));
  assert.ok(lumaOf(pixelAt(image, 30, 30)) < artLuma * 0.5, 'the top left corner is not darker than the art');
  assert.ok(Math.abs(lumaOf(pixelAt(image, 30, 690)) - artLuma) < artLuma * 0.1, 'the lower left changed');
  assert.ok(Math.abs(lumaOf(pixelAt(image, 1240, 690)) - artLuma) < artLuma * 0.1, 'the far corner changed');
  const box = boundsOf(boxPixels(image, 'objeto-gigante'));
  assert.ok(box.y1 < 0.5 * 720, `the box ends at ${box.y1}, past the middle of the frame`);
});

test('antes-e-depois shows the left half without color, the right half as it is, and a divider and a badge in the accent color between them', needsRender, () => {
  assert.equal(miniatura(request('antes-e-depois')).out.made, true);
  const image = imageOf();
  const [red, green, blue] = pixelAt(image, 200, 100);
  assert.ok(Math.max(red, green, blue) - Math.min(red, green, blue) <= 8, `the left half still has color: ${[red, green, blue]}`);
  assert.ok(isNear(pixelAt(image, 1000, 100), ART_COLOR, 30), 'the right half is not the art');
  assert.ok(isNear(pixelAt(image, 640, 100), destaque, 30), 'no divider at the middle of the frame');
  assert.ok(isNear(pixelAt(image, 612, 360), destaque, 30), 'no badge at the center of the frame');
  assert.equal(isNear(pixelAt(image, 615, 100), destaque, 30), false, 'the divider is wider than a bar');
  assert.equal(isNear(pixelAt(image, 665, 100), destaque, 30), false, 'the divider is wider than a bar');
});

const ringCenterOf = (detalhe) => {
  assert.equal(miniatura(request('documento', { detalhe })).out.made, true);
  const image = imageOf();
  const bounds = boundsOf(pixelsMatching(image, destaque, { inside: { x0: 480, y0: 100, x1: 1250, y1: 330 } }));
  return { x: (bounds.x0 + bounds.x1) / 2, y: (bounds.y0 + bounds.y1) / 2, width: bounds.x1 - bounds.x0 };
};

test('documento shows the archive document over the darkened art, and circles the detail it was told, moving the ring across the document with it', needsRender, () => {
  const left = ringCenterOf({ x: 0.25, y: 0.25 });
  const right = ringCenterOf({ x: 0.75, y: 0.25 });
  const image = imageOf();
  assert.ok(isNear(pixelAt(image, 870, 360), DOCUMENT_COLOR, 30), 'the document is not at the right of the frame');
  assert.ok(lumaOf(pixelAt(image, 60, 60)) < lumaOf(rgbOf(DOCUMENT_COLOR)) * 0.6, 'the art around the document is not darkened');
  assert.ok(Math.abs(left.width - 2 * RING_RADIUS) < 30, `the ring is ${left.width} px wide`);
  assert.ok(right.x - left.x > 300 && right.x - left.x < 420, `the ring moved ${right.x - left.x} px for half of the document`);
  assert.ok(Math.abs(right.y - left.y) < 30, 'the ring moved up or down');
});

test('mapa marks the place it was told in the accent color: a dot inside a ring, with the map showing between them', needsRender, () => {
  const place = { x: 0.7, y: 0.3 };
  assert.equal(miniatura(request('mapa', { detalhe: place })).out.made, true);
  const image = imageOf();
  const center = { x: Math.round(place.x * 1280), y: Math.round(place.y * 720) };
  assert.ok(isNear(pixelAt(image, center.x, center.y), destaque, 30), 'no dot at the place');
  assert.ok(isNear(pixelAt(image, center.x + RING_RADIUS, center.y), destaque, 30), 'no ring around the place');
  assert.ok(isNear(pixelAt(image, center.x - RING_RADIUS, center.y), destaque, 30), 'the ring is not round');
  assert.ok(Math.abs(lumaOf(pixelAt(image, center.x + 38, center.y)) - lumaOf(rgbOf(ART_COLOR))) < lumaOf(rgbOf(ART_COLOR)) * 0.35, 'the map does not show between the dot and the ring');
});

test('nothing is left behind by any thumbnail of any layout: no work folder, no partial file', needsRender, () => {
  assert.deepEqual(filesUnder(fixture.video).filter((file) => file.startsWith('construcao/miniatura') || file.endsWith('.partial')), []);
});

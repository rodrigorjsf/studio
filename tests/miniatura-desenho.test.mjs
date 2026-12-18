import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import { filesUnder } from './support/files-under.mjs';
import {
  ART, ART_COLOR, ESTILO, PROJETO, VIDEO, videoComEstilo,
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

let fixture = null;

before(async () => {
  if (needsRender.skip) return;
  fixture = videoComEstilo({ withTemplate: true });
  await seedSharedBundle(fixture.dir);
});

const request = (overrides = {}) => ({
  numero: 1, origem: 'gerada', arquivo: ART, layout: 'colagem', frase: 'Plínio viu tudo', ...overrides,
});

const miniatura = (input, target = fixture) => run('miniatura', target.dir, PROJETO, VIDEO, JSON.stringify(input), tools.ffmpeg, tools.ffprobe);

const thumbnailOf = (numero, target = fixture) => path.join(target.video, 'entrega', `miniatura-${numero}.jpg`);

const imageOf = (numero) => pixelsOf(thumbnailOf(numero), SIZE);

test('with a style in the Kit the command writes a 1280 by 720 JPEG under 2 MB that carries the phrase in the Kit font and colors', needsRender, () => {
  const { code, out } = miniatura(request());
  assert.equal(code, 0);
  assert.equal(out.made, true, JSON.stringify(out));
  assert.equal(out.arquivo, 'entrega/miniatura-1.jpg');
  assert.equal(out.layout, 'colagem');
  assert.equal(out.frase, 'Plínio viu tudo');
  const file = thumbnailOf(1);
  assert.deepEqual(streamsOf(file, 'codec_name,width,height').map(({ codec_name: codec, width, height }) => ({ codec, width, height })), [{ codec: 'mjpeg', width: 1280, height: 720 }]);
  assert.equal(out.bytes, fs.statSync(file).size);
  assert.ok(out.bytes < 2 * 1024 * 1024);

  const image = imageOf(1);
  const inner = withoutFrame(image, FRAME + 4);
  const light = pixelsMatching(image, claro, { inside: inner });
  const solidBoxesOfLine = 'Plínio viu'.replaceAll(' ', '').length;
  const expected = solidBoxesOfLine * KIT_FONT_GLYPH_IN_EM.width * FIRST_LINE_PX * KIT_FONT_GLYPH_IN_EM.height * FIRST_LINE_PX;
  assert.ok(light.length > expected * 0.9 && light.length < expected * 1.1, `${light.length} pixels of the light color, ${Math.round(expected)} expected from the Kit font`);
  assert.ok(pixelsMatching(image, destaque, { inside: inner }).length > 20000, 'the box in the accent color');
  assert.ok(pixelsMatching(image, escuro, { inside: inner, tolerance: 12 }).length > 5000, 'the outline and the text in the box in the dark color');
});

test('the frame is the accent color all around, FRAME pixels wide, and the art shows inside it', needsRender, () => {
  miniatura(request());
  const image = imageOf(1);
  for (const [x, y] of [[3, 360], [1276, 360], [640, 3], [640, 716], [3, 3], [1276, 716]]) assert.ok(isNear(pixelAt(image, x, y), destaque, 30), `(${x}, ${y}) is not the accent color`);
  for (const [x, y] of [[FRAME + 6, 200], [1280 - FRAME - 7, 360], [640, FRAME + 6]]) assert.ok(isNear(pixelAt(image, x, y), ART_COLOR, 30), `(${x}, ${y}) does not show the art`);
});

test('the lower left is darkened under the text and the rest of the art is left as it is', needsRender, () => {
  miniatura(request());
  const image = imageOf(1);
  const artLuma = lumaOf(rgbOf(ART_COLOR));
  assert.ok(lumaOf(pixelAt(image, 24, 700)) < artLuma * 0.5, 'the corner of the dark area is not darker than the art');
  assert.ok(Math.abs(lumaOf(pixelAt(image, 1240, 40)) - artLuma) < artLuma * 0.1, 'the far corner changed');
  for (const [x, y] of [[300, 362], [918, 650], [918, 400]]) assert.ok(Math.abs(lumaOf(pixelAt(image, x, y)) - artLuma) < artLuma * 0.1, `the shadow still shows at the edge of the dark area, at (${x}, ${y})`);
});

test('the text sits inside the dark area, in the Kit fonts solid boxes, and tilts up to the right by the Kit angle', needsRender, () => {
  miniatura(request());
  const image = imageOf(1);
  const inner = withoutFrame(image, FRAME + 4);
  const texto = boundsOf([...pixelsMatching(image, claro, { inside: inner }), ...pixelsMatching(image, destaque, { inside: inner })]);
  const area = ESTILO.areaEscura;
  assert.ok(texto.x0 >= area.x * 1280 && texto.x1 <= (area.x + area.largura) * 1280, JSON.stringify(texto));
  assert.ok(texto.y0 >= area.y * 720 && texto.y1 <= (area.y + area.altura) * 720, JSON.stringify(texto));

  const bottomOf = (x) => Math.max(...pixelsMatching(image, destaque, { inside: { x0: x, x1: x + 1, y0: 360, y1: 700 } }).map(({ y }) => y));
  const rise = bottomOf(60) - bottomOf(300);
  const expected = 240 * Math.tan((2.5 * Math.PI) / 180);
  assert.ok(Math.abs(rise - expected) < 4, `the box bottom rises ${rise} px over 240 px, ${expected.toFixed(1)} expected`);
});

test('a thumbnail that cannot hold the phrase is refused as text-does-not-fit and nothing is left', needsRender, () => {
  const before = filesUnder(fixture.video);
  const kept = fs.readFileSync(thumbnailOf(1));
  const { out } = miniatura(request({ frase: 'Plínio viu extraordinárias descobertas' }));
  assert.equal(out.made, false, JSON.stringify(out));
  assert.equal(out.reason, 'text-does-not-fit', JSON.stringify(out));
  assert.match(out.message, /past the right/);
  assert.deepEqual(fs.readFileSync(thumbnailOf(1)), kept);
  assert.deepEqual(filesUnder(fixture.video).filter((file) => !before.includes(file)), []);
  assert.equal(fs.existsSync(path.join(fixture.video, 'construcao')), false);
});

const LONGEST_PHRASE = 'O que ninguém contava';
const ONE_LETTER_TOO_LONG = 'O que ninguém contavam';

test('the longest phrase accepted stays inside the frame and the one a letter longer is refused', needsRender, () => {
  const { out } = miniatura(request({ frase: LONGEST_PHRASE }));
  assert.equal(out.made, true, JSON.stringify(out));
  const image = imageOf(1);
  const inner = withoutFrame(image, FRAME + 4);
  const drawn = boundsOf([...pixelsMatching(image, claro, { inside: inner }), ...pixelsMatching(image, destaque, { inside: inner })]);
  assert.ok(drawn.x1 > 1100, `the phrase ends at ${drawn.x1}: it is not the longest one`);
  assert.ok(drawn.x0 >= FRAME + 10 && drawn.x1 <= 1280 - FRAME - 10 && drawn.y0 >= FRAME + 10 && drawn.y1 <= 720 - FRAME - 10, JSON.stringify(drawn));

  const refused = miniatura(request({ frase: ONE_LETTER_TOO_LONG })).out;
  assert.equal(refused.reason, 'text-does-not-fit', JSON.stringify(refused));
  assert.deepEqual(imageOf(1), image);
});

test('a phrase typed with combining accents is drawn exactly as the same phrase with composed accents', needsRender, () => {
  const composed = miniatura(request({ frase: 'Ação óbvia, útil já' })).out;
  const composedBytes = fs.readFileSync(thumbnailOf(1));
  const decomposed = miniatura(request({ frase: 'Ação óbvia, útil já'.normalize('NFD') })).out;

  assert.equal(composed.made, true, JSON.stringify(composed));
  assert.equal(decomposed.made, true, JSON.stringify(decomposed));
  assert.equal(decomposed.frase, composed.frase);
  assert.deepEqual(fs.readFileSync(thumbnailOf(1)), composedBytes);
});

test('an archive photograph still enters through the Registro de licenças, is drawn under the phrase, and its credit reaches the description', needsRender, () => {
  solidImage(path.join(fixture.video, 'ativos', 'retrato.png'), '#7A5C3A', '800x600');
  const unrecorded = filesUnder(fixture.video);
  const refused = miniatura(request({ origem: 'arquivo', arquivo: `videos/${VIDEO}/ativos/retrato.png` })).out;
  assert.equal(refused.reason, 'unrecorded-asset', JSON.stringify(refused));
  assert.deepEqual(filesUnder(fixture.video), unrecorded);

  recordAsset(fixture.dir, 'ativos/retrato.png', 1);
  const { out } = miniatura(request({ origem: 'arquivo', arquivo: `videos/${VIDEO}/ativos/retrato.png` }));
  assert.equal(out.made, true, JSON.stringify(out));
  assert.equal(out.registro, 'L001');
  assert.deepEqual(run('bloco-de-creditos', fixture.dir, PROJETO, VIDEO).out.linhas, ['Imagem 1, domínio público']);
  const registro = JSON.parse(fs.readFileSync(path.join(fixture.dir, 'projetos', PROJETO, 'licencas.json'), 'utf8'));
  assert.deepEqual(registro.entradas[0].colocacoes.map(({ onde }) => onde), ['cena 1', 'miniatura 1']);

  const image = imageOf(1);
  assert.ok(pixelsMatching(image, claro, { inside: withoutFrame(image, FRAME + 4) }).length > 10000);
  assert.ok(isNear(pixelAt(image, 1000, 200), '#7A5C3A', 60), 'the photograph shows around the phrase');
});

test('nothing is left behind by any thumbnail drawn or refused: no work folder, no partial file', needsRender, () => {
  assert.deepEqual(filesUnder(fixture.video).filter((file) => file.startsWith('construcao/miniatura') || file.endsWith('.partial')), []);
});

test('an Estúdio whose Root.tsx does not register the thumbnail composition refuses with what to add, and leaves no file', needsRender, () => {
  const old = videoComEstilo({ withTemplate: true });
  const root = path.join(old.dir, 'src', 'Root.tsx');
  fs.writeFileSync(root, fs.readFileSync(root, 'utf8').replace(/ {4}<Folder name="Miniatura">[\s\S]*?<\/Folder>\r?\n\r?\n/, ''));
  const before = filesUnder(old.video);

  const { out } = miniatura(request(), old);
  assert.equal(out.made, false, JSON.stringify(out));
  assert.equal(out.reason, 'no-thumbnail-composition', JSON.stringify(out));
  assert.match(out.message, /atualizar-modelo/);
  assert.deepEqual(filesUnder(old.video), before);
});

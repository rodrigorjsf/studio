import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  canalAprovado, cleanup, projetoDir, readKit, run,
} from './support/narrado.mjs';
import { estudioComTemplate } from './support/construcao.mjs';
import {
  ALL_LAYOUTS, ESTILO, PROJETO, editKit, installKitFont,
} from './support/miniatura.mjs';
import { boundsOf, pixelsMatching, pixelsOf, withoutFrame } from './support/pixels.mjs';
import { seedSharedBundle } from './support/shared-bundle.mjs';
import { needsRender, streamsOf, tools } from './support/tools.mjs';

export const resourceClasses = ['render'];

after(cleanup);

const SIZE = { width: 1280, height: 720 };
const { claro, escuro, destaque } = ESTILO.cores;
const FRAME = ESTILO.moldura;
const KIT_FONT_GLYPH_IN_EM = { width: 0.44, height: 0.72 };
const FIRST_LINE_PX = 118;
const SAMPLE_FIRST_LINE = 'Seu título';
const json = (value) => JSON.stringify(value);

async function estudioComEstilo() {
  const dir = canalAprovado(PROJETO, estudioComTemplate());
  installKitFont(dir);
  editKit(dir, { canal: { miniatura: ESTILO } });
  await seedSharedBundle(dir);
  return dir;
}

const exemplo = (dir, request) => run('exemplo-de-miniatura', dir, PROJETO, json(request), tools.ffmpeg, tools.ffprobe).out;

const aprovarLayout = (dir, layout) => run('aprovar-layout', dir, PROJETO, json({ layout })).out;

const exampleFileOf = (dir, layout) => path.join(projetoDir(dir, PROJETO), 'exemplos-de-miniatura', `${layout}.jpg`);

test('each layout is drawn as an example with the Kit font and colors over a sample picture, and its file is kept beside the Projeto', needsRender, async () => {
  const dir = await estudioComEstilo();
  for (const layout of ALL_LAYOUTS) {
    const answer = exemplo(dir, { layout });
    assert.equal(answer.drawn, true, json(answer));
    assert.equal(answer.layout, layout);
    assert.equal(answer.aprovado, false);
    assert.equal(answer.arquivo, `projetos/${PROJETO}/exemplos-de-miniatura/${layout}.jpg`);
    const file = exampleFileOf(dir, layout);
    assert.deepEqual(streamsOf(file, 'codec_name,width,height').map(({ codec_name: codec, width, height }) => ({ codec, width, height })), [{ codec: 'mjpeg', width: 1280, height: 720 }]);
    assert.equal(answer.bytes, fs.statSync(file).size);
    assert.ok(answer.bytes < 2 * 1024 * 1024);

    const image = pixelsOf(file, SIZE);
    const inner = withoutFrame(image, FRAME + 4);
    const firstLineBoxes = SAMPLE_FIRST_LINE.replaceAll(' ', '').length;
    const expected = firstLineBoxes * KIT_FONT_GLYPH_IN_EM.width * FIRST_LINE_PX * KIT_FONT_GLYPH_IN_EM.height * FIRST_LINE_PX;
    assert.ok(pixelsMatching(image, claro, { inside: inner }).length > expected * 0.9, `${layout}: the light color of the Kit is not in the example`);
    assert.ok(pixelsMatching(image, destaque, { inside: inner }).length > 20000, `${layout}: the accent color of the Kit is not in the example`);
    assert.ok(pixelsMatching(image, escuro, { inside: inner, tolerance: 12 }).length > 5000, `${layout}: the dark color of the Kit is not in the example`);
    assert.ok(boundsOf(pixelsMatching(image, destaque, { inside: inner })).x1 < 1280 - FRAME, `${layout}: the text leaves the frame`);
  }
  assert.deepEqual(fs.readdirSync(path.join(projetoDir(dir, PROJETO), 'exemplos-de-miniatura')).filter((name) => !name.endsWith('.jpg') && name !== 'exemplos.json'), []);
});

test('a layout enters the Kit only after the example is drawn and she approves it, and then editar-kit accepts it', needsRender, async () => {
  const dir = await estudioComEstilo();
  assert.equal(aprovarLayout(dir, 'mapa').reason, 'no-example');
  assert.equal(exemplo(dir, { layout: 'mapa' }).drawn, true);
  assert.deepEqual(readKit(dir, PROJETO).canal.miniatura.layouts, ['colagem']);

  const approved = aprovarLayout(dir, 'mapa');
  assert.equal(approved.approved, true, json(approved));
  assert.deepEqual(approved.layouts, ['colagem', 'mapa']);
  assert.deepEqual(readKit(dir, PROJETO).canal.miniatura.layouts, ['colagem', 'mapa']);
  assert.deepEqual(run('estado', dir).out.errors, []);

  const again = run('editar-kit', dir, PROJETO, json({ canal: { miniatura: { layouts: ['colagem', 'mapa'] } } })).out;
  assert.equal(again.edited, true, json(again));
  assert.equal(aprovarLayout(dir, 'mapa').reason, 'already-in-kit');
});

test('an example drawn before the Kit style changed is no longer one she approved: it is drawn again first', needsRender, async () => {
  const dir = await estudioComEstilo();
  assert.equal(exemplo(dir, { layout: 'objeto-gigante' }).drawn, true);
  editKit(dir, { canal: { miniatura: { cores: { destaque: '#FFD400' } } } });

  const stale = aprovarLayout(dir, 'objeto-gigante');
  assert.equal(stale.approved, false);
  assert.equal(stale.reason, 'stale-example');
  assert.deepEqual(readKit(dir, PROJETO).canal.miniatura.layouts, ['colagem']);

  assert.equal(exemplo(dir, { layout: 'objeto-gigante' }).drawn, true);
  assert.equal(aprovarLayout(dir, 'objeto-gigante').approved, true);
});

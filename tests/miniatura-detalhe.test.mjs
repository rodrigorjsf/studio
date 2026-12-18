import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, run } from './support/narrado.mjs';
import { filesUnder } from './support/files-under.mjs';
import {
  ALL_LAYOUTS, ART, PROJETO, VIDEO, videoComEstilo,
} from './support/miniatura.mjs';
import { needsFfmpeg, tools } from './support/tools.mjs';

after(cleanup);

const DETAIL = { x: 0.5, y: 0.25 };

const request = (layout, overrides = {}) => ({
  numero: 1, origem: 'gerada', arquivo: ART, layout, frase: 'Plínio viu tudo', ...overrides,
});

function refusedAndNothingLeft(fixture, input, reason) {
  const before = filesUnder(fixture.video);
  const { out } = run('miniatura', fixture.dir, PROJETO, VIDEO, JSON.stringify(input), tools.ffmpeg, tools.ffprobe);
  assert.equal(out.made, false, JSON.stringify(out));
  assert.equal(out.reason, reason, JSON.stringify(out));
  assert.deepEqual(filesUnder(fixture.video), before);
  return out;
}

test('a generated image is refused as the document of the documento layout, and no file is made', needsFfmpeg, () => {
  const out = refusedAndNothingLeft(videoComEstilo({ layouts: ALL_LAYOUTS }), request('documento', { detalhe: DETAIL }), 'generated-document');
  assert.match(out.message, /real archive item/);
});

for (const layout of ['documento', 'mapa']) {
  test(`${layout} circles a detail, so a request with no detalhe is refused as invalid-input`, needsFfmpeg, () => {
    const out = refusedAndNothingLeft(videoComEstilo({ layouts: ALL_LAYOUTS }), request(layout, { origem: layout === 'documento' ? 'arquivo' : 'gerada' }), 'invalid-input');
    assert.match(out.message, /detalhe/);
  });

  test(`${layout}: a detalhe outside the picture is refused as invalid-input`, needsFfmpeg, () => {
    const fixture = videoComEstilo({ layouts: ALL_LAYOUTS });
    for (const detalhe of [{ x: 1.5, y: 0.5 }, { x: 0.5 }, { x: '0.5', y: 0.5 }, [0.5, 0.5]]) {
      refusedAndNothingLeft(fixture, request(layout, { origem: layout === 'documento' ? 'arquivo' : 'gerada', detalhe }), 'invalid-input');
    }
  });
}

for (const layout of ['colagem', 'objeto-gigante', 'antes-e-depois']) {
  test(`${layout} circles no detail, so a detalhe is refused as invalid-input`, needsFfmpeg, () => {
    refusedAndNothingLeft(videoComEstilo({ layouts: ALL_LAYOUTS }), request(layout, { detalhe: DETAIL }), 'invalid-input');
  });
}

test('with no style in the Kit a detalhe is refused like a layout and a phrase: no-thumbnail-style', needsFfmpeg, () => {
  refusedAndNothingLeft(videoComEstilo({ estilo: null }), { numero: 1, origem: 'gerada', arquivo: ART, detalhe: DETAIL }, 'no-thumbnail-style');
});

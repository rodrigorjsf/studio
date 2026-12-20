import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import {
  PLAIN_PACKAGING, PROJETO, REQUEST, VIDEO, register, videoToPackage,
} from './support/embalagem.mjs';
import { MINIATURAS, folha } from './support/folha.mjs';
import { filesUnder } from './support/files-under.mjs';

after(cleanup);

const noRequest = (dir) => run('folha-de-publicacao', dir, PROJETO, VIDEO).out;
const sheetFile = (video) => path.join(video, 'entrega', 'folha-de-publicacao.md');

function packagedVideo() {
  const fixture = videoToPackage({ status: 'Aprovado', thumbnails: MINIATURAS });
  assert.equal(register(fixture.dir, PLAIN_PACKAGING).registered, true);
  return fixture;
}

test('the sheet is generated after the build from the packaging recorded during it, with no request at all', () => {
  const { dir, video } = packagedVideo();
  const out = noRequest(dir);

  assert.equal(out.generated, true, JSON.stringify(out));
  assert.deepEqual(out.titulos, REQUEST.titulos);
  assert.deepEqual(out.tags, REQUEST.tags);
  assert.equal(out.categoria, REQUEST.categoria);
  assert.deepEqual(out.miniaturas, MINIATURAS);
  const text = fs.readFileSync(sheetFile(video), 'utf8').replace(/\r\n/g, '\n');
  for (const title of REQUEST.titulos) assert.ok(text.includes(title), title);
  assert.ok(text.includes(REQUEST.resumo));
});

test('the request of the Diretor is accepted when it is the packaging recorded, and the sheet is the same one', () => {
  const { dir, video } = packagedVideo();
  const request = { ...REQUEST, titulos: REQUEST.titulos.map((title) => ` ${title} `) };
  assert.equal(folha(dir, request).out.generated, true);
  const withRequest = fs.readFileSync(sheetFile(video), 'utf8');
  assert.equal(noRequest(dir).generated, true);
  assert.equal(fs.readFileSync(sheetFile(video), 'utf8'), withRequest);
});

for (const [name, change] of [
  ['another title', { titulos: ['Outro título completamente novo', REQUEST.titulos[1], REQUEST.titulos[2]] }],
  ['another summary', { resumo: 'Um resumo que o Diretor escreveu por conta própria.' }],
  ['other tags', { tags: ['uma', 'duas', 'três', 'quatro', 'cinco'] }],
  ['another category', { categoria: 'Ciência e tecnologia' }],
]) {
  test(`a request with ${name} is refused as packaging-differs, and no sheet is written`, () => {
    const { dir, video } = packagedVideo();
    const before = filesUnder(video);
    const out = folha(dir, { ...REQUEST, ...change }).out;

    assert.equal(out.generated, false, JSON.stringify(out));
    assert.equal(out.reason, 'packaging-differs');
    assert.match(out.message, /registrar-embalagem/);
    assert.deepEqual(filesUnder(video), before);
  });
}

test('with no packaging recorded the sheet takes the request of the Diretor as it always did, and no request is refused as no-embalagem', () => {
  const { dir, video } = videoToPackage({ status: 'Aprovado', thumbnails: MINIATURAS });
  const refused = noRequest(dir);
  assert.deepEqual([refused.generated, refused.reason], [false, 'no-embalagem']);
  assert.equal(fs.existsSync(sheetFile(video)), false);

  assert.equal(folha(dir).out.generated, true);
});

test('a request that breaks a rule is refused as invalid-input before the packaging is read, and an unknown Vídeo is refused with no request', () => {
  const { dir } = packagedVideo();
  const out = folha(dir, { ...REQUEST, titulos: ['um', 'dois'] }).out;
  assert.deepEqual([out.generated, out.reason], [false, 'invalid-input']);
  assert.equal(run('folha-de-publicacao', dir, PROJETO, 'Não existe').out.reason, 'unknown-video');
});

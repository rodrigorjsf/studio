import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  canalAprovado, canalNarrado, cleanup, gravadoAprovado, kitFile, readKit, run,
} from './support/narrado.mjs';
import { filesUnder } from './support/files-under.mjs';
import { ESTILO, PROJETO, editKit, installKitFont } from './support/miniatura.mjs';
import { tools } from './support/tools.mjs';

after(cleanup);

const NEW_LAYOUTS = ['colagem', 'objeto-gigante'];
const json = (value) => JSON.stringify(value);

function kitWithStyle() {
  const dir = canalAprovado(PROJETO);
  installKitFont(dir);
  editKit(dir, { canal: { miniatura: ESTILO } });
  return dir;
}

const editWith = (dir, miniatura) => run('editar-kit', dir, PROJETO, json({ canal: { miniatura } })).out;

const exemplo = (dir, request, projeto = PROJETO) => run('exemplo-de-miniatura', dir, projeto, json(request), tools.ffmpeg, tools.ffprobe).out;

const aprovarLayout = (dir, request, projeto = PROJETO) => run('aprovar-layout', dir, projeto, json(request)).out;

test('a layout other than the collage enters the Kit only through the approval of its example: editar-kit refuses it and changes nothing', () => {
  const dir = kitWithStyle();
  const before = fs.readFileSync(kitFile(dir, PROJETO), 'utf8');
  const answer = editWith(dir, { layouts: NEW_LAYOUTS });

  assert.equal(answer.edited, false);
  assert.equal(answer.reason, 'layout-not-approved');
  assert.deepEqual(answer.layouts, ['objeto-gigante']);
  assert.match(answer.message, /example/);
  assert.equal(fs.readFileSync(kitFile(dir, PROJETO), 'utf8'), before);
});

test('the collage she approved enters the Kit with the style, with no example', () => {
  const dir = canalAprovado(PROJETO);
  installKitFont(dir);

  assert.equal(editWith(dir, ESTILO).edited, true);
  assert.deepEqual(readKit(dir, PROJETO).canal.miniatura.layouts, ['colagem']);
});

test('a Kit that lists a layout with no approved example is not approved by aprovar-kit, and the answer names the layout', () => {
  const dir = canalNarrado(PROJETO);
  installKitFont(dir);
  const kit = readKit(dir, PROJETO);
  kit.canal.miniatura = { ...ESTILO, layouts: ['colagem', 'mapa'] };
  fs.writeFileSync(kitFile(dir, PROJETO), JSON.stringify(kit));
  const answer = run('aprovar-kit', dir, PROJETO).out;

  assert.equal(answer.approved, false, json(answer));
  assert.equal(answer.reason, 'invalid');
  assert.ok(answer.errors.some((message) => message.includes('mapa') && message.includes('example')), json(answer.errors));
});

test('the automatic approval never approves a layout, whatever her Autonomia', () => {
  const dir = kitWithStyle();

  assert.deepEqual(run('aprovar-automatico', dir, PROJETO, 'Pompeia', 'layout', json({ decisao: 'aprovei o mapa' })).out, { approved: false, reason: 'never-automatic', gate: 'layout' });
});

test('aprovar-layout refuses a layout whose example was never drawn, and the Kit is not changed', () => {
  const dir = kitWithStyle();
  const before = fs.readFileSync(kitFile(dir, PROJETO), 'utf8');
  const answer = aprovarLayout(dir, { layout: 'mapa' });

  assert.equal(answer.approved, false);
  assert.equal(answer.reason, 'no-example');
  assert.equal(fs.readFileSync(kitFile(dir, PROJETO), 'utf8'), before);
});

test('aprovar-layout and exemplo-de-miniatura take only a layout the studio draws', () => {
  const dir = kitWithStyle();

  for (const request of [{ layout: 'zigzag' }, { layout: 7 }, {}]) {
    assert.equal(aprovarLayout(dir, request).reason, request.layout === 'zigzag' ? 'unknown-layout' : 'invalid-input', json(request));
    assert.equal(exemplo(dir, request).reason, request.layout === 'zigzag' ? 'unknown-layout' : 'invalid-input', json(request));
  }
  assert.deepEqual(aprovarLayout(dir, { layout: 'zigzag' }).layouts, ['colagem', 'objeto-gigante', 'antes-e-depois', 'documento', 'mapa']);
});

test('an example is drawn only for a Kit that has a thumbnail style, and nothing is left behind', () => {
  const dir = canalAprovado(PROJETO);
  const before = filesUnder(dir);
  const answer = exemplo(dir, { layout: 'mapa' });

  assert.equal(answer.drawn, false);
  assert.equal(answer.reason, 'no-thumbnail-style');
  assert.deepEqual(filesUnder(dir), before);
  assert.equal(aprovarLayout(dir, { layout: 'mapa' }).reason, 'no-thumbnail-style');
});

test('an example phrase outside two to four words is refused before anything is drawn', () => {
  const dir = kitWithStyle();
  const before = filesUnder(dir);
  const answer = exemplo(dir, { layout: 'mapa', frase: 'Pompeia' });

  assert.equal(answer.drawn, false);
  assert.equal(answer.reason, 'invalid-phrase');
  assert.deepEqual(filesUnder(dir), before);
});

test('an example takes a detalhe only for a layout that circles one, and inside the picture, before anything is drawn', () => {
  const dir = kitWithStyle();
  const before = filesUnder(dir);

  for (const request of [{ layout: 'colagem', detalhe: { x: 0.5, y: 0.5 } }, { layout: 'mapa', detalhe: { x: 1.5, y: 0.5 } }, { layout: 'documento', detalhe: [0.5, 0.5] }]) {
    const answer = exemplo(dir, request);
    assert.equal(answer.drawn, false, json(request));
    assert.equal(answer.reason, 'invalid-input', json(request));
    assert.match(answer.message, /detalhe/);
  }
  assert.deepEqual(filesUnder(dir), before);
});

test('only a Narrado Projeto has thumbnails: a Gravado one is refused', () => {
  const dir = canalAprovado(PROJETO);
  gravadoAprovado(dir, 'Minha Empresa');

  assert.equal(exemplo(dir, { layout: 'mapa' }, 'Minha Empresa').reason, 'not-narrado');
  assert.equal(aprovarLayout(dir, { layout: 'mapa' }, 'Minha Empresa').reason, 'not-narrado');
});

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  canalAprovado, cleanup, kitFile, readKit, run, writeKit,
} from './support/narrado.mjs';
import { ESTILO, PROJETO, installKitFont } from './support/miniatura.mjs';

after(cleanup);

const editWith = (dir, miniatura) => run('editar-kit', dir, PROJETO, JSON.stringify({ canal: { miniatura } })).out;

const withEstilo = (change) => {
  const estilo = structuredClone(ESTILO);
  change(estilo);
  return estilo;
};

function kitWithFont() {
  const dir = canalAprovado(PROJETO);
  installKitFont(dir);
  return dir;
}

test('a Kit takes a thumbnail style in its channel block, and estado finds the Kit fine', () => {
  const dir = kitWithFont();
  const answer = editWith(dir, ESTILO);

  assert.equal(answer.edited, true, JSON.stringify(answer));
  assert.deepEqual(readKit(dir, PROJETO).canal.miniatura, ESTILO);
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('a Kit written with the four other layouts besides the collage is read by estado with no error', () => {
  const dir = kitWithFont();
  const kit = readKit(dir, PROJETO);
  kit.canal.miniatura = withEstilo((s) => { s.layouts = ['colagem', 'objeto-gigante', 'antes-e-depois', 'documento', 'mapa']; });
  writeKit(dir, PROJETO, kit);

  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('a Kit with no thumbnail style stays valid and holds no style field', () => {
  const dir = canalAprovado(PROJETO);
  assert.deepEqual(run('estado', dir).out.errors, []);
  assert.equal('miniatura' in readKit(dir, PROJETO).canal, false);
});

for (const [name, estilo, problem] of [
  ['a font with no family', withEstilo((s) => { s.fonte.familia = 5; }), 'canal.miniatura.fonte.familia must be text'],
  ['a weight that is not a font weight', withEstilo((s) => { s.fonte.peso = 'bold'; }), 'canal.miniatura.fonte.peso must be a font weight from 100 to 900'],
  ['a font file outside the kit folder', withEstilo((s) => { s.fonte.arquivo = '../fonte.ttf'; }), 'canal.miniatura.fonte.arquivo must be a path inside the "kit/" folder, like "kit/logo.png"'],
  ['a font file that is not there', withEstilo((s) => { s.fonte.arquivo = 'kit/fontes/falta.ttf'; }), 'canal.miniatura.fonte.arquivo file not found: kit/fontes/falta.ttf'],
  ['a light color that is not a color', withEstilo((s) => { s.cores.claro = 'branco'; }), 'canal.miniatura.cores.claro must be a color like "#1A2B3C"'],
  ['no accent color', withEstilo((s) => { delete s.cores.destaque; }), 'canal.miniatura.cores.destaque is missing'],
  ['dark text that cannot be read on the accent box', withEstilo((s) => { s.cores.escuro = '#FFC800'; }), 'canal.miniatura.cores escuro (#FFC800) and destaque (#FFC400) have less than 3:1 contrast: the phrase in the box could not be read'],
  ['a light line that cannot be told from its outline', withEstilo((s) => { s.cores.claro = '#202020'; }), 'canal.miniatura.cores claro (#202020) and escuro (#101010) have less than 3:1 contrast: the phrase outside the box could not be read'],
  ['a box margin of zero', withEstilo((s) => { s.caixa.margemX = 0; }), 'canal.miniatura.caixa.margemX must be a whole number above 0'],
  ['a frame that is not a whole number', withEstilo((s) => { s.moldura = 2.5; }), 'canal.miniatura.moldura must be a whole number above 0'],
  ['a tilt that is text', withEstilo((s) => { s.inclinacao = 'torto'; }), 'canal.miniatura.inclinacao must be a tilt in degrees from -15 to 15'],
  ['a tilt past 15 degrees', withEstilo((s) => { s.inclinacao = 30; }), 'canal.miniatura.inclinacao must be a tilt in degrees from -15 to 15'],
  ['a dark area that leaves the frame', withEstilo((s) => { s.areaEscura.x = 0.4; }), 'canal.miniatura.areaEscura must stay inside the frame: x plus largura, and y plus altura, are at most 1'],
  ['a dark area with no height', withEstilo((s) => { s.areaEscura.altura = 0; }), 'canal.miniatura.areaEscura.altura must be a fraction of the frame above 0'],
  ['no layouts', withEstilo((s) => { s.layouts = []; }), 'canal.miniatura.layouts must list at least one'],
  ['a layout the studio does not draw', withEstilo((s) => { s.layouts = ['colagem', 'zigzag']; }), 'canal.miniatura.layouts[1] must be one of: colagem, objeto-gigante, antes-e-depois, documento, mapa'],
  ['a layout listed twice', withEstilo((s) => { s.layouts = ['colagem', 'colagem']; }), 'canal.miniatura.layouts must not repeat a value'],
]) {
  test(`an invalid thumbnail style is refused when the Kit is edited, and nothing changes: ${name}`, () => {
    const dir = kitWithFont();
    const before = fs.readFileSync(kitFile(dir, PROJETO), 'utf8');
    const answer = editWith(dir, estilo);

    assert.equal(answer.edited, false);
    assert.equal(answer.reason, 'invalid');
    assert.ok(answer.errors.includes(problem), `${problem} not in ${JSON.stringify(answer.errors)}`);
    assert.equal(fs.readFileSync(kitFile(dir, PROJETO), 'utf8'), before);
  });
}

test('a style written by hand with a missing part is reported by estado', () => {
  const dir = kitWithFont();
  const kit = readKit(dir, PROJETO);
  kit.canal.miniatura = withEstilo((s) => { delete s.moldura; });
  writeKit(dir, PROJETO, kit);

  assert.deepEqual(run('estado', dir).out.errors.map(({ message }) => message), ['canal.miniatura.moldura is missing']);
});

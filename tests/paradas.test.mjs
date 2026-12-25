import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { paradasOf, stillStretches } from '../plugin/estudio/scripts/lib/paradas.mjs';
import { cleanup } from './support/narrado.mjs';
import { ffmpeg, needsFfmpeg, tools } from './support/tools.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

after(cleanup);

const PER_SECOND = 2;
const PARTS = 72;
const flat = (value) => Array(PARTS).fill(value);
// `values`: how light the whole picture is in each half second.
const stretchesOf = (values) => stillStretches(values.map((value) => (Array.isArray(value) ? value : flat(value))), PER_SECOND);
const held = (seconds, value) => Array(seconds * PER_SECOND).fill(value);

test('a picture held for more than three seconds is a still stretch, one held for three or less is not', () => {
  assert.deepEqual(stretchesOf([...held(5, 40), ...held(3, 120), ...held(3, 200)]), [{ inicio: 0, fim: 4.5 }]);
  assert.deepEqual(stretchesOf([...held(3, 40), ...held(3, 120), ...held(3, 200)]), []);
});

test('a slow zoom, which moves every part a little, is still a still stretch', () => {
  const drifting = Array.from({ length: 16 }, (_, index) => flat(100 + index * 0.6));
  assert.deepEqual(stretchesOf(drifting), [{ inicio: 0, fim: 7.5 }]);
});

test('a mark drawn on one part of the picture is a change, though the rest stands still', () => {
  const marked = flat(100);
  marked[30] = 180;
  assert.deepEqual(stretchesOf([...held(2, 100), ...Array(5).fill(marked)]), []);
});

const CENAS = [{ inicio: 0, fim: 6 }, { inicio: 6, fim: 8 }, { inicio: 8, fim: 10 }];

function drawn(name, ...input) {
  const file = path.join(newTemporaryFolder('estudio-paradas-'), name);
  ffmpeg(...input, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', file);
  return file;
}

test('a rendered file is measured, and each still stretch names the shots it crosses', needsFfmpeg, () => {
  const file = drawn('parada.mp4', '-f', 'lavfi', '-i', 'color=c=#303030:s=640x360:r=30:d=7', '-f', 'lavfi', '-i', 'color=c=#D0D0D0:s=640x360:r=30:d=3', '-filter_complex', '[0][1]concat=n=2:v=1');
  const [stretch, ...others] = paradasOf({ ffmpeg: tools.ffmpeg, file, cenas: CENAS });
  assert.deepEqual([stretch.inicio, stretch.cenas, others], [0, [1, 2], []]);
  assert.ok(stretch.fim >= 6 && stretch.fim <= 7, `it ends at ${stretch.fim} s`);
});

test('captions that change over a still picture do not hide that it stands still', needsFfmpeg, () => {
  const flashing = "drawbox=x=0:y=ih*0.72:w=iw:h=ih*0.06:color=white:t=fill:enable='lt(mod(t,1),0.5)'";
  const file = drawn('legenda.mp4', '-f', 'lavfi', '-i', 'color=c=#303030:s=640x360:r=30:d=8', '-vf', flashing);
  const kit = { legendas: { ativas: true, tamanho: 48, posicao: 'inferior' } };
  assert.deepEqual(paradasOf({ ffmpeg: tools.ffmpeg, file, cenas: CENAS }), []);
  assert.equal(paradasOf({ ffmpeg: tools.ffmpeg, file, cenas: CENAS, kit }).length, 1);
});

test('a file that cannot be read answers null, not an empty list', needsFfmpeg, () => {
  assert.equal(paradasOf({ ffmpeg: tools.ffmpeg, file: path.join(newTemporaryFolder('estudio-paradas-'), 'nada.mp4'), cenas: CENAS }), null);
});

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { SIZE, paradasOf, stillStretches } from '../plugin/estudio/scripts/lib/paradas.mjs';
import { cleanup } from './support/narrado.mjs';
import { ffmpeg, needsFfmpeg, tools } from './support/tools.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

after(cleanup);

const PER_SECOND = 2;

// One sampled moment, drawn pixel by pixel: how light each place is.
const picture = (lightAt) => Uint8Array.from({ length: SIZE.width * SIZE.height }, (_, index) => lightAt(index % SIZE.width, Math.floor(index / SIZE.width)));
const flat = (value) => picture(() => value);
const held = (seconds, moment) => Array(seconds * PER_SECOND).fill(moment);
const inside = (x, y, {
  left, top, width, height,
}) => x >= left && x < left + width && y >= top && y < top + height;
// A bright picture full of hard edges, `zoom` times its size.
const crowd = (zoom = 1) => picture((x, y) => {
  const [across, down] = [(x - SIZE.width / 2) / zoom, (y - SIZE.height / 2) / zoom];
  return (Math.floor(across / 16) + Math.floor(down / 12)) % 2 === 0 ? 235 : 60;
});
const withA = (box, under = () => 90) => picture((x, y) => (inside(x, y, box) ? 240 : under(x, y)));

test('a picture held for more than three seconds is a still stretch, one held for three or less is not', () => {
  assert.deepEqual(stillStretches([...held(5, flat(40)), ...held(3, flat(120)), ...held(3, flat(200))]), [{ inicio: 0, fim: 4.5 }]);
  assert.deepEqual(stillStretches([...held(3, flat(40)), ...held(3, flat(120)), ...held(3, flat(200))]), []);
});

test('a slow zoom is still a still stretch however bright the picture is, and a camera that goes into it is not', () => {
  const zoomed = (perSecond) => Array.from({ length: 16 }, (_, index) => crowd(1 + (index / PER_SECOND) * perSecond));
  assert.deepEqual(stillStretches(zoomed(0.01)), [{ inicio: 0, fim: 7.5 }]);
  assert.deepEqual(stillStretches(zoomed(0.12)), []);
});

test('a small label and a thin line that arrive are a change, though the rest stands still', () => {
  const label = {
    left: 12, top: 84, width: 26, height: 4,
  };
  const line = {
    left: 40, top: 50, width: 40, height: 1,
  };
  for (const arrived of [label, line]) assert.deepEqual(stillStretches([...held(3, flat(90)), ...held(3, withA(arrived))]), []);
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

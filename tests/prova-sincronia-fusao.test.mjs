import assert from 'node:assert/strict';
import test from 'node:test';
import { gradualStarts } from '../plugin/estudio/scripts/lib/prova-sincronia.mjs';

const SIDE = 32;
const AREA = SIDE * SIDE;
const FPS = 30;
const SPAN = 15;

// Gray 32x32 frames: the left half dissolves from 0 to 200 over SPAN frames from `start`; the
// right half brightens with it and settles back once the shot has arrived, as a shot whose own
// light moves in its first second does.
function frames(start, count = 90) {
  const buffer = Buffer.alloc(count * AREA);
  for (let frame = 0; frame < count; frame += 1) {
    const t = frame - start;
    const left = t <= 0 ? 0 : Math.min(200, (200 * t) / SPAN);
    const right = t <= 0 ? 0 : t <= 8 ? (200 * t) / 8 : Math.max(0, 200 - (200 * (t - 8)) / 12);
    for (let pixel = 0; pixel < AREA; pixel += 1) buffer[frame * AREA + pixel] = Math.round(pixel % SIDE < SIDE / 2 ? left : right);
  }
  return buffer;
}

test('a dissolve whose change over its whole length peaks before it starts is found at its last unchanged frame', () => {
  const start = 40;
  const found = gradualStarts(frames(start), SPAN);
  assert.ok(found.length > 0);
  assert.deepEqual([...new Set(found.map(({ tempo }) => Math.round(tempo * FPS)))], [start], JSON.stringify(found));
});

test('a still picture with a little noise has no gradual arrival', () => {
  const buffer = Buffer.alloc(90 * AREA);
  for (let index = 0; index < buffer.length; index += 1) buffer[index] = 100 + (index * 7919 % 3);
  assert.deepEqual(gradualStarts(buffer, SPAN), []);
});

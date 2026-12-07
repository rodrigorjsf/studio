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

test('a dissolve whose change over its whole length peaks before it starts is found where it starts, within a frame, and never before', () => {
  const start = 40;
  const found = gradualStarts(frames(start), SPAN);
  const strongest = found.reduce((best, entry) => (entry.pontuacao > best.pontuacao ? entry : best));
  assert.ok([start, start + 1].includes(Math.round(strongest.tempo * FPS)), JSON.stringify(found));
  assert.ok(found.every(({ tempo }) => Math.round(tempo * FPS) >= start), JSON.stringify(found));
});

test('a still picture with a little noise has no gradual arrival', () => {
  const buffer = Buffer.alloc(90 * AREA);
  for (let index = 0; index < buffer.length; index += 1) buffer[index] = 100 + (index * 7919 % 3);
  assert.deepEqual(gradualStarts(buffer, SPAN), []);
});

// A slow dissolve between two photos of similar tone, under fine grain and the short flickers of
// film dust that come every second or so before it.
function grainyDissolve(start, count = 90) {
  const buffer = Buffer.alloc(count * AREA);
  let seed = 7;
  const grain = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return (seed % 3) - 1;
  };
  const flicker = (frame) => ([22, 23, 24, 31, 32, 33].includes(frame) ? (frame % 2 === 0 ? 3 : -3) : 0);
  for (let frame = 0; frame < count; frame += 1) {
    const share = Math.min(1, Math.max(0, (frame - start) / SPAN));
    for (let pixel = 0; pixel < AREA; pixel += 1) {
      const from = pixel % 3 === 0 ? 90 : 120;
      const to = pixel % 2 === 0 ? 150 : 80;
      buffer[frame * AREA + pixel] = Math.round(from + (to - from) * share + grain() + flicker(frame));
    }
  }
  return buffer;
}

test('film grain in the outgoing shot never pulls a dissolve that starts on its word early', () => {
  const start = 40;
  const found = gradualStarts(grainyDissolve(start), SPAN);
  assert.ok(found.length > 0);
  for (const { tempo } of found) {
    const frame = Math.round(tempo * FPS);
    assert.ok(frame >= start && frame <= start + 2, JSON.stringify(found));
  }
});

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { tools } from './tools.mjs';

const CHANNELS = 3;

export function pixelsOf(file, { width, height }) {
  const decoded = spawnSync(tools.ffmpeg, ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer', maxBuffer: 256 * 1024 * 1024 });
  assert.equal(decoded.status, 0, String(decoded.stderr));
  assert.equal(decoded.stdout.length, width * height * CHANNELS);
  return { width, height, data: decoded.stdout };
}

export const rgbOf = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

export const pixelAt = ({ width, data }, x, y) => [...data.subarray((y * width + x) * CHANNELS, (y * width + x) * CHANNELS + CHANNELS)];

export const lumaOf = ([red, green, blue]) => 0.2126 * red + 0.7152 * green + 0.0722 * blue;

export const isNear = (pixel, hex, tolerance = 40) => rgbOf(hex).every((channel, index) => Math.abs(pixel[index] - channel) <= tolerance);

export function pixelsMatching(image, hex, { tolerance = 40, inside = { x0: 0, y0: 0, x1: image.width, y1: image.height } } = {}) {
  const [red, green, blue] = rgbOf(hex);
  const matching = [];
  for (let y = inside.y0; y < inside.y1; y += 1) {
    for (let x = inside.x0; x < inside.x1; x += 1) {
      const at = (y * image.width + x) * CHANNELS;
      const { data } = image;
      if (Math.abs(data[at] - red) <= tolerance && Math.abs(data[at + 1] - green) <= tolerance && Math.abs(data[at + 2] - blue) <= tolerance) matching.push({ x, y });
    }
  }
  return matching;
}

export function boundsOf(points) {
  const bounds = {
    x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity,
  };
  for (const { x, y } of points) {
    bounds.x0 = Math.min(bounds.x0, x);
    bounds.x1 = Math.max(bounds.x1, x);
    bounds.y0 = Math.min(bounds.y0, y);
    bounds.y1 = Math.max(bounds.y1, y);
  }
  return bounds;
}

export const withoutFrame = (image, frame) => ({
  x0: frame, y0: frame, x1: image.width - frame, y1: image.height - frame,
});

// Where the picture of a rendered file stays the same for longer than a viewer waits: a slow zoom
// over one photo does, a cut, a label, a line being drawn or a camera that goes into the picture
// does not.
import { captionRowsOf } from './legenda-legivel.mjs';
import { PARADA_SEGUNDOS } from './limites.mjs';
import { runTool } from './programa.mjs';

const FRAMES_PER_SECOND = 2;
export const SIZE = { width: 192, height: 108 };
// Something new is a pixel far lighter or darker than everything around the same place in the other
// moment. "Around" is what a slow zoom or drift moves in three seconds, so moving the same picture a
// little brings nothing new, however bright it is. Measured: ten photos under the template's slow
// zoom bring at most 1 such pixel, one thin line brings 13 and a small label 60.
const SMALL_MOVE = 5;
const FAR_IN_LIGHT = 40;
const NEW_PIXELS = 10;

const at = (value, last) => Math.min(Math.max(value, 0), last);

// Each pixel as the lightest, or the darkest, within a small move of it.
function spread(gray, pick) {
  const { width, height } = SIZE;
  const across = new Uint8Array(gray.length);
  const both = new Uint8Array(gray.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let found = gray[y * width + x];
      for (let near = x - SMALL_MOVE; near <= x + SMALL_MOVE; near += 1) found = pick(found, gray[y * width + at(near, width - 1)]);
      across[y * width + x] = found;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let found = across[y * width + x];
      for (let near = y - SMALL_MOVE; near <= y + SMALL_MOVE; near += 1) found = pick(found, across[at(near, height - 1) * width + x]);
      both[y * width + x] = found;
    }
  }
  return both;
}

const momentOf = (gray) => ({ gray, light: spread(gray, Math.max), dark: spread(gray, Math.min) });

const isNew = (value, other, index) => value - other.light[index] > FAR_IN_LIGHT || other.dark[index] - value > FAR_IN_LIGHT;

// The edges are left out: a zoom out brings the rest of the same picture in there.
function looksTheSame(one, other, rows) {
  let found = 0;
  for (const y of rows) {
    for (let x = SMALL_MOVE; x < SIZE.width - SMALL_MOVE; x += 1) {
      const index = y * SIZE.width + x;
      if (isNew(one.gray[index], other, index) || isNew(other.gray[index], one, index)) found += 1;
    }
    if (found >= NEW_PIXELS) return false;
  }
  return true;
}

// The captions change with every word and hold nobody by themselves: their rows are left out.
function rowsWithoutCaptions(kit) {
  const rows = Array.from({ length: SIZE.height - 2 * SMALL_MOVE }, (_, index) => index + SMALL_MOVE);
  if (kit?.legendas?.ativas !== true) return rows;
  const { top, bottom } = captionRowsOf(kit.legendas, SIZE);
  return rows.filter((row) => row + 1 <= top * SIZE.height || row >= bottom * SIZE.height);
}

// `pictures`: the gray pixels of each sampled moment. A stretch is reported once it lasts longer
// than the limit, and two that touch are one.
export function stillStretches(pictures, { kit = null, framesPerSecond = FRAMES_PER_SECOND } = {}) {
  const rows = rowsWithoutCaptions(kit);
  const moments = pictures.map(momentOf);
  const reach = PARADA_SEGUNDOS * framesPerSecond;
  const stretches = [];
  for (let from = 0; from + reach < moments.length; from += 1) {
    const holds = moments.slice(from + 1, from + reach + 1).every((moment) => looksTheSame(moments[from], moment, rows));
    const last = stretches.at(-1);
    if (holds && last && from <= last.to) last.to = from + reach;
    else if (holds) stretches.push({ from, to: from + reach });
  }
  return stretches
    .filter(({ from, to }) => to - from > reach)
    .map(({ from, to }) => ({ inicio: from / framesPerSecond, fim: to / framesPerSecond }));
}

const shotsDuring = (cenas, { inicio, fim }) => cenas.flatMap((cena, index) => (cena.inicio < fim && cena.fim > inicio ? [index + 1] : []));

// The still stretches of a rendered file with the shots each one crosses, or null when the file
// could not be measured.
export function paradasOf({
  ffmpeg, file, cenas, kit = null,
}) {
  const read = runTool(ffmpeg, [
    '-v', 'error', '-i', file, '-an', '-vf', `fps=${FRAMES_PER_SECOND},scale=${SIZE.width}:${SIZE.height}:flags=area,format=gray`, '-f', 'rawvideo', '-',
  ], { maxBuffer: Infinity });
  const size = SIZE.width * SIZE.height;
  if (read.status !== 0 || read.stdout.length < size) return null;
  const pictures = Array.from({ length: Math.floor(read.stdout.length / size) }, (_, index) => read.stdout.subarray(index * size, (index + 1) * size));
  return stillStretches(pictures, { kit }).map((stretch) => ({ ...stretch, cenas: shotsDuring(cenas, stretch) }));
}

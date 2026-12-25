// Where the picture of a rendered file stays nearly the same for longer than a viewer waits: a slow
// zoom over one photo does, a cut, a mark, a label or a camera that goes into the picture does not.
import { captionRowsOf } from './legenda-legivel.mjs';
import { PARADA_SEGUNDOS } from './limites.mjs';
import { runTool } from './programa.mjs';

const FRAMES_PER_SECOND = 2;
const SIZE = { width: 96, height: 54 };
const COLUMNS = 12;
const ROWS = 6;
// How much two moments may differ and still look the same, out of 255: the average of the whole
// picture, and the part of it that changed the most. Measured on a published Vídeo, whose slow
// zooms stay under both, against four prototypes whose shots pass them nearly everywhere.
const SAME_ON_AVERAGE = 5;
const SAME_IN_ANY_PART = 30;

// The captions change with every word and hold nobody by themselves: their rows are left out.
function rowsWithoutCaptions(kit) {
  const rows = Array.from({ length: ROWS }, (_, row) => row);
  if (kit?.legendas?.ativas !== true) return rows;
  const { top, bottom } = captionRowsOf(kit.legendas, SIZE);
  return rows.filter((row) => (row + 1) / ROWS <= top || row / ROWS >= bottom);
}

function partsOf(gray, rows) {
  const [across, down] = [SIZE.width / COLUMNS, SIZE.height / ROWS];
  return rows.flatMap((row) => Array.from({ length: COLUMNS }, (_, column) => {
    let sum = 0;
    for (let y = row * down; y < (row + 1) * down; y += 1) {
      for (let x = column * across; x < (column + 1) * across; x += 1) sum += gray[y * SIZE.width + x];
    }
    return sum / (across * down);
  }));
}

function looksTheSame(one, other) {
  const changes = one.map((value, index) => Math.abs(value - other[index]));
  return Math.max(...changes) < SAME_IN_ANY_PART && changes.reduce((sum, change) => sum + change, 0) / changes.length < SAME_ON_AVERAGE;
}

// `frames`: the parts of each sampled frame. A stretch is reported once it lasts longer than the
// limit, and two that touch are one.
export function stillStretches(frames, framesPerSecond = FRAMES_PER_SECOND) {
  const reach = PARADA_SEGUNDOS * framesPerSecond;
  const stretches = [];
  for (let from = 0; from + reach < frames.length; from += 1) {
    const holds = frames.slice(from + 1, from + reach + 1).every((frame) => looksTheSame(frames[from], frame));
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
  const rows = rowsWithoutCaptions(kit);
  const frames = Array.from({ length: Math.floor(read.stdout.length / size) }, (_, index) => partsOf(read.stdout.subarray(index * size, (index + 1) * size), rows));
  return stillStretches(frames).map((stretch) => ({ ...stretch, cenas: shotsDuring(cenas, stretch) }));
}

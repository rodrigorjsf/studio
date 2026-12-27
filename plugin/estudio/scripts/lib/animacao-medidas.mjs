// What the studio measures by itself in the pictures of an `animacao` shot, before anybody judges them
// (ADR 0037): how bright they are, how much of them is burnt or black, how far each highlight stands out
// from what is around it, and white that appears where there was none, as foam that lights up in place.
//
// Everything is read from the frames Blender drew, made small, before the colour of the channel. The
// functions work on plain RGB bytes, so they are tested with pictures made of numbers.
import path from 'node:path';
import { roundMs } from './medidas.mjs';
import { runTool } from './programa.mjs';
import { medianOf } from './valores.mjs';

const PICTURE_SIDE = 320;
// Two points of the small picture for each cell Blender looks through.
const CELL = 2;
const BUFFER_BYTES = 256 * 1024 * 1024;
const BURNT = 235;
const BLACK = 16;
const WHITE = 150;
const RING_CELLS = [2, 6];
const FEWEST_CELLS = 8;
// White is born in place when nothing white was within this part of the width a tenth of a second before:
// a crest at 10 m/s, seen from 70 m with a 90 mm lens, runs over 3.4% of it.
const REACH = 0.04;
const REACH_SECONDS = 0.1;
const BIRTH_SECONDS = 0.5;
// The part of the picture that is looked at: a quarter of its width and of its height, moved by halves.
const WINDOW = 4;
// What lights up gets this much brighter in that half second; a sky that passes WHITE little by little does not.
const LEAST_RISE = 30;

export const smallSizeOf = ({ largura, altura }) => {
  const scale = PICTURE_SIDE / Math.max(largura, altura);
  const side = (length) => CELL * Math.round((length * scale) / CELL);
  return { wide: side(largura), high: side(altura) };
};
export const gridOf = (tamanho) => {
  const { wide, high } = smallSizeOf(tamanho);
  return [wide / CELL, high / CELL];
};

// The pictures as one list of RGB bytes each, or [] when ffmpeg could not read them.
function picturesFrom(ffmpeg, input, { wide, high }) {
  const run = runTool(ffmpeg, ['-v', 'error', ...input, '-vf', `scale=${wide}:${high}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: BUFFER_BYTES });
  const bytes = wide * high * 3;
  if (run.status !== 0) return [];
  return Array.from({ length: Math.floor(run.stdout.length / bytes) }, (_, index) => run.stdout.subarray(index * bytes, (index + 1) * bytes));
}
export const picturesOfFolder = (ffmpeg, pasta, { tamanho, quadros }) => picturesFrom(ffmpeg, ['-framerate', '30', '-i', path.join(pasta, '%04d.png'), '-frames:v', String(quadros)], smallSizeOf(tamanho));
export const pictureOfFile = (ffmpeg, file, tamanho) => picturesFrom(ffmpeg, ['-i', file, '-frames:v', '1'], smallSizeOf(tamanho))[0];

function brightnessOf(picture) {
  const values = new Uint8Array(picture.length / 3);
  for (let at = 0; at < values.length; at += 1) values[at] = Math.round(0.2126 * picture[at * 3] + 0.7152 * picture[at * 3 + 1] + 0.0722 * picture[at * 3 + 2]);
  return values;
}

const oneDecimal = (value) => Math.round(value * 10) / 10;
const percentOf = (values, isCounted) => {
  let counted = 0;
  for (const value of values) if (isCounted(value)) counted += 1;
  return (100 * counted) / values.length;
};
const meanOf = (values) => {
  let total = 0;
  for (const value of values) total += value;
  return total / values.length;
};
const PARTS_ACROSS = ['à esquerda', 'no meio', 'à direita'];
const PARTS_DOWN = ['no alto', 'a meia altura', 'embaixo'];
const thirdOf = (parts, middle) => parts[Math.min(2, Math.floor(middle * 3))];

// Whether each point has a marked one within `reach`, by the running count of a row and then of a column.
function spread(marks, { wide, high }, reach) {
  const pass = (source, lines, length, at) => {
    const out = new Uint8Array(source.length);
    for (let line = 0; line < lines; line += 1) {
      let inside = 0;
      for (let place = -reach; place < length; place += 1) {
        if (place + reach < length) inside += source[at(line, place + reach)];
        if (place - reach - 1 >= 0) inside -= source[at(line, place - reach - 1)];
        if (place >= 0) out[at(line, place)] = inside > 0 ? 1 : 0;
      }
    }
    return out;
  };
  const across = pass(marks, high, wide, (row, column) => row * wide + column);
  return pass(across, wide, high, (column, row) => row * wide + column);
}

// How many of the marked points fall in each window of the picture.
function countInWindows(marks, { wide, high }) {
  const [across, down] = [Math.floor(wide / WINDOW), Math.floor(high / WINDOW)];
  const windows = [];
  for (let top = 0; top + down <= high; top += Math.floor(down / 2)) {
    for (let left = 0; left + across <= wide; left += Math.floor(across / 2)) {
      let counted = 0;
      for (let row = top; row < top + down; row += 1) for (let column = left; column < left + across; column += 1) counted += marks[row * wide + column];
      windows.push({ percent: (100 * counted) / (across * down), onde: `${thirdOf(PARTS_DOWN, (top + down / 2) / high)}, ${thirdOf(PARTS_ACROSS, (left + across / 2) / wide)}` });
    }
  }
  return windows;
}

// The points so near a side of the picture that what enters it may have come from outside.
const nearTheSides = ({ wide, high }, reach) => Uint8Array.from({ length: wide * high }, (_, at) => {
  const [column, row] = [at % wide, Math.floor(at / wide)];
  return Math.min(column, row, wide - 1 - column, high - 1 - row) < reach ? 1 : 0;
});

// The most white that is born in place in half a second, in one part of the picture. The pictures are read a
// tenth of a second apart, as a rehearsal has them, so a rehearsal and a draft say the same.
function whiteBornInPlace(brightness, size, { fps, segundos }) {
  const apart = Math.round(REACH_SECONDS * fps);
  const long = Math.round(BIRTH_SECONDS / REACH_SECONDS);
  const reach = Math.round(REACH * size.wide);
  const isBySide = nearTheSides(size, reach);
  const whites = brightness.map((values) => values.map((value) => (value >= WHITE ? 1 : 0)));
  const born = whites.map((marks, index) => {
    if (index < apart) return new Uint8Array(marks.length);
    const near = spread(whites[index - apart], size, reach);
    return marks.map((mark, at) => (mark && !near[at] && !isBySide[at] ? 1 : 0));
  });
  let worst = null;
  for (let first = 0; first + long * apart < whites.length; first += 1) {
    const [start, end] = [first, first + long * apart].map((index) => brightness[index]);
    const stayed = new Uint8Array(end.length);
    for (let step = 1; step <= long; step += 1) born[first + step * apart].forEach((mark, at) => { if (mark && end[at] >= WHITE && end[at] - start[at] >= LEAST_RISE) stayed[at] = 1; });
    for (const { percent, onde } of countInWindows(stayed, size)) if (!worst || percent > worst.valor) worst = { valor: percent, onde, segundo: segundos[first] };
  }
  return worst && oneDecimal(worst.valor) > 0 ? worst : worst && { valor: 0 };
}

// What the pictures say as a whole. `segundos` is the second of the shot each one shows.
export function lightMeasures(pictures, { tamanho, segundos, fps, isRealistic }) {
  if (pictures.length === 0) return [];
  const brightness = pictures.map(brightnessOf);
  const worstOf = (percents) => percents.reduce((worst, percent, index) => (percent > worst.valor ? { valor: percent, segundo: segundos[index] } : worst), { valor: 0, segundo: segundos[0] });
  const burnt = worstOf(brightness.map((values) => percentOf(values, (value) => value > BURNT)));
  const black = worstOf(brightness.map((values) => percentOf(values, (value) => value < BLACK)));
  const born = isRealistic && fps ? whiteBornInPlace(brightness, smallSizeOf(tamanho), { fps, segundos }) : null;
  return [
    { parametro: 'claridade.media', valor: oneDecimal(meanOf(brightness.map(meanOf))), unidade: '0 a 255' },
    { parametro: 'estouro.area', valor: oneDecimal(burnt.valor), unidade: '% dos pontos acima de 235', segundo: burnt.segundo },
    { parametro: 'preto.area', valor: oneDecimal(black.valor), unidade: '% dos pontos abaixo de 16', segundo: black.segundo },
    ...(born ? [{
      parametro: 'branco.nasceNoLugar', ...born, valor: oneDecimal(born.valor), unidade: '% de um quarto da largura e da altura, em 0,5 s',
    }] : []),
  ];
}

const linear = (channel) => (channel / 255 <= 0.04045 ? channel / 255 / 12.92 : ((channel / 255 + 0.055) / 1.055) ** 2.4);
function labOf([red, green, blue]) {
  const [r, g, b] = [red, green, blue].map(linear);
  const [x, y, z] = [
    (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883,
  ].map((value) => (value > 0.008856 ? Math.cbrt(value) : 7.787 * value + 16 / 116));
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
// The distance between two colours as the eye has it (CIE76): 1 can hardly be told, and approved highlights
// had 20 or more.
export const colourDistance = (one, other) => Math.hypot(...labOf(one).map((value, index) => value - labOf(other)[index]));
export const rgbOf = (hex) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

// A highlight is a name of the model, a list of them, or a place: [x, y, width, height].
const isPlace = (part) => Array.isArray(part) && typeof part[0] === 'number';
export const namesIn = (part) => (part === undefined || isPlace(part) ? [] : [part].flat());
const cellsOf = (part, mark, mask, [wide, high]) => Array.from({ length: wide * high }, (_, cell) => {
  if (!isPlace(part)) return mask?.[cell] === mark;
  const [across, down] = [((cell % wide) + 0.5) / wide, (Math.floor(cell / wide) + 0.5) / high];
  return across >= part[0] && across < part[0] + part[2] && down >= part[1] && down < part[1] + part[3];
});

const within = (cells, [wide, high], reach) => spread(Uint8Array.from(cells, Number), { wide, high }, reach);
const chosen = (cells) => cells.flatMap((isIn, cell) => (isIn ? [cell] : []));

function medianColour(picture, cells, wide) {
  const channels = [[], [], []];
  for (const cell of cells) {
    const [column, row] = [(cell % wide) * CELL, Math.floor(cell / wide) * CELL];
    for (const [down, across] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
      const at = ((row + down) * wide * CELL + column + across) * 3;
      channels.forEach((channel, index) => channel.push(picture[at + index]));
    }
  }
  return channels.map(medianOf);
}

const nameOf = (part) => (isPlace(part) ? `o trecho ${part.join(', ')}` : namesIn(part).join(' e '));
export const HIGHLIGHT_MEASURE = 'destaque.contraste';
export const placeOfHighlight = ({ objeto, contra }) => (contra === undefined ? nameOf(objeto) : `${nameOf(objeto)} contra ${nameOf(contra)}`);

// How far a highlight stands out from what is beside it, in one picture: the middle colour of all of it that
// is seen, its shaded side too, against that of a ring around it. A pair read by hand on the lit side of the
// same thing gives more. `mascara` says where Blender found the names of `objeto` and of `contra`.
export function highlightMeasure(picture, { objeto, contra, segundo }, { mascara, tamanho }) {
  const grid = gridOf(tamanho);
  const entry = {
    parametro: HIGHLIGHT_MEASURE, unidade: 'delta E', segundo, onde: placeOfHighlight({ objeto, contra }),
  };
  const front = cellsOf(objeto, '1', mascara, grid);
  if (!front.includes(true)) return { ...entry, valor: null, motivo: `${nameOf(objeto)} não aparece neste segundo` };
  const outside = within(front.map((isIn) => !isIn), grid, 1);
  const inner = chosen(front.map((isIn, cell) => isIn && !outside[cell]));
  const [tooNear, near] = RING_CELLS.map((reach) => within(front, grid, reach - 1));
  const beside = chosen([...near].map((isNear, cell) => isNear === 1 && !tooNear[cell]));
  const isAgainst = contra === undefined ? front.map((isIn) => !isIn) : cellsOf(contra, '2', mascara, grid);
  if (!isAgainst.includes(true)) return { ...entry, valor: null, motivo: contra === undefined ? `${nameOf(objeto)} ocupa o quadro inteiro, sem nada ao lado` : `${nameOf(contra)} não aparece neste segundo` };
  const ring = beside.filter((cell) => isAgainst[cell]);
  const [frontCells, backCells] = [inner.length >= FEWEST_CELLS ? inner : chosen(front), ring.length >= FEWEST_CELLS ? ring : chosen(isAgainst)];
  const [one, other] = [frontCells, backCells].map((cells) => medianColour(picture, cells, grid[0]));
  return { ...entry, valor: oneDecimal(colourDistance(one, other)) };
}

// The numbers Blender read in the scene, under the names the standards of the project have.
export function sceneMeasures({ camera = [], luz } = {}, fps) {
  const secondOf = ({ quadro }) => roundMs((quadro - 1) / fps);
  const at = (parametro, unidade, key) => {
    const known = camera.filter((moment) => typeof moment[key] === 'number').map((moment) => ({ parametro, valor: oneDecimal(moment[key]), unidade, segundo: secondOf(moment) }));
    return known.filter(({ valor }, index) => index === 0 || valor !== known[0].valor);
  };
  const single = (parametro, unidade, valor) => (valor === undefined || valor === null ? [] : [{ parametro, valor: typeof valor === 'number' ? Math.round(valor * 100) / 100 : valor, unidade }]);
  const [first, last] = [camera[0], camera.at(-1)];
  const seconds = first && last ? secondOf(last) - secondOf(first) : 0;
  const travelled = first && last ? Math.hypot(...first.posicao.map((value, index) => value - last.posicao[index])) : 0;
  return [
    ...at('lente', 'mm', 'lente'),
    ...at('distancia', 'm', 'distancia'),
    ...at('altura', 'graus acima do alvo', 'altura'),
    ...(seconds > 0 && first.distancia ? single('movimento', '% da distância por segundo', oneDecimal((100 * travelled) / seconds / first.distancia)) : []),
    ...at('luz.giroEmRelacaoACamera', 'graus', 'giro'),
    ...single('sol.energia', 'W/m2', luz?.sol?.energia),
    ...single('sol.altura', 'graus', luz?.sol?.altura),
    ...single('sol.disco', 'graus', luz?.sol?.disco),
    ...single('sol.cor', 'sRGB', luz?.sol?.cor),
    ...single('ceu.forca', 'multiplicador', luz?.ceu),
    ...single('exposicao', 'pontos de luz', luz?.exposicao),
  ];
}

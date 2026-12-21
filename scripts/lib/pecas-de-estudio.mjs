const PALETTE = {
  K: [0x3f, 0x37, 0x40],
  N: [0x39, 0x44, 0x49],
  D: [0x75, 0x7b, 0x7c],
  G: [0xb5, 0xbf, 0xc7],
  L: [0xe1, 0xe3, 0xe9],
  W: [0xff, 0xff, 0xff],
  S: [0x60, 0xc6, 0x77],
  s: [0x41, 0x60, 0x4f],
  B: [0xb3, 0x88, 0x57],
  b: [0x88, 0x5c, 0x47],
  t: [0xcf, 0xa8, 0x6d],
  R: [0xc2, 0x57, 0x69],
  r: [0x97, 0x26, 0x51],
  Y: [0xe0, 0xb4, 0x5c],
  C: [0x5f, 0xa8, 0xe0],
};

const CAMERA = [
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '....KKKKKKKK....',
  '...KLLLLLLLLK...',
  '..KKGGGGGGGGKK..',
  '..KGGKKKKKKGGK..',
  '..KGKDDDDDDKGK..',
  '..KGKDKKKKDKGR..',
  '..KGKDKWCKDKGK..',
  '..KGKDKKKKDKGK..',
  '..KGKDDDDDDKGK..',
  '..KGGKKKKKKGGK..',
  '..KKGGGGGGGGKK..',
  '...KKKKKKKKKK...',
  '......KDDK......',
  '......KDDK......',
  '......KGGK......',
  '......KDDK......',
  '.....KDDDDK.....',
  '....KDK..KDK....',
  '...KDK....KDK...',
  '..KDK......KDK..',
  '.KDK...KK...KDK.',
  '.KK....KK....KK.',
  '.......KK.......',
  '................',
  '................',
  '................',
];

const MICROPHONE = [
  '................',
  '................',
  '......KKKK......',
  '.....KLLLLK.....',
  '....KLGDGDLK....',
  '....KGDGDGDK....',
  '....KDGDGDGK....',
  '....KGDGDGDK....',
  '....KDGDGDGK....',
  '....KGDGDGDK....',
  '....KKGDGDKK....',
  '.....KKKKKK.....',
  '....KNNNNNNK....',
  '....KKKKKKKK....',
  '......KDDK......',
  '......KGDK......',
  '......KGDK......',
  '......KGDK......',
  '......KGDK......',
  '......KGDK......',
  '......KGDK......',
  '......KGDK......',
  '......KGDK......',
  '......KGDK......',
  '......KDDK......',
  '.....KKDDKK.....',
  '....KGGGGGGK....',
  '...KGDDDDDDGK...',
  '...KKKKKKKKKK...',
  '................',
  '................',
  '................',
];

const rectangle = (rows, symbol, x, y, width, height) => {
  for (let row = y; row < y + height; row += 1) {
    rows[row] = rows[row].slice(0, x) + symbol.repeat(width) + rows[row].slice(x + width);
  }
};

const framed = (rows, outline, fill, x, y, width, height) => {
  rectangle(rows, outline, x, y, width, height);
  rectangle(rows, fill, x + 1, y + 1, width - 2, height - 2);
};

function drawEditingDesk() {
  const rows = Array.from({ length: 32 }, () => '.'.repeat(48));
  const monitor = (x, screen) => {
    framed(rows, 'K', 'L', x, 2, 18, 12);
    framed(rows, 'K', 's', x + 2, 4, 14, 8);
    screen(x + 3, 5);
    rectangle(rows, 'K', x + 7, 14, 4, 2);
    rectangle(rows, 'D', x + 8, 14, 2, 1);
    rectangle(rows, 'K', x + 4, 16, 10, 1);
  };
  monitor(4, (x, y) => {
    rectangle(rows, 'C', x, y, 6, 1);
    rectangle(rows, 'Y', x + 7, y, 4, 1);
    rectangle(rows, 'S', x, y + 2, 4, 1);
    rectangle(rows, 'R', x + 5, y + 2, 6, 1);
    rectangle(rows, 'Y', x, y + 4, 8, 1);
    rectangle(rows, 'W', x + 6, y - 1, 1, 6);
  });
  monitor(26, (x, y) => {
    framed(rows, 'N', 'C', x, y, 12, 6);
    rectangle(rows, 'W', x + 5, y + 2, 2, 2);
  });
  framed(rows, 'K', 't', 1, 17, 46, 3);
  framed(rows, 'K', 'B', 1, 19, 46, 7);
  rectangle(rows, 'b', 2, 26, 44, 2);
  rectangle(rows, 'K', 1, 28, 46, 1);
  rectangle(rows, 'N', 4, 29, 3, 3);
  rectangle(rows, 'N', 41, 29, 3, 3);
  framed(rows, 'K', 'G', 6, 20, 14, 4);
  rectangle(rows, 'L', 8, 21, 10, 1);
  framed(rows, 'K', 'D', 26, 19, 14, 6);
  rectangle(rows, 'R', 28, 20, 1, 1);
  rectangle(rows, 'Y', 31, 20, 1, 1);
  rectangle(rows, 'S', 34, 20, 1, 1);
  rectangle(rows, 'W', 29, 22, 2, 1);
  rectangle(rows, 'W', 33, 23, 2, 1);
  rectangle(rows, 'K', 23, 21, 2, 2);
  return rows;
}

const EDITING_DESK = drawEditingDesk();

function pieceFrom(rows) {
  const width = rows[0].length;
  const data = new Uint8Array(width * rows.length * 4);
  rows.forEach((row, y) => {
    if (row.length !== width) throw new Error(`a drawn piece has rows of different widths (row ${y})`);
    [...row].forEach((symbol, x) => {
      if (symbol === '.') return;
      if (!(symbol in PALETTE)) throw new Error(`a drawn piece uses the unknown symbol "${symbol}"`);
      data.set([...PALETTE[symbol], 255], (y * width + x) * 4);
    });
  });
  return { width, height: rows.length, data };
}

export const drawnPieces = () => ({
  camera: pieceFrom(CAMERA),
  microfone: pieceFrom(MICROPHONE),
  'mesa-de-edicao': pieceFrom(EDITING_DESK),
});

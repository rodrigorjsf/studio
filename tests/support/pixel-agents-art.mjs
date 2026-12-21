import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { encodePng } from '../../scripts/lib/png.mjs';
import { FURNITURE_PIECES } from '../../scripts/compor-personagens.mjs';

const WARDROBE = 'core/src/characters/art';
const ROOM = 'webview-ui/public/assets';
const SHEET = { width: 128, height: 96 };
export const PINNED_COMMIT = '0123456789abcdef0123456789abcdef01234567';

function paintedImage({ width, height }, blocks) {
  const data = new Uint8Array(width * height * 4);
  for (const { x, y, w, h, color } of blocks) {
    for (let row = y; row < y + h; row += 1) {
      for (let column = x; column < x + w; column += 1) data.set([...color, 255], (row * width + column) * 4);
    }
  }
  return encodePng({ width, height, data });
}

const sheetOf = (color, at = 4) => paintedImage(SHEET, [0, 1, 2].map((row) => ({ x: at, y: 4 + row * 32, w: 6, h: 8, color })));
const tileOf = (color) => paintedImage({ width: 16, height: 16 }, [{ x: 0, y: 0, w: 16, h: 16, color }]);

const WARDROBE_JSON = {
  parts: {
    body: [{ id: 'flat', swaps: { Pale: { '#aa5500': '#ffd0c0' } } }],
    hair: [{ id: 'bob', neutral: true, swaps: {} }],
    top: [{ id: 'tshirt', neutral: true, swaps: { Original: { '#808080': '#aa0000' } } }],
    pants: [{ id: 'jeans', neutral: true, swaps: { Original: { '#808080': '#0000aa' } } }],
    shoes: [{ id: 'sneakers', neutral: true, swaps: {} }],
    shades: [{ id: 'glasses', swaps: { Tortoise: { '#202020': '#704020' } } }],
    earrings: [{ id: 'earrings', swaps: { Silver: { '#303031': '#c0c0c0' } } }],
  },
};

export function writePixelAgentsStandIn(folder) {
  const files = new Map([
    [`${WARDROBE}/wardrobe.json`, Buffer.from(JSON.stringify(WARDROBE_JSON))],
    [`${WARDROBE}/body/flat.png`, sheetOf([0xaa, 0x55, 0x00], 20)],
    [`${WARDROBE}/eyes/plain/whites.png`, sheetOf([0xff, 0xff, 0xff], 30)],
    [`${WARDROBE}/hair/bob.png`, sheetOf([0x80, 0x80, 0x80], 40)],
    [`${WARDROBE}/top/tshirt.png`, sheetOf([0x80, 0x80, 0x80], 50)],
    [`${WARDROBE}/pants/jeans.png`, sheetOf([0x80, 0x80, 0x80], 60)],
    [`${WARDROBE}/shoes/sneakers.png`, sheetOf([0x80, 0x80, 0x80], 70)],
    [`${WARDROBE}/shades/glasses.png`, sheetOf([0x20, 0x20, 0x20], 80)],
    [`${WARDROBE}/earrings/earrings.png`, sheetOf([0x30, 0x30, 0x31], 40)],
    [`${WARDROBE}/props/paper.png`, sheetOf([0xee, 0xee, 0xee], 90)],
    [`${WARDROBE}/props/reading-glasses.png`, sheetOf([0x30, 0x30, 0x30], 100)],
    [`${ROOM}/floors/floor_1.png`, tileOf([0x80, 0x80, 0x80])],
    [`${ROOM}/floors/floor_2.png`, tileOf([0x60, 0x60, 0x60])],
    [`${ROOM}/walls/wall_3.png`, paintedImage({ width: 16, height: 32 }, [{ x: 0, y: 0, w: 16, h: 32, color: [0x90, 0x90, 0x90] }])],
  ]);
  for (const relative of Object.values(FURNITURE_PIECES)) files.set(`${ROOM}/furniture/${relative}.png`, tileOf([0x70, 0x50, 0x30]));
  for (const [relative, bytes] of files) {
    fs.mkdirSync(path.dirname(path.join(folder, relative)), { recursive: true });
    fs.writeFileSync(path.join(folder, relative), bytes);
  }
  return files;
}

export function inputsDigestOf(files) {
  const listing = [...files.keys()].sort().map((relative) => `${relative}\t${createHash('sha256').update(files.get(relative)).digest('hex')}\n`).join('');
  return createHash('sha256').update(listing).digest('hex');
}

export const standInCast = () => ({
  areas: {
    direcao: { name: 'Direção', floor: { tile: 'floor_1', color: '#b89a72' } },
    pesquisa: { name: 'Pesquisa', floor: { tile: 'floor_2', color: '#8fa9b8' } },
  },
  diretor: {
    name: 'Diretor', area: 'direcao', look: { body: 'flat', skin: 'Pale', hair: { part: 'bob', color: '#342218' }, top: { part: 'tshirt', colorway: 'Original' }, pants: { part: 'jeans', colorway: 'Original' } },
  },
  ajudante: {
    name: 'Ajudante', area: 'direcao', look: { body: 'flat', hair: { part: 'bob', color: '#6b6b6b' }, top: { part: 'tshirt', color: '#336699' }, pants: { part: 'jeans', colorway: 'Original' }, shoes: { part: 'sneakers', color: '#222222' } },
  },
  personas: {
    'social-media': {
      name: 'Social media', area: 'pesquisa', look: { body: 'flat', skin: 'Pale', hair: { part: 'bob', color: '#b04e26' }, top: { part: 'tshirt', color: '#3f9e5a' }, pants: { part: 'jeans', colorway: 'Original' }, shades: { part: 'glasses', colorway: 'Tortoise' }, earrings: { part: 'earrings', colorway: 'Silver' } },
    },
    finalizador: {
      name: 'Finalizador', area: 'pesquisa', look: { body: 'flat', hair: { part: 'bob', color: '#cc741d' }, top: { part: 'tshirt', colorway: 'Original' }, pants: { part: 'jeans', colorway: 'Original' } },
    },
  },
});

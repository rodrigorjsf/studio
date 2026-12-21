#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng } from './lib/png.mjs';
import { drawnPieces } from './lib/pecas-de-estudio.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PIXEL_AGENTS_REPOSITORY = 'https://github.com/pixel-agents-hq/pixel-agents';
const WARDROBE_FOLDER = 'core/src/characters/art';
const ROOM_FOLDER = 'webview-ui/public/assets';
const INPUT_FOLDERS = [WARDROBE_FOLDER, `${ROOM_FOLDER}/floors`, `${ROOM_FOLDER}/walls`, `${ROOM_FOLDER}/furniture`];

const SHEET = { width: 128, height: 96, frameWidth: 16, frameHeight: 32, framesPerRow: 8, rows: ['baixo', 'cima', 'direita'], frames: ['andar1', 'andar2', 'andar3', 'digitar1', 'digitar2', 'ler1', 'ler2', 'sentado'] };
const EYES_OF_BODY = { flat: 'plain', bust: 'lashes' };
const IRIS_ROWS = 'bottom';
const DEFAULT_EYES = '#3b2a20';
const DEFAULT_LASHES = '#2a1a14';
const CLOTHING_SLOTS = ['pants', 'top', 'full', 'tie', 'jacket', 'lanyard', 'necklace', 'watch', 'shoes', 'hair', 'earrings', 'beard', 'shades', 'hairshades', 'hat'];
const LOOK_SLOTS = new Set(CLOTHING_SLOTS.filter((slot) => slot !== 'tie'));
const BACK_VIEW_ROW = 1;
const WALL_PIECE = { file: 'wall_3', color: '#cfc3ad' };
const FLOOR_CONTRAST = 0.4;
const ATLAS_WIDTH = 288;
const ATLAS_PADDING = 1;
export const FURNITURE_PIECES = {
  'cadeira-costas': 'WOODEN_CHAIR/WOODEN_CHAIR_BACK',
  'cadeira-frente': 'WOODEN_CHAIR/WOODEN_CHAIR_FRONT',
  cafe: 'COFFEE/COFFEE',
  'computador-apagado': 'PC/PC_FRONT_OFF',
  'computador-costas': 'PC/PC_BACK',
  'computador-ligado-1': 'PC/PC_FRONT_ON_1',
  'computador-ligado-2': 'PC/PC_FRONT_ON_2',
  'computador-ligado-3': 'PC/PC_FRONT_ON_3',
  estante: 'BOOKSHELF/BOOKSHELF',
  'estante-dupla': 'DOUBLE_BOOKSHELF/DOUBLE_BOOKSHELF',
  lixeira: 'BIN/BIN',
  mesa: 'DESK/DESK_FRONT',
  'mesa-de-centro': 'COFFEE_TABLE/COFFEE_TABLE',
  'mesa-grande': 'TABLE_FRONT/TABLE_FRONT',
  'mesa-pequena': 'SMALL_TABLE/SMALL_TABLE_FRONT',
  planta: 'PLANT/PLANT',
  'planta-grande': 'LARGE_PLANT/LARGE_PLANT',
  poltrona: 'CUSHIONED_CHAIR/CUSHIONED_CHAIR_FRONT',
  'quadro-branco': 'WHITEBOARD/WHITEBOARD',
  'quadro-grande': 'LARGE_PAINTING/LARGE_PAINTING',
  'quadro-pequeno': 'SMALL_PAINTING/SMALL_PAINTING',
  relogio: 'CLOCK/CLOCK',
  sofa: 'SOFA/SOFA_FRONT',
};

const fail = (message) => {
  throw new Error(message);
};

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');
const toPosix = (file) => file.split(path.sep).join('/');
const isHexColor = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

export const lookDigest = (look) => sha256(canonicalJson(look));

function filesUnder(root, folder) {
  const base = path.join(root, folder);
  if (!fs.existsSync(base)) fail(`${folder} is missing from the pixel-agents folder ${root}`);
  return fs.readdirSync(base, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => toPosix(path.relative(root, path.join(entry.parentPath, entry.name))));
}

const withoutCarriageReturns = (relative, bytes) => (relative.endsWith('.png') ? bytes : Buffer.from(bytes.toString('utf8').replaceAll('\r\n', '\n')));

function readSource(root) {
  const files = new Map();
  for (const folder of INPUT_FOLDERS) {
    for (const relative of filesUnder(root, folder)) files.set(relative, withoutCarriageReturns(relative, fs.readFileSync(path.join(root, relative))));
  }
  const listing = [...files.keys()].sort().map((relative) => `${relative}\t${sha256(files.get(relative))}\n`).join('');
  return { files, digest: sha256(listing) };
}

function fetchPinnedSource(commit) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-agents-'));
  const git = (...args) => {
    const run = spawnSync('git', ['-C', folder, ...args], { encoding: 'utf8' });
    if (run.status !== 0) fail(`git ${args[0]} failed: ${run.stderr.trim()}`);
  };
  git('init', '--quiet');
  git('fetch', '--quiet', '--depth', '1', PIXEL_AGENTS_REPOSITORY, commit);
  git('checkout', '--quiet', 'FETCH_HEAD');
  return folder;
}

const art = (source, relative) => {
  const file = source.files.get(relative);
  if (!file) fail(`the pixel-agents art has no ${relative}`);
  return decodePng(file);
};

const hasArt = (source, relative) => source.files.has(relative);
const copyOf = (image) => ({ ...image, data: Uint8Array.from(image.data) });
const luminanceOf = (red, green, blue) => 0.2126 * red + 0.7152 * green + 0.0722 * blue;
const rgbOf = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const hexOf = (red, green, blue) => `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;

function swapColors(image, swaps) {
  const out = copyOf(image);
  const lookup = new Map(Object.entries(swaps).map(([from, to]) => [from.toLowerCase(), rgbOf(to)]));
  for (let at = 0; at < out.data.length; at += 4) {
    if (out.data[at + 3] === 0) continue;
    const replacement = lookup.get(hexOf(out.data[at], out.data[at + 1], out.data[at + 2]));
    if (replacement) out.data.set(replacement, at);
  }
  return out;
}

function colorize(image, hex, contrast = 1) {
  const out = copyOf(image);
  const target = rgbOf(hex);
  let total = 0;
  let count = 0;
  for (let at = 0; at < out.data.length; at += 4) {
    if (out.data[at + 3] === 0) continue;
    total += luminanceOf(out.data[at], out.data[at + 1], out.data[at + 2]);
    count += 1;
  }
  const reference = count === 0 || total === 0 ? 1 : total / count;
  for (let at = 0; at < out.data.length; at += 4) {
    if (out.data[at + 3] === 0) continue;
    const tone = 1 + (luminanceOf(out.data[at], out.data[at + 1], out.data[at + 2]) / reference - 1) * contrast;
    for (let channel = 0; channel < 3; channel += 1) out.data[at + channel] = Math.max(0, Math.min(255, Math.round(target[channel] * tone)));
  }
  return out;
}

function compositeRows(canvas, layer, firstRow, lastRow) {
  for (let row = firstRow * SHEET.frameHeight; row < (lastRow + 1) * SHEET.frameHeight; row += 1) {
    for (let column = 0; column < canvas.width; column += 1) {
      const at = (row * canvas.width + column) * 4;
      const alpha = layer.data[at + 3] / 255;
      if (alpha === 0) continue;
      const below = canvas.data[at + 3] / 255;
      const outAlpha = alpha + below * (1 - alpha);
      for (let channel = 0; channel < 3; channel += 1) {
        canvas.data[at + channel] = Math.round((layer.data[at + channel] * alpha + canvas.data[at + channel] * below * (1 - alpha)) / outAlpha);
      }
      canvas.data[at + 3] = Math.round(outAlpha * 255);
    }
  }
}

function checkWardrobe(wardrobe) {
  if (!wardrobe?.parts || typeof wardrobe.parts !== 'object') fail('the pixel-agents wardrobe.json has no parts');
}

function partOf(wardrobe, slot, id, who) {
  const part = wardrobe.parts[slot]?.find((candidate) => candidate.id === id);
  if (!part) fail(`${who}: the wardrobe has no ${slot} "${id}"`);
  return part;
}

function checkLook(who, look, wardrobe) {
  if (!look || typeof look !== 'object') fail(`${who}: no look`);
  if (!EYES_OF_BODY[look.body]) fail(`${who}: the body must be one of ${Object.keys(EYES_OF_BODY).join(', ')}`);
  const body = partOf(wardrobe, 'body', look.body, who);
  if (look.skin !== undefined && !body.swaps?.[look.skin]) fail(`${who}: the ${look.body} body has no skin "${look.skin}"`);
  for (const key of ['eyes', 'lashes']) {
    if (look[key] !== undefined && !isHexColor(look[key])) fail(`${who}: ${key} must be a #rrggbb colour`);
  }
  for (const key of Object.keys(look).filter((candidate) => !['body', 'skin', 'eyes', 'lashes'].includes(candidate))) {
    if (!LOOK_SLOTS.has(key)) fail(`${who}: "${key}" is not something a character wears`);
    const worn = look[key];
    const part = partOf(wardrobe, key, worn?.part, who);
    if (worn.colorway !== undefined && worn.color !== undefined) fail(`${who}: ${key} takes a colorway or a colour, not both`);
    if (worn.colorway !== undefined && !part.swaps?.[worn.colorway]) fail(`${who}: ${worn.part} has no colorway "${worn.colorway}"`);
    if (worn.color !== undefined && !isHexColor(worn.color)) fail(`${who}: the colour of ${key} must be #rrggbb`);
    if (worn.color !== undefined && !part.neutral) fail(`${who}: ${worn.part} is not gray art, so it takes a colorway and no colour`);
  }
  if (!look.full && !(look.top && look.pants)) fail(`${who}: a character wears a full outfit or a top and pants`);
}

function tintedPart(source, wardrobe, slot, worn, relative) {
  const image = art(source, relative);
  const part = partOf(wardrobe, slot, worn.part, relative);
  if (worn.colorway) return swapColors(image, part.swaps[worn.colorway]);
  if (worn.color) return colorize(image, worn.color);
  return image;
}

function layersOf(look, source, wardrobe) {
  const shape = EYES_OF_BODY[look.body];
  const bodyImage = art(source, `${WARDROBE_FOLDER}/body/${look.body}.png`);
  const skin = look.skin ? swapColors(bodyImage, partOf(wardrobe, 'body', look.body).swaps[look.skin]) : bodyImage;
  const eyePiece = (piece, color) => {
    const relative = `${WARDROBE_FOLDER}/eyes/${shape}/${piece}.png`;
    if (!hasArt(source, relative)) return [];
    return [color ? colorize(art(source, relative), color) : art(source, relative)];
  };
  const layers = new Map([
    ['body', [skin]],
    ['whites', eyePiece('whites')],
    ['iris', eyePiece(`iris.${IRIS_ROWS}`, look.eyes ?? DEFAULT_EYES)],
    ['lashes', eyePiece('lashes', look.lashes ?? DEFAULT_LASHES)],
  ]);
  for (const slot of CLOTHING_SLOTS) {
    if (slot === 'tie') {
      const tie = look.full && hasArt(source, `${WARDROBE_FOLDER}/tie/${look.full.part}.png`)
        ? [tintedPart(source, wardrobe, 'full', look.full, `${WARDROBE_FOLDER}/tie/${look.full.part}.png`)]
        : [];
      layers.set(slot, tie);
    } else {
      layers.set(slot, look[slot] ? [tintedPart(source, wardrobe, slot, look[slot], `${WARDROBE_FOLDER}/${slot}/${look[slot].part}.png`)] : []);
    }
  }
  layers.set('paper', [art(source, `${WARDROBE_FOLDER}/props/paper.png`)]);
  layers.set('reading-glasses', [art(source, `${WARDROBE_FOLDER}/props/reading-glasses.png`)]);
  return layers;
}

const FRONT_ORDER = ['body', 'whites', 'iris', 'lashes', ...CLOTHING_SLOTS, 'reading-glasses', 'paper'];
const BACK_ORDER = [...FRONT_ORDER.slice(0, FRONT_ORDER.indexOf('hair')), 'earrings', 'hair', ...FRONT_ORDER.slice(FRONT_ORDER.indexOf('hair') + 1).filter((name) => name !== 'earrings')];

function composeCharacter(who, look, source, wardrobe) {
  checkLook(who, look, wardrobe);
  const layers = layersOf(look, source, wardrobe);
  const canvas = { width: SHEET.width, height: SHEET.height, data: new Uint8Array(SHEET.width * SHEET.height * 4) };
  SHEET.rows.forEach((_, row) => {
    for (const name of row === BACK_VIEW_ROW ? BACK_ORDER : FRONT_ORDER) {
      for (const layer of layers.get(name)) {
        if (layer.width !== SHEET.width || layer.height !== SHEET.height) fail(`${who}: a ${name} sheet is ${layer.width}x${layer.height}, not ${SHEET.width}x${SHEET.height}`);
        compositeRows(canvas, layer, row, row);
      }
    }
  });
  return canvas;
}

function composePieces(cast, source) {
  const pieces = new Map();
  for (const [area, { floor }] of Object.entries(cast.areas)) {
    if (!floor || !isHexColor(floor.color)) fail(`area ${area}: needs a floor with a tile and a #rrggbb colour`);
    pieces.set(`piso-${area}`, colorize(art(source, `${ROOM_FOLDER}/floors/${floor.tile}.png`), floor.color, FLOOR_CONTRAST));
  }
  pieces.set('parede', colorize(art(source, `${ROOM_FOLDER}/walls/${WALL_PIECE.file}.png`), WALL_PIECE.color));
  for (const [name, relative] of Object.entries(FURNITURE_PIECES)) pieces.set(name, art(source, `${ROOM_FOLDER}/furniture/${relative}.png`));
  for (const [name, piece] of Object.entries(drawnPieces())) pieces.set(name, piece);
  return pieces;
}

function packAtlas(pieces) {
  const placements = {};
  let x = ATLAS_PADDING;
  let y = ATLAS_PADDING;
  let rowHeight = 0;
  for (const name of [...pieces.keys()].sort()) {
    const piece = pieces.get(name);
    if (x + piece.width + ATLAS_PADDING > ATLAS_WIDTH) {
      x = ATLAS_PADDING;
      y += rowHeight + ATLAS_PADDING;
      rowHeight = 0;
    }
    placements[name] = { x, y, w: piece.width, h: piece.height };
    x += piece.width + ATLAS_PADDING;
    rowHeight = Math.max(rowHeight, piece.height);
  }
  const atlas = { width: ATLAS_WIDTH, height: y + rowHeight + ATLAS_PADDING, data: null };
  atlas.data = new Uint8Array(atlas.width * atlas.height * 4);
  for (const [name, { x: left, y: top }] of Object.entries(placements)) {
    const piece = pieces.get(name);
    for (let row = 0; row < piece.height; row += 1) {
      atlas.data.set(piece.data.subarray(row * piece.width * 4, (row + 1) * piece.width * 4), ((top + row) * atlas.width + left) * 4);
    }
  }
  return { atlas, placements };
}

const CHARACTER_ID = /^[a-z][a-z0-9-]*$/;

function castEntries(cast) {
  const entries = [['diretor', cast.diretor], ['ajudante', cast.ajudante], ...Object.entries(cast.personas)];
  for (const [id] of entries) {
    if (!CHARACTER_ID.test(id)) fail(`"${id}" is not an id a character can have: lowercase letters, digits and hyphens`);
  }
  return entries;
}

export function composeArt({ sourceFolder, cast, pinned }) {
  const source = readSource(sourceFolder);
  if (source.digest !== pinned.inputsSha256) fail(`the pixel-agents art in ${sourceFolder} is not the pinned commit ${pinned.sha}: its inputs digest is ${source.digest}, vendor.json pins ${pinned.inputsSha256}`);
  const wardrobe = JSON.parse(source.files.get(`${WARDROBE_FOLDER}/wardrobe.json`).toString('utf8'));
  checkWardrobe(wardrobe);
  const images = new Map();
  const looks = {};
  for (const [id, entry] of castEntries(cast)) {
    images.set(`personagens/${id}.png`, encodePng(composeCharacter(id, entry.look, source, wardrobe)));
    looks[id] = lookDigest(entry.look);
  }
  const { atlas, placements } = packAtlas(composePieces(cast, source));
  images.set('sala.png', encodePng(atlas));
  const files = Object.fromEntries([...images.keys()].sort().map((name) => [name, sha256(images.get(name))]));
  const record = {
    origem: { commit: pinned.sha, inputsSha256: pinned.inputsSha256 },
    personagens: { largura: SHEET.width, altura: SHEET.height, quadroLargura: SHEET.frameWidth, quadroAltura: SHEET.frameHeight, quadrosPorLinha: SHEET.framesPerRow, linhas: SHEET.rows, quadros: SHEET.frames },
    sala: { imagem: 'sala.png', ladrilho: 16, pecas: placements },
    aparencias: looks,
    arquivos: files,
  };
  return { images, record };
}

function parseArguments(argv) {
  const options = { sourceFolder: null, castFile: path.join(repoRoot, 'plugin/estudio/painel/elenco.json'), manifestFile: path.join(repoRoot, 'plugin/estudio/vendor.json'), outputFolder: path.join(repoRoot, 'plugin/estudio/painel/arte') };
  const names = { '--fonte': 'sourceFolder', '--elenco': 'castFile', '--manifesto': 'manifestFile', '--saida': 'outputFolder' };
  for (let at = 0; at < argv.length; at += 2) {
    if (!names[argv[at]] || argv[at + 1] === undefined) fail("usage: node scripts/compor-personagens.mjs [--fonte <pixel-agents folder>] [--elenco <file>] [--manifesto <vendor.json>] [--saida <folder>]");
    options[names[argv[at]]] = path.resolve(argv[at + 1]);
  }
  return options;
}

function pinnedSource(manifestFile) {
  const source = JSON.parse(fs.readFileSync(manifestFile, 'utf8')).sources.find((candidate) => candidate.id === 'painel-art');
  if (!source?.sha || !source.inputsSha256) fail(`${manifestFile} has no painel-art source with a commit and an inputs digest`);
  return { sha: source.sha, inputsSha256: source.inputsSha256 };
}

function writeArt(outputFolder, { images, record }) {
  fs.mkdirSync(path.join(outputFolder, 'personagens'), { recursive: true });
  for (const entry of fs.readdirSync(path.join(outputFolder, 'personagens'))) {
    if (!images.has(`personagens/${entry}`)) fs.rmSync(path.join(outputFolder, 'personagens', entry));
  }
  for (const [name, bytes] of images) fs.writeFileSync(path.join(outputFolder, name), bytes);
  fs.writeFileSync(path.join(outputFolder, 'arte.json'), `${JSON.stringify(record, null, 2)}\n`);
}

function main(argv) {
  const options = parseArguments(argv);
  const pinned = pinnedSource(options.manifestFile);
  const cast = JSON.parse(fs.readFileSync(options.castFile, 'utf8'));
  const sourceFolder = options.sourceFolder ?? fetchPinnedSource(pinned.sha);
  try {
    writeArt(options.outputFolder, composeArt({ sourceFolder, cast, pinned }));
  } finally {
    if (!options.sourceFolder) fs.rmSync(sourceFolder, { recursive: true, force: true });
  }
  process.stdout.write(`composed ${castEntries(cast).length} characters and the room pieces into ${options.outputFolder}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}

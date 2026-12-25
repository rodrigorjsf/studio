// One small picture with every image a cleanup is about to delete, so she can still see what a Vídeo
// was made of. Each image becomes a tile of its own first: they come in any size, format and shape,
// and a clip gives one of its frames.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { kindOf } from './limpeza-arquivos.mjs';
import { runToolAsync } from './programa.mjs';

export const COLUMNS = 10;
const TILE_WIDTH = 240;
const TILE_HEIGHT = 180;
const GAP = 4;
const JPEG_QUALITY = '4';
const AT_ONCE = 4;
const CLIP_FRAMES_TO_CHOOSE_FROM = 30;
const TILE_TIME_LIMIT_MS = 2 * 60 * 1000;
const SHEET_TIME_LIMIT_MS = 10 * 60 * 1000;
const FIT = `scale=${TILE_WIDTH}:${TILE_HEIGHT}:force_original_aspect_ratio=decrease,pad=${TILE_WIDTH}:${TILE_HEIGHT}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,format=yuvj420p`;

const tileName = (number) => `quadro-${String(number).padStart(5, '0')}.jpg`;
const hasBytes = (file) => (fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0) > 0;

async function drawTile(ffmpeg, file, tile) {
  const filter = kindOf(file.arquivo) === 'video' ? `thumbnail=${CLIP_FRAMES_TO_CHOOSE_FROM},${FIT}` : FIT;
  const { status } = await runToolAsync(ffmpeg, ['-v', 'error', '-y', '-i', file.caminho, '-frames:v', '1', '-vf', filter, '-q:v', JPEG_QUALITY, tile], { timeout: TILE_TIME_LIMIT_MS });
  return status === 0 && hasBytes(tile);
}

async function inTurns(items, work) {
  const results = [];
  for (let first = 0; first < items.length; first += AT_ONCE) results.push(...await Promise.all(items.slice(first, first + AT_ONCE).map(work)));
  return results;
}

// {ordem, semQuadro} once `target` holds the sheet: the files in the order of its tiles, left to right
// and top to bottom, and the ones ffmpeg could not read (when it read none there is no sheet).
// {problem} when the tiles could not be joined.
export async function drawImageSheet(ffmpeg, files, target) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-folha-'));
  try {
    const drawn = await inTurns(files.map((file, index) => ({ file, tile: path.join(work, `imagem-${index}.jpg`) })), async ({ file, tile }) => ({ file, tile, ok: await drawTile(ffmpeg, file, tile) }));
    const good = drawn.filter(({ ok }) => ok);
    const semQuadro = drawn.filter(({ ok }) => !ok).map(({ file }) => file.arquivo);
    if (good.length === 0) return { ordem: [], semQuadro };
    good.forEach(({ tile }, index) => fs.renameSync(tile, path.join(work, tileName(index + 1))));
    const rows = Math.ceil(good.length / COLUMNS);
    const sheet = 'folha.jpg';
    const joined = await runToolAsync(ffmpeg, [
      '-v', 'error', '-y', '-framerate', '1', '-start_number', '1', '-i', 'quadro-%05d.jpg',
      '-vf', `tile=${COLUMNS}x${rows}:padding=${GAP}:margin=${GAP}`, '-frames:v', '1', '-q:v', JPEG_QUALITY, sheet,
    ], { encoding: 'utf8', cwd: work, timeout: SHEET_TIME_LIMIT_MS });
    if (joined.status !== 0 || !hasBytes(path.join(work, sheet))) return { problem: joined.stderr.trim().slice(-300) || 'ffmpeg could not join the images' };
    fs.copyFileSync(path.join(work, sheet), target);
    return { ordem: good.map(({ file }) => file.arquivo), semQuadro };
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

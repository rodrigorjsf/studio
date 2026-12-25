import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { FOTOS_DO_RENDER, IMAGE_FILE } from './layout.mjs';
import { streamsOf } from './medidas.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { isNonNegativeNumber } from './valores.mjs';
import { runTool } from './programa.mjs';
import { isCollage } from './visuais.mjs';

const JPEG_FILE = /\.jpe?g$/i;
const FRAME_LONG_SIDE_MULTIPLE = 2;
const KEN_BURNS_ZOOM = 0.08;
const KEN_BURNS_DRIFT = 0.02;
const CUT_OUT_ZOOM = 2;
const MAX_COPY_SHARE = 0.9;
const JPEG_QUALITY = 2;
const NAME_HASH_LENGTH = 16;
const PROBE_BUFFER_BYTES = 16 * 1024 * 1024;

const longSideOf = ({ largura, altura }) => Math.max(largura, altura);

function probeJson(program, args) {
  const probed = runTool(program, args, { encoding: 'utf8', maxBuffer: PROBE_BUFFER_BYTES });
  if (probed.status !== 0) return null;
  try {
    return JSON.parse(probed.stdout);
  } catch {
    return null;
  }
}

function codedSizeOf(ffprobe, file) {
  const picture = streamsOf(ffprobe, file)?.picture;
  return picture?.width > 0 && picture?.height > 0 ? { largura: picture.width, altura: picture.height } : null;
}

function shownSizeOf(ffprobe, file, coded) {
  const firstPicture = probeJson(ffprobe, [
    '-v', 'error', '-select_streams', 'v:0', '-read_intervals', '%+#1', '-show_frames', '-show_entries', 'frame=width:frame_side_data', '-of', 'json', file,
  ])?.frames?.[0];
  const rotation = firstPicture?.side_data_list?.find((data) => 'rotation' in data)?.rotation ?? 0;
  return Math.abs(rotation) % 180 === 90 ? { largura: coded.altura, altura: coded.largura } : coded;
}

function copySizeOf(photo, frame, zoom) {
  const scale = 1 + KEN_BURNS_DRIFT + zoom;
  const needed = Math.max((frame.largura * scale) / photo.largura, (frame.altura * scale) / photo.altura);
  const share = Math.max((FRAME_LONG_SIDE_MULTIPLE * longSideOf(frame)) / longSideOf(photo), needed);
  if (share > MAX_COPY_SHARE) return null;
  return { largura: Math.round(photo.largura * share), altura: Math.round(photo.altura * share) };
}

// A cut-out fills its place on the table with a share of the picture, so the picture is drawn that much larger.
const largerSideOf = (recorte) => Math.max(...[0, 1].map((axis) => Math.max(...recorte.map((point) => point[axis])) - Math.min(...recorte.map((point) => point[axis])))) / 100;

function zoomsByFile(document, framing) {
  const zooms = new Map();
  document.cenas.forEach((cena, index) => {
    if (typeof cena.ativo !== 'string' || !IMAGE_FILE.test(cena.ativo)) return;
    const { zoom: stated, recorte } = framing?.cenas?.[String(index + 1)] ?? {};
    const asked = isNonNegativeNumber(stated) ? stated : KEN_BURNS_ZOOM;
    const zoom = isCollage(cena) && Array.isArray(recorte) ? Math.max(asked, CUT_OUT_ZOOM) / largerSideOf(recorte) : asked;
    zooms.set(cena.ativo, Math.max(zoom, zooms.get(cena.ativo) ?? 0));
  });
  return zooms;
}

function encodeCopy({ ffmpeg, source, target, size }) {
  const partial = `${target}.${process.pid}.partial`;
  const encoder = JPEG_FILE.test(source) ? ['-c:v', 'mjpeg', '-q:v', String(JPEG_QUALITY)] : ['-c:v', 'png'];
  const drawn = runTool(ffmpeg, [
    '-v', 'error', '-y', '-i', source, '-vf', `scale=${size.largura}:${size.altura}:flags=lanczos`, '-frames:v', '1', ...encoder, '-f', 'image2', partial,
  ], { encoding: 'utf8' });
  if (drawn.status !== 0) {
    fs.rmSync(partial, { force: true });
    return drawn.stderr.trim() || 'ffmpeg could not draw the copy';
  }
  fs.renameSync(partial, target);
  return null;
}

function copyOf({ dir, ativo, zoom, frame, ffmpeg, ffprobe }) {
  const source = videoPath(dir, ativo);
  const coded = codedSizeOf(ffprobe, source);
  if (!coded || longSideOf(coded) <= FRAME_LONG_SIDE_MULTIPLE * longSideOf(frame)) return null;
  const original = shownSizeOf(ffprobe, source, coded);
  const size = copySizeOf(original, frame, zoom);
  if (!size) return null;
  const sha256 = sha256Of(source);
  const extension = JPEG_FILE.test(ativo) ? 'jpg' : 'png';
  const arquivo = `${FOTOS_DO_RENDER}/${sha256.slice(0, NAME_HASH_LENGTH)}-${size.largura}x${size.altura}.${extension}`;
  const target = videoPath(dir, arquivo);
  if (!fs.existsSync(target)) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const message = encodeCopy({ ffmpeg, source, target, size });
    if (message) return { refusal: { reason: 'render-copy-failed', ativo, message } };
  }
  return { copy: { ativo, arquivo, sha256, ...size, original } };
}

function discardUnusedCopies(dir, copies) {
  const folder = videoPath(dir, FOTOS_DO_RENDER);
  if (!fs.existsSync(folder)) return;
  const used = new Set(copies.map(({ arquivo }) => path.basename(arquivo)));
  fs.readdirSync(folder).filter((name) => !used.has(name)).forEach((name) => fs.rmSync(path.join(folder, name), { force: true }));
}

export function makeRenderCopies({
  dir, document, frame, framing, ffmpeg, ffprobe, keepOthers = false,
}) {
  const copies = [];
  for (const [ativo, zoom] of zoomsByFile(document, framing)) {
    const made = copyOf({ dir, ativo, zoom, frame, ffmpeg, ffprobe });
    if (made?.refusal) return { refusal: made.refusal };
    if (made) copies.push(made.copy);
  }
  if (!keepOthers) discardUnusedCopies(dir, copies);
  return { copies };
}

export function shotsDrawingCopies(cenas, copies) {
  const copyOfFile = new Map(copies.map(({ ativo, arquivo }) => [ativo, arquivo]));
  return cenas.map((cena) => (copyOfFile.has(cena.ativo) ? { ...cena, ativo: copyOfFile.get(cena.ativo), original: cena.ativo } : cena));
}

export const copiesAreCurrent = (dir, copies) => copies.every(({ ativo, arquivo, sha256 }) => fs.existsSync(videoPath(dir, arquivo))
  && fs.existsSync(videoPath(dir, ativo)) && sha256Of(videoPath(dir, ativo)) === sha256);

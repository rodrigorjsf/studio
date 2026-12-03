import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { FOTOS_DO_RENDER } from './layout.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { isNonNegativeNumber } from './valores.mjs';

const IMAGE_FILE = /\.(jpe?g|png|webp)$/i;
const JPEG_FILE = /\.jpe?g$/i;
const FRAMES_OF_LONG_SIDE = 2;
const KEN_BURNS_ZOOM = 0.08;
const KEN_BURNS_DRIFT = 0.02;
const MAX_COPY_SHARE = 0.9;
const JPEG_QUALITY = 2;
const NAME_HASH_LENGTH = 16;
const PROBE_BUFFER_BYTES = 16 * 1024 * 1024;

const longSideOf = ({ largura, altura }) => Math.max(largura, altura);

function probeJson(program, args) {
  const probed = spawnSync(program, args, { encoding: 'utf8', maxBuffer: PROBE_BUFFER_BYTES });
  if (probed.status !== 0) return null;
  try {
    return JSON.parse(probed.stdout);
  } catch {
    return null;
  }
}

function codedSizeOf(ffprobe, file) {
  const stream = probeJson(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', file])?.streams?.[0];
  return stream?.width > 0 && stream?.height > 0 ? { largura: stream.width, altura: stream.height } : null;
}

function shownSizeOf(ffprobe, file, coded) {
  const frame = probeJson(ffprobe, [
    '-v', 'error', '-select_streams', 'v:0', '-read_intervals', '%+#1', '-show_frames', '-show_entries', 'frame=width:frame_side_data', '-of', 'json', file,
  ])?.frames?.[0];
  const rotation = frame?.side_data_list?.find((data) => 'rotation' in data)?.rotation ?? 0;
  return Math.abs(rotation) % 180 === 90 ? { largura: coded.altura, altura: coded.largura } : coded;
}

function copySizeOf(photo, frame, zoom) {
  const scale = 1 + KEN_BURNS_DRIFT + zoom;
  const needed = Math.max((frame.largura * scale) / photo.largura, (frame.altura * scale) / photo.altura);
  const share = Math.max((FRAMES_OF_LONG_SIDE * longSideOf(frame)) / longSideOf(photo), needed);
  if (share > MAX_COPY_SHARE) return null;
  return { largura: Math.round(photo.largura * share), altura: Math.round(photo.altura * share) };
}

function zoomsByFile(document, framing) {
  const zooms = new Map();
  document.cenas.forEach((cena, index) => {
    if (typeof cena.ativo !== 'string' || !IMAGE_FILE.test(cena.ativo)) return;
    const stated = framing?.cenas?.[String(index + 1)]?.zoom;
    const zoom = isNonNegativeNumber(stated) ? stated : KEN_BURNS_ZOOM;
    zooms.set(cena.ativo, Math.max(zoom, zooms.get(cena.ativo) ?? 0));
  });
  return zooms;
}

function encodeCopy({ ffmpeg, source, target, size }) {
  const partial = `${target}.${process.pid}.partial`;
  const encoder = JPEG_FILE.test(source) ? ['-c:v', 'mjpeg', '-q:v', String(JPEG_QUALITY)] : ['-c:v', 'png'];
  const drawn = spawnSync(ffmpeg, [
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
  if (!coded || longSideOf(coded) <= FRAMES_OF_LONG_SIDE * longSideOf(frame)) return null;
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

export function makeRenderCopies({ dir, document, frame, framing, ffmpeg, ffprobe }) {
  const copies = [];
  for (const [ativo, zoom] of zoomsByFile(document, framing)) {
    const made = copyOf({ dir, ativo, zoom, frame, ffmpeg, ffprobe });
    if (made?.refusal) return { refusal: made.refusal };
    if (made) copies.push(made.copy);
  }
  discardUnusedCopies(dir, copies);
  return { copies };
}

export function shotsDrawingCopies(cenas, copies) {
  const copyOfFile = new Map(copies.map(({ ativo, arquivo }) => [ativo, arquivo]));
  return cenas.map((cena) => (copyOfFile.has(cena.ativo) ? { ...cena, ativo: copyOfFile.get(cena.ativo) } : cena));
}

export const copiesAreCurrent = (dir, copies) => copies.every(({ ativo, arquivo, sha256 }) => fs.existsSync(videoPath(dir, arquivo))
  && fs.existsSync(videoPath(dir, ativo)) && sha256Of(videoPath(dir, ativo)) === sha256);

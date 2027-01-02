import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { jsonDigestOf, sha256IfPresent, sha256Of } from '../../mcp/file-hash.mjs';
import { kitFileOfVideo } from './kit.mjs';
import {
  AUDIO_MIXADO, AUDIO_MIXADO_REGISTRO, ENQUADRAMENTO, KIT_ASSETS, PALAVRAS, PLANO, PREVIA_REGISTRO,
} from './layout.mjs';
import { renderEndIn } from './fim-do-render.mjs';
import { PREVIA_SEGUNDOS } from './limites.mjs';
import { lockOf, videoPath } from './narracao-estagio.mjs';
import { filesUnder } from './pastas.mjs';
import { NARRADO_FPS } from './plano-narrado.mjs';
import { depthMapOf, readDepthMaps } from './profundidade.mjs';
import { bundleKeyOf } from './render-bundle.mjs';
import { isObject, readJson } from './valores.mjs';
import { isLivingPhoto } from './visuais.mjs';

const SCHEMA_VERSION = 1;
const WAV_HEAD_BYTES = 4096;
const WAV_CHUNK_HEADER_BYTES = 8;
const WAV_FIRST_CHUNK_OFFSET = 12;
const WAV_FORMAT_BYTES = 16;
const READ_BYTES = 1 << 20;

// A Vídeo shorter than a minute is previewed whole, its closing included.
export const previewFramesOf = (end) => Math.min(end.quadros, PREVIA_SEGUNDOS * NARRADO_FPS);

function wavLayoutOf(head) {
  let format = null;
  for (let offset = WAV_FIRST_CHUNK_OFFSET; offset + WAV_CHUNK_HEADER_BYTES <= head.length;) {
    const name = head.toString('latin1', offset, offset + 4);
    const size = head.readUInt32LE(offset + 4);
    const body = offset + WAV_CHUNK_HEADER_BYTES;
    if (name === 'fmt ' && body + WAV_FORMAT_BYTES <= head.length) {
      format = { channels: head.readUInt16LE(body + 2), sampleRate: head.readUInt32LE(body + 4), bits: head.readUInt16LE(body + 14) };
    }
    if (name === 'data') return format && { dataStart: body, bytesPerSecond: format.sampleRate * format.channels * (format.bits / 8) };
    offset = body + size + (size % 2);
  }
  return null;
}

function soundDigest(file, seconds) {
  const descriptor = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(WAV_HEAD_BYTES);
    const layout = wavLayoutOf(head.subarray(0, fs.readSync(descriptor, head, 0, head.length, 0)));
    if (!layout) return sha256Of(file);
    const wanted = Math.min(Math.ceil(seconds * layout.bytesPerSecond), fs.fstatSync(descriptor).size - layout.dataStart);
    const hash = crypto.createHash('sha256');
    const buffer = Buffer.alloc(READ_BYTES);
    for (let done = 0; done < wanted;) {
      const read = fs.readSync(descriptor, buffer, 0, Math.min(buffer.length, wanted - done), layout.dataStart + done);
      if (read === 0) break;
      hash.update(buffer.subarray(0, read));
      done += read;
    }
    return hash.digest('hex');
  } finally {
    fs.closeSync(descriptor);
  }
}

// A mix made before the studio recorded what its first minute is made of is known by its samples.
function soundOfFirstMinute(dir, seconds) {
  const mixed = videoPath(dir, AUDIO_MIXADO);
  if (!fs.existsSync(mixed)) return null;
  return readJson(videoPath(dir, AUDIO_MIXADO_REGISTRO))?.primeiroMinuto ?? soundDigest(mixed, seconds);
}

// The sounds of a shot are heard, not drawn: `som` answers for the ones of the first minute, and a
// shot that crosses its end may hold one after it.
function drawnFraming(shot) {
  if (!isObject(shot) || shot.sons === undefined) return shot ?? null;
  const { sons, ...drawn } = shot;
  return Object.keys(drawn).length > 0 ? drawn : null;
}

// The framing of the first shots, and what the Vídeo sets for every shot (`tom`, `textura`, `cartoes`).
// The `convite` is left out: no Vídeo has it in its first minute.
function framingOfShots(framing, count) {
  const ofShots = Array.from({ length: count }, (_, index) => drawnFraming(framing?.cenas?.[String(index + 1)]));
  const { cenas, convite, ...ofVideo } = isObject(framing) ? framing : {};
  return Object.keys(ofVideo).length > 0 ? [ofVideo, ...ofShots] : ofShots;
}

export function firstMinuteOf(folder, dir) {
  const document = readJson(videoPath(dir, PLANO));
  const lock = lockOf(dir);
  if (!isObject(document) || !Array.isArray(document.cenas) || !lock) return null;
  const frames = previewFramesOf(renderEndIn(dir, lock));
  const seconds = frames / NARRADO_FPS;
  const shots = document.cenas.filter((cena) => cena.inicio < seconds);
  const projetoDir = path.join(dir, '..', '..');
  const framing = readJson(videoPath(dir, ENQUADRAMENTO));
  const words = readJson(videoPath(dir, PALAVRAS));
  const mapas = readDepthMaps(dir);
  const partes = {
    quadros: jsonDigestOf(frames),
    modelo: bundleKeyOf(folder),
    kit: jsonDigestOf(sha256IfPresent(kitFileOfVideo(dir))),
    ativosDoKit: jsonDigestOf(filesUnder(projetoDir, KIT_ASSETS).map((file) => [file, sha256IfPresent(path.join(projetoDir, ...file.split('/')))])),
    cenas: jsonDigestOf(shots.map((cena) => [cena, typeof cena.ativo === 'string' ? sha256IfPresent(videoPath(dir, cena.ativo)) : null, ...(isLivingPhoto(cena) ? [depthMapOf(dir, mapas, cena.ativo)] : [])])),
    enquadramento: jsonDigestOf(framingOfShots(framing, shots.length)),
    legendas: jsonDigestOf((Array.isArray(words) ? words : []).filter((word) => word.s < seconds)),
    som: soundOfFirstMinute(dir, seconds),
  };
  return {
    frames, seconds, shots, document, lock, partes, resumo: jsonDigestOf(partes),
  };
}

export const partsChanged = (recorded, current) => Object.keys(current).filter((part) => recorded?.[part] !== current[part]);

export const previewRecordFile = (dir) => videoPath(dir, PREVIA_REGISTRO);

export function readPreview(dir) {
  const saved = readJson(previewRecordFile(dir));
  const wellFormed = isObject(saved) && saved.schemaVersion === SCHEMA_VERSION && isObject(saved.impressao) && typeof saved.impressao.resumo === 'string';
  return wellFormed ? saved : null;
}

export function writePreview(dir, record) {
  fs.mkdirSync(path.dirname(previewRecordFile(dir)), { recursive: true });
  fs.writeFileSync(previewRecordFile(dir), `${JSON.stringify({ schemaVersion: SCHEMA_VERSION, ...record }, null, 2)}\n`);
}

export function previewIsJoined(dir, preview) {
  const file = preview && videoPath(dir, preview.arquivo);
  return preview !== null && typeof preview.juntadaEm === 'string' && fs.existsSync(file) && preview.sha256 === sha256Of(file);
}

export function currentPreview(folder, dir) {
  const preview = readPreview(dir);
  if (!preview) return { reason: 'no-previa' };
  const minute = firstMinuteOf(folder, dir);
  if (minute?.resumo !== preview.impressao.resumo) return { reason: 'stale-previa' };
  return { preview, minute, joined: previewIsJoined(dir, preview) };
}

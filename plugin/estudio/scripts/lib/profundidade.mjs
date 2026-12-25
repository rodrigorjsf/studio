import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256IfPresent } from '../../mcp/file-hash.mjs';
import { narradoBuildStage } from './construcao-narrado.mjs';
import {
  IMAGE_FILE, MAPAS_DE_PROFUNDIDADE, PLANO, PROFUNDIDADE,
} from './layout.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { EXIT_NOT_PREPARED, runTool, tail } from './programa.mjs';
import { isObject, readJson } from './valores.mjs';
import { isLivingPhoto } from './visuais.mjs';

const DEPTH_PROGRAM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'frames', 'profundidade.py');
// Where the Preparação's profundidade step leaves the model, as the program reads it.
const MODEL_FILE = path.join('profundidade', 'model-small.onnx');
const NAME_HASH_LENGTH = 16;
const TIMEOUT_MS = 30 * 60 * 1000;

export function readDepthMaps(dir) {
  const saved = readJson(videoPath(dir, MAPAS_DE_PROFUNDIDADE));
  return isObject(saved?.mapas) ? saved.mapas : {};
}

// The map of a photo as it is now: a photo replaced after its map was drawn has none.
export function depthMapOf(dir, mapas, ativo) {
  const mapa = mapas[ativo];
  if (!isObject(mapa) || typeof mapa.arquivo !== 'string' || !fs.existsSync(videoPath(dir, mapa.arquivo))) return null;
  return mapa.sha256 === sha256IfPresent(videoPath(dir, ativo)) ? mapa : null;
}

const livingShotsOf = (cenas) => cenas.map((cena, index) => ({ ...cena, cena: index + 1 })).filter(isLivingPhoto);

// The living photos that would be drawn flat: no map, or the map of another picture.
export function shotsWithoutDepth(dir, cenas) {
  const mapas = readDepthMaps(dir);
  return livingShotsOf(cenas).filter(({ ativo }) => !ativo || !depthMapOf(dir, mapas, ativo)).map(({ cena }) => cena);
}

export const depthMapsHash = (dir) => sha256IfPresent(videoPath(dir, MAPAS_DE_PROFUNDIDADE));

function discardUnusedMaps(dir, mapas) {
  const used = new Set([path.basename(MAPAS_DE_PROFUNDIDADE), ...Object.values(mapas).map(({ arquivo }) => path.basename(arquivo))]);
  const folder = videoPath(dir, PROFUNDIDADE);
  fs.readdirSync(folder).filter((name) => !used.has(name)).forEach((name) => fs.rmSync(path.join(folder, name), { force: true }));
}

function drawMaps({ dir, wanted, python, modelos, ffmpeg }) {
  const pedido = videoPath(dir, `${PROFUNDIDADE}/pedido.json`);
  fs.writeFileSync(pedido, JSON.stringify(wanted.map(({ ativo, arquivo }) => ({ foto: videoPath(dir, ativo), mapa: videoPath(dir, arquivo) }))));
  const run = runTool(python, [DEPTH_PROGRAM, pedido, '--modelos', modelos, '--ffmpeg', ffmpeg], { encoding: 'utf8', timeout: TIMEOUT_MS });
  fs.rmSync(pedido, { force: true });
  if (run.status === EXIT_NOT_PREPARED) return { reason: 'depth-model-missing', message: tail(run.stderr) };
  if (run.error || run.status !== 0) return { reason: 'depth-failed', message: tail(run.error?.message ?? run.stderr) };
  return null;
}

// `profundidade`: draws the depth map of every photo a living-photo shot of the Plano shows, once
// per photo, and writes which map belongs to which. A photo already mapped is left as it is.
// `modelo` says whether the depth model is on this computer, so she can be asked before it is needed.
export function profundidade(folder, projetoNome, videoNome, ffmpeg, python, modelos) {
  const stage = narradoBuildStage(folder, projetoNome, videoNome);
  if (stage.refusal) return { mapped: false, ...stage.refusal };
  const { projeto, video, dir } = stage;
  const cenas = readJson(videoPath(dir, PLANO))?.cenas;
  if (!Array.isArray(cenas)) return { mapped: false, reason: 'invalid-plano', projeto, video };
  const living = livingShotsOf(cenas);
  const isReady = ({ ativo }) => IMAGE_FILE.test(ativo ?? '') && sha256IfPresent(videoPath(dir, ativo)) !== null;
  const semArquivo = living.filter((shot) => !isReady(shot)).map(({ cena }) => cena);
  const photos = [...new Set(living.filter(isReady).map(({ ativo }) => ativo))];
  const known = readDepthMaps(dir);
  const mapas = {};
  const wanted = [];
  photos.forEach((ativo) => {
    const current = depthMapOf(dir, known, ativo);
    const sha256 = current?.sha256 ?? sha256IfPresent(videoPath(dir, ativo));
    mapas[ativo] = current ?? { arquivo: `${PROFUNDIDADE}/${sha256.slice(0, NAME_HASH_LENGTH)}.png`, sha256 };
    if (!current) wanted.push({ ativo, arquivo: mapas[ativo].arquivo });
  });
  fs.mkdirSync(videoPath(dir, PROFUNDIDADE), { recursive: true });
  const failed = wanted.length > 0 ? drawMaps({ dir, wanted, python, modelos, ffmpeg }) : null;
  if (failed) return { mapped: false, projeto, video, ...failed };
  if (wanted.length > 0 || Object.keys(known).length !== photos.length) {
    fs.writeFileSync(videoPath(dir, MAPAS_DE_PROFUNDIDADE), `${JSON.stringify({ schemaVersion: 1, mapas }, null, 2)}\n`);
  }
  discardUnusedMaps(dir, mapas);
  return {
    mapped: true, projeto, video, modelo: fs.existsSync(path.join(modelos, MODEL_FILE)), feitos: wanted.length, prontos: photos.length - wanted.length, semArquivo,
  };
}

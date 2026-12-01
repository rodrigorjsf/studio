import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { FOLHA_DE_CONTATO, PLANO, QUADROS_DA_PROVA } from './layout.mjs';
import { inconclusive, insideVideo } from './pacote.mjs';
import { isInsideVideo } from './plano-narrado.mjs';
import { roundMs } from './qc.mjs';
import { readJson } from './valores.mjs';

const VIEWING_LONG_SIDE = 960;
const SAMPLE_SIDE = 32;
const BLANK_DEVIATION = 3;
const SHEET_COLUMNS = 6;
const SHEET_TILE_HEIGHT = 360;
const SHEET_GAP = 6;
const BUFFER_BYTES = 16 * 1024 * 1024;
const IMAGE_FILE = /\.(png|jpe?g|webp)$/i;
const LOOK_WIDTH = 32;
const SHOWS_ANOTHER_BY = 0.06;
const DISTINGUISHABLE_BY = 0.05;

const isSeconds = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const evenSide = (value) => Math.max(2, Math.round(value / 2) * 2);
const frameName = (scene) => `cena-${String(scene).padStart(2, '0')}.png`;

const shotDetails = ({ tipo, texto, ativo } = {}) => Object.fromEntries(Object.entries({ tipo, texto, ativo }).filter(([, value]) => typeof value === 'string'));

function planoScenes(dir, narrado) {
  const plano = readJson(path.join(dir, PLANO));
  if (!Array.isArray(plano?.cenas)) return [];
  return plano.cenas
    .map((cena, index) => ({
      cena: index + 1, inicio: cena?.inicio, fim: cena?.fim, visual: typeof cena?.visual === 'string' ? cena.visual : null, detalhes: narrado ? shotDetails(cena) : {},
    }))
    .filter(({ inicio, fim }) => isSeconds(inicio) && isSeconds(fim) && inicio < fim);
}

const describe = ({ cena, visual, tempo }) => `scene ${cena} (${visual ? `${visual}, ` : ''}at ${tempo} s)`;

function deviationOf(samples) {
  const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  return Math.sqrt(samples.reduce((sum, value) => sum + (value - mean) ** 2, 0) / samples.length);
}

function viewingSize(media) {
  const factor = Math.min(1, VIEWING_LONG_SIDE / Math.max(media.largura, media.altura));
  return { width: evenSide(media.largura * factor), height: evenSide(media.altura * factor) };
}

function extractFrame({ ffmpeg, renderFile, media, tempo, file }) {
  const { width, height } = viewingSize(media);
  const graph = `[0:v:0]scale=${width}:${height},split[viewing][probe];[probe]scale=${SAMPLE_SIDE}:${SAMPLE_SIDE},format=gray[sample]`;
  const run = spawnSync(ffmpeg, [
    '-v', 'error', '-y', '-ss', String(tempo), '-i', renderFile, '-an', '-filter_complex', graph,
    '-map', '[viewing]', '-frames:v', '1', file,
    '-map', '[sample]', '-frames:v', '1', '-f', 'rawvideo', '-',
  ], { maxBuffer: BUFFER_BYTES });
  const sample = run.status === 0 ? run.stdout : null;
  if (!sample || sample.length !== SAMPLE_SIDE * SAMPLE_SIDE || !fs.existsSync(file)) return { problem: 'could not be extracted' };
  return deviationOf([...sample]) < BLANK_DEVIATION ? { problem: 'is a blank frame' } : {};
}

const lookSizeOf = (media) => ({ width: LOOK_WIDTH, height: Math.max(2, Math.round((LOOK_WIDTH * media.altura) / media.largura)) });

function lookOf(ffmpeg, file, { width, height }) {
  const graph = `scale=${width}:${height}:force_original_aspect_ratio=increase:flags=area,crop=${width}:${height},format=rgb24`;
  const run = spawnSync(ffmpeg, ['-v', 'error', '-i', file, '-vf', graph, '-frames:v', '1', '-f', 'rawvideo', '-'], { maxBuffer: BUFFER_BYTES });
  return run.status === 0 && run.stdout.length === width * height * 3 ? run.stdout : null;
}

function distance(left, right) {
  let total = 0;
  for (let index = 0; index < left.length; index += 1) total += Math.abs(left[index] - right[index]);
  return total / (left.length * 255);
}

function shownPictureProblems({ ffmpeg, dir, media, folder, entries }) {
  const size = lookSizeOf(media);
  const assetLooks = new Map();
  const lookOfAsset = (ativo) => {
    if (!assetLooks.has(ativo)) {
      const file = isInsideVideo(ativo) && IMAGE_FILE.test(ativo) ? path.join(dir, ...ativo.split('/')) : null;
      assetLooks.set(ativo, file && fs.existsSync(file) ? lookOf(ffmpeg, file, size) : null);
    }
    return assetLooks.get(ativo);
  };
  const stills = entries.filter(({ scene }) => scene.detalhes.ativo && lookOfAsset(scene.detalhes.ativo));
  const distinctAssets = [...new Set(stills.map(({ scene }) => scene.detalhes.ativo))];
  return stills.flatMap(({ scene, quadro }) => {
    const own = lookOfAsset(scene.detalhes.ativo);
    const shown = lookOf(ffmpeg, path.join(folder, frameName(scene.cena)), size);
    if (!shown) return [];
    const ownDistance = distance(shown, own);
    const rivals = distinctAssets
      .filter((ativo) => ativo !== scene.detalhes.ativo && distance(own, lookOfAsset(ativo)) >= DISTINGUISHABLE_BY)
      .map((ativo) => ({ ativo, shownDistance: distance(shown, lookOfAsset(ativo)) }));
    const closest = rivals.sort((first, second) => first.shownDistance - second.shownDistance)[0];
    if (!closest || ownDistance - closest.shownDistance <= SHOWS_ANOTHER_BY) return [];
    const owner = stills.find((other) => other.scene.detalhes.ativo === closest.ativo).scene;
    return [`${describe(quadro)} shows the picture of scene ${owner.cena} (${closest.ativo}), not its own (${scene.detalhes.ativo})`];
  });
}

function contactSheet({ ffmpeg, folder, files }) {
  const list = path.join(folder, 'folha.txt');
  const toSlashes = (file) => file.split(path.sep).join('/').replaceAll("'", "'\\''");
  fs.writeFileSync(list, files.map((file) => `file '${toSlashes(file)}'\nduration 1\n`).join(''));
  const columns = Math.min(files.length, SHEET_COLUMNS);
  const rows = Math.ceil(files.length / columns);
  const sheet = path.join(folder, FOLHA_DE_CONTATO);
  const run = spawnSync(ffmpeg, [
    '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list,
    '-vf', `scale=-2:${SHEET_TILE_HEIGHT},tile=${columns}x${rows}:padding=${SHEET_GAP}:margin=${SHEET_GAP}`, '-frames:v', '1', sheet,
  ], { maxBuffer: BUFFER_BYTES });
  fs.rmSync(list, { force: true });
  return run.status === 0 && fs.existsSync(sheet) ? sheet : null;
}

export function frameEntry({
  ffmpeg, renderFile, media, dir, pacoteFolder, tipo,
}) {
  const scenes = planoScenes(dir, tipo === 'narrado');
  if (scenes.length === 0) return inconclusive('frames', 'the Vídeo has no Plano with scenes (plano.json) to hold the frames against');
  const folder = path.join(dir, ...pacoteFolder.split('/'), QUADROS_DA_PROVA);
  fs.rmSync(folder, { recursive: true, force: true });
  fs.mkdirSync(folder, { recursive: true });
  const quadros = [];
  const goodFrames = [];
  const problems = [];
  for (const scene of scenes) {
    const tempo = roundMs((scene.inicio + scene.fim) / 2);
    const quadro = {
      cena: scene.cena, tempo, visual: scene.visual, ...scene.detalhes, arquivo: null,
    };
    quadros.push(quadro);
    if (tempo >= media.duracao) {
      problems.push(`${describe(quadro)} is after the render ends (${roundMs(media.duracao)} s)`);
      continue;
    }
    const file = path.join(folder, frameName(scene.cena));
    const { problem } = extractFrame({ ffmpeg, renderFile, media, tempo, file });
    if (fs.existsSync(file)) quadro.arquivo = insideVideo(pacoteFolder, QUADROS_DA_PROVA, frameName(scene.cena));
    if (problem) problems.push(`${describe(quadro)} ${problem}`);
    else goodFrames.push({ scene, quadro });
  }
  if (tipo === 'narrado') problems.push(...shownPictureProblems({
    ffmpeg, dir, media, folder, entries: goodFrames,
  }));
  const files = quadros.filter(({ arquivo }) => arquivo).map(({ cena }) => path.join(folder, frameName(cena)));
  const sheet = files.length > 0 ? contactSheet({ ffmpeg, folder: path.join(folder, '..'), files }) : null;
  return {
    check: 'frames',
    status: problems.length > 0 ? 'failed' : 'passed',
    ...(problems.length > 0 ? { message: problems.join('; ') } : {}),
    quadros,
    folhaDeContato: sheet ? insideVideo(pacoteFolder, FOLHA_DE_CONTATO) : null,
  };
}

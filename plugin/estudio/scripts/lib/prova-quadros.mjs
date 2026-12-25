import fs from 'node:fs';
import path from 'node:path';
import { kitOfVideo } from './kit.mjs';
import {
  ENQUADRAMENTO, FOLHA_DE_CONTATO, IMAGE_FILE, PLANO, QUADROS_DA_PROVA,
} from './layout.mjs';
import { inconclusive, insideVideo } from './pacote.mjs';
import { isInsideVideo } from './plano-narrado.mjs';
import { roundMs } from './medidas.mjs';
import { outputOf, runToolAsync } from './programa.mjs';
import { DISK, FFMPEG_STEP } from './scheduler.mjs';
import { readJson } from './valores.mjs';

const VIEWING_LONG_SIDE = 960;
const SAMPLE_SIDE = 32;
const BLANK_DEVIATION = 3;
const SHEET_COLUMNS = 6;
const SHEET_TILE_HEIGHT = 360;
const SHEET_GAP = 6;
const BUFFER_BYTES = 16 * 1024 * 1024;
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

async function extractFrame({
  scheduler, ffmpeg, renderFile, media, tempo, file,
}) {
  const { width, height } = viewingSize(media);
  const graph = `[0:v:0]scale=${width}:${height},split[viewing][probe];[probe]scale=${SAMPLE_SIDE}:${SAMPLE_SIDE},format=gray[sample]`;
  const extracted = await scheduler.run(FFMPEG_STEP, () => outputOf(ffmpeg, [
    '-v', 'error', '-y', '-ss', String(tempo), '-i', renderFile, '-an', '-filter_complex', graph,
    '-map', '[viewing]', '-frames:v', '1', file,
    '-map', '[sample]', '-frames:v', '1', '-f', 'rawvideo', '-',
  ]));
  const sample = extracted.code === 0 ? extracted.stdout : null;
  if (!sample || sample.length !== SAMPLE_SIDE * SAMPLE_SIDE || !fs.existsSync(file)) return { problem: 'could not be extracted' };
  return deviationOf([...sample]) < BLANK_DEVIATION ? { problem: 'is a blank frame' } : {};
}

const lookSizeOf = (media) => ({ width: LOOK_WIDTH, height: Math.max(2, Math.round((LOOK_WIDTH * media.altura) / media.largura)) });

const MIDDLE_OF_SHOT = 0.5;
const isPercentPair = (value) => Array.isArray(value) && value.length === 2 && value.every((part) => typeof part === 'number' && part >= 0 && part <= 100);
const isColor = (value) => typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value);

function framingGraph({ width, height }, framing, background) {
  if (framing.modo === 'inteiro') {
    const share = framing.escala > 0 && framing.escala < 1 ? framing.escala : 1;
    return `scale=${Math.round(width * share)}:${Math.round(height * share)}:force_original_aspect_ratio=decrease:flags=area,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=0x${background.slice(1)}`;
  }
  const [x, y] = isPercentPair(framing.foco) ? framing.foco : [50, 50];
  const [toX, toY] = isPercentPair(framing.ate) ? framing.ate : [x, y];
  const kept = (from, to) => (from + (to - from) * MIDDLE_OF_SHOT) / 100;
  return `scale=${width}:${height}:force_original_aspect_ratio=increase:flags=area,crop=${width}:${height}:(iw-ow)*${kept(x, toX)}:(ih-oh)*${kept(y, toY)}`;
}

// The Narrado template grades every picture it shows (template/src/_shared/narrado.tsx):
// CSS brightness and saturate on the picture, the Kit's accent multiplied over it at the
// tom's `azul` opacity, a vignette and a bottom scrim in the Kit's background colour, and
// `escurecer` fading the shot to that colour. A dark grade makes many pictures look alike,
// so the reference is graded the same way before it is held against the frame.
const VIGNETTE_ALPHA = 0x99 / 255;
const SCRIM_ALPHA = 0xb3 / 255;
const VIGNETTE_CENTER = [0.5, 0.45];
const VIGNETTE_CLEAR_UNTIL = 0.55;
const SCRIM_CLEAR_UNTIL = 0.45;
const isTom = (value) => value && typeof value === 'object'
  && ['brilho', 'saturacao', 'azul'].every((key) => typeof value[key] === 'number' && Number.isFinite(value[key]) && value[key] >= 0);
const rgbOf = (color) => [1, 3, 5].map((start) => Number.parseInt(color.slice(start, start + 2), 16));

// The CSS filter `brightness(b) saturate(s)` as one colour matrix, rows R, G, B.
function pictureMatrix({ brilho, saturacao }) {
  const s = saturacao;
  return [
    [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s],
    [0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s],
    [0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s],
  ].map((row) => row.map((value) => value * brilho));
}

const mixerOf = (matrix) => `colorchannelmixer=${['r', 'g', 'b'].flatMap((out, row) => ['r', 'g', 'b'].map((from, column) => `${out}${from}=${matrix[row][column].toFixed(5)}`)).join(':')}`;

const clamp01 = (value) => Math.min(1, Math.max(0, value));

function vignetteAlpha(x, y, { width, height }) {
  const [centerX, centerY] = VIGNETTE_CENTER;
  const radiusX = Math.min(centerX, 1 - centerX) * width;
  const radiusY = Math.min(centerY, 1 - centerY) * height;
  const farthest = Math.hypot(Math.max(centerX, 1 - centerX) * width / radiusX, Math.max(centerY, 1 - centerY) * height / radiusY);
  const reach = Math.hypot((x - centerX * width) / radiusX, (y - centerY * height) / radiusY) / farthest;
  return VIGNETTE_ALPHA * clamp01((reach - VIGNETTE_CLEAR_UNTIL) / (1 - VIGNETTE_CLEAR_UNTIL));
}

function graded(look, size, { tom, escurecer, background, accent }) {
  if (!tom && !(escurecer > 0)) return look;
  const out = Buffer.from(look);
  const { width, height } = size;
  const fundo = rgbOf(background);
  const destaque = rgbOf(accent);
  const fade = escurecer > 0 ? escurecer * MIDDLE_OF_SHOT : 0;
  for (let row = 0; row < height; row += 1) {
    const y = row + 0.5;
    const scrim = tom ? SCRIM_ALPHA * clamp01((y / height - SCRIM_CLEAR_UNTIL) / (1 - SCRIM_CLEAR_UNTIL)) : 0;
    for (let column = 0; column < width; column += 1) {
      const vignette = tom ? vignetteAlpha(column + 0.5, y, size) : 0;
      const at = (row * width + column) * 3;
      for (let channel = 0; channel < 3; channel += 1) {
        let value = out[at + channel];
        if (tom) value *= 1 - tom.azul + (tom.azul * destaque[channel]) / 255;
        for (const alpha of [vignette, scrim, fade]) value += (fundo[channel] - value) * alpha;
        out[at + channel] = Math.round(Math.min(255, Math.max(0, value)));
      }
    }
  }
  return out;
}

function framingOf(dir) {
  const kit = kitOfVideo(dir);
  const background = isColor(kit?.cores?.fundo) ? kit.cores.fundo : '#000000';
  const accent = isColor(kit?.cores?.destaque) ? kit.cores.destaque : background;
  const enquadramento = readJson(path.join(dir, ENQUADRAMENTO));
  const cenas = enquadramento?.cenas;
  const shots = cenas && typeof cenas === 'object' && !Array.isArray(cenas) ? cenas : {};
  const tom = isTom(enquadramento?.tom) ? enquadramento.tom : null;
  return (scene) => {
    const shot = shots[String(scene.cena)];
    const framing = shot && typeof shot === 'object' ? shot : {};
    const escurecer = typeof framing.escurecer === 'number' && Number.isFinite(framing.escurecer) ? clamp01(framing.escurecer) : 0;
    return {
      framing, background, accent, tom: framing.tom === false ? null : tom, escurecer,
    };
  };
}

async function lookOf(scheduler, ffmpeg, file, size, {
  framing = {}, background = '#000000', accent = '#000000', tom = null, escurecer = 0,
} = {}) {
  const picture = tom ? `${mixerOf(pictureMatrix(tom))},` : '';
  const graph = `format=rgb24,${picture}${framingGraph(size, framing, background)},format=rgb24`;
  const { width, height } = size;
  const run = await scheduler.run(FFMPEG_STEP, () => runToolAsync(
    ffmpeg,
    ['-v', 'error', '-i', file, '-vf', graph, '-frames:v', '1', '-f', 'rawvideo', '-'],
    { maxBuffer: BUFFER_BYTES },
  ));
  if (run.status !== 0 || run.stdout.length !== width * height * 3) return null;
  return graded(run.stdout, size, {
    tom, escurecer, background, accent,
  });
}

function distance(left, right) {
  let total = 0;
  for (let index = 0; index < left.length; index += 1) total += Math.abs(left[index] - right[index]);
  return total / (left.length * 255);
}

async function shownPictureProblems({
  scheduler, ffmpeg, dir, media, folder, entries,
}) {
  const size = lookSizeOf(media);
  const framed = framingOf(dir);
  const looks = new Map();
  const lookOfShot = (scene) => {
    const { ativo } = scene.detalhes;
    const framing = framed(scene);
    const key = JSON.stringify([ativo, framing]);
    if (!looks.has(key)) {
      const file = isInsideVideo(ativo) && IMAGE_FILE.test(ativo) ? path.join(dir, ...ativo.split('/')) : null;
      looks.set(key, file && fs.existsSync(file) ? lookOf(scheduler, ffmpeg, file, size, framing) : null);
    }
    return looks.get(key);
  };
  const ownLooks = await Promise.all(entries.map(({ scene }) => scene.detalhes.ativo && lookOfShot(scene)));
  const stills = entries.map((entry, index) => ({ ...entry, own: ownLooks[index] })).filter(({ own }) => own);
  const shotOfAsset = new Map();
  stills.forEach(({ scene, own }) => { if (!shotOfAsset.has(scene.detalhes.ativo)) shotOfAsset.set(scene.detalhes.ativo, { scene, own }); });
  const shownLooks = await Promise.all(stills.map(({ scene }) => lookOf(scheduler, ffmpeg, path.join(folder, frameName(scene.cena)), size)));
  return stills.flatMap(({
    scene, quadro, own,
  }, index) => {
    const shown = shownLooks[index];
    if (!shown) return [];
    const ownDistance = distance(shown, own);
    const rivals = [...shotOfAsset.values()]
      .filter((other) => other.scene.detalhes.ativo !== scene.detalhes.ativo && distance(own, other.own) >= DISTINGUISHABLE_BY)
      .map((other) => ({ owner: other.scene, shownDistance: distance(shown, other.own) }));
    const closest = rivals.sort((first, second) => first.shownDistance - second.shownDistance)[0];
    if (!closest || ownDistance - closest.shownDistance <= SHOWS_ANOTHER_BY) return [];
    return [`${describe(quadro)} shows the picture of scene ${closest.owner.cena} (${closest.owner.detalhes.ativo}), not its own (${scene.detalhes.ativo})`];
  });
}

async function contactSheet({
  scheduler, ffmpeg, folder, files,
}) {
  const list = path.join(folder, 'folha.txt');
  const toSlashes = (file) => file.split(path.sep).join('/').replaceAll("'", "'\\''");
  fs.writeFileSync(list, files.map((file) => `file '${toSlashes(file)}'\nduration 1\n`).join(''));
  const columns = Math.min(files.length, SHEET_COLUMNS);
  const rows = Math.ceil(files.length / columns);
  const sheet = path.join(folder, FOLHA_DE_CONTATO);
  const run = await scheduler.run({ resource: DISK }, () => runToolAsync(ffmpeg, [
    '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list,
    '-vf', `scale=-2:${SHEET_TILE_HEIGHT},tile=${columns}x${rows}:padding=${SHEET_GAP}:margin=${SHEET_GAP}`, '-frames:v', '1', sheet,
  ], { maxBuffer: BUFFER_BYTES }));
  fs.rmSync(list, { force: true });
  return run.status === 0 && fs.existsSync(sheet) ? sheet : null;
}

function shotsOf({ scenes, folder, media }) {
  return scenes.map((scene) => {
    const tempo = roundMs((scene.inicio + scene.fim) / 2);
    const quadro = {
      cena: scene.cena, tempo, visual: scene.visual, ...scene.detalhes, arquivo: null,
    };
    return {
      scene, quadro, file: path.join(folder, frameName(scene.cena)), reached: tempo < media.duracao,
    };
  });
}

async function extractedShots({
  scheduler, shots, ffmpeg, renderFile, media,
}) {
  const reached = shots.filter((shot) => shot.reached);
  const extractions = await Promise.all(reached.map(({ quadro, file }) => extractFrame({
    scheduler, ffmpeg, renderFile, media, tempo: quadro.tempo, file,
  })));
  const extractionOf = new Map(reached.map((shot, index) => [shot, extractions[index]]));
  return shots.map((shot) => ({ ...shot, extraction: extractionOf.get(shot) }));
}

function judgedShots({ shots, media, pacoteFolder }) {
  const problems = [];
  const goodFrames = [];
  for (const {
    scene, quadro, file, reached, extraction,
  } of shots) {
    if (!reached) {
      problems.push(`${describe(quadro)} is after the render ends (${roundMs(media.duracao)} s)`);
      continue;
    }
    if (fs.existsSync(file)) quadro.arquivo = insideVideo(pacoteFolder, QUADROS_DA_PROVA, frameName(scene.cena));
    if (extraction.problem) problems.push(`${describe(quadro)} ${extraction.problem}`);
    else goodFrames.push({ scene, quadro });
  }
  return { problems, goodFrames };
}

export async function frameEntry({
  scheduler, ffmpeg, renderFile, media, dir, pacoteFolder, tipo,
}) {
  const scenes = planoScenes(dir, tipo === 'narrado');
  if (scenes.length === 0) return inconclusive('frames', 'the Vídeo has no Plano with scenes (plano.json) to hold the frames against');
  const folder = path.join(dir, ...pacoteFolder.split('/'), QUADROS_DA_PROVA);
  fs.rmSync(folder, { recursive: true, force: true });
  fs.mkdirSync(folder, { recursive: true });
  const shots = await extractedShots({
    scheduler, shots: shotsOf({ scenes, folder, media }), ffmpeg, renderFile, media,
  });
  const { problems, goodFrames } = judgedShots({ shots, media, pacoteFolder });
  if (tipo === 'narrado') {
    problems.push(...await shownPictureProblems({
      scheduler, ffmpeg, dir, media, folder, entries: goodFrames,
    }));
  }
  const quadros = shots.map(({ quadro }) => quadro);
  const files = quadros.filter(({ arquivo }) => arquivo).map(({ cena }) => path.join(folder, frameName(cena)));
  const sheet = files.length > 0 ? await contactSheet({
    scheduler, ffmpeg, folder: path.join(folder, '..'), files,
  }) : null;
  return {
    check: 'frames',
    status: problems.length > 0 ? 'failed' : 'passed',
    ...(problems.length > 0 ? { message: problems.join('; ') } : {}),
    quadros,
    folhaDeContato: sheet ? insideVideo(pacoteFolder, FOLHA_DE_CONTATO) : null,
  };
}

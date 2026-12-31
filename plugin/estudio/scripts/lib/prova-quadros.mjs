import fs from 'node:fs';
import path from 'node:path';
import { kitOfVideo } from './kit.mjs';
import { captionRowsOf, unreadableCaptions } from './legenda-legivel.mjs';
import {
  ENQUADRAMENTO, FOLHA_DE_CONTATO, IMAGE_FILE, PLANO, QUADROS_DA_PROVA,
} from './layout.mjs';
import { inconclusive, insideVideo } from './pacote.mjs';
import { tem } from './perspectiva.mjs';
import { isInsideVideo } from './plano-narrado.mjs';
import { roundMs } from './medidas.mjs';
import { outputOf, runToolAsync } from './programa.mjs';
import { DISK, FFMPEG_STEP } from './scheduler.mjs';
import { sombraDe, tomDaCena } from './tom.mjs';
import { readJson } from './valores.mjs';
import { isCollage } from './visuais.mjs';

const VIEWING_LONG_SIDE = 960;
const SAMPLE_SIDE = 32;
const BLANK_DEVIATION = 3;
const INSIDE_PICTURE = 255;
const SAME_GRAY = 6;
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
      cena: index + 1, inicio: cena?.inicio, fim: cena?.fim, visual: typeof cena?.visual === 'string' ? cena.visual : null, detalhes: narrado ? shotDetails(cena) : {}, naMesa: isCollage(cena),
    }))
    .filter(({ inicio, fim }) => isSeconds(inicio) && isSeconds(fim) && inicio < fim);
}

const describe = ({ cena, visual, tempo }) => `scene ${cena} (${visual ? `${visual}, ` : ''}at ${tempo} s)`;

function deviationOf(samples) {
  const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  return Math.sqrt(samples.reduce((sum, value) => sum + (value - mean) ** 2, 0) / samples.length);
}

// The mean gray of a frame's picture. A whole picture (`modo` "inteiro") leaves the Kit's background
// or a dark blurred copy beside it, and those say nothing about the picture, so its `mask` (from
// pictureMask) leaves them out, and `melted` (from meltedGrayOf) the dark of a picture that melts
// into the background.
export function brightnessOf(samples, mask, melted = null) {
  const picture = samples.filter((value, index) => (!mask || mask[index] === INSIDE_PICTURE) && (melted === null || value > melted + SAME_GRAY));
  const measured = picture.length > 0 ? picture : samples;
  return roundMs(measured.reduce((sum, value) => sum + value, 0) / measured.length);
}

function viewingSize(media) {
  const factor = Math.min(1, VIEWING_LONG_SIDE / Math.max(media.largura, media.altura));
  return { width: evenSide(media.largura * factor), height: evenSide(media.altura * factor) };
}

async function extractFrame({
  scheduler, ffmpeg, renderFile, media, tempo, file, mask, melted,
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
  const grays = [...sample];
  return deviationOf(grays) < BLANK_DEVIATION ? { problem: 'is a blank frame' } : { brilho: brightnessOf(grays, mask, melted) };
}

export const lookSizeOf = (media) => ({ width: LOOK_WIDTH, height: Math.max(2, Math.round((LOOK_WIDTH * media.altura) / media.largura)) });

const MIDDLE_OF_SHOT = 0.5;
const MIDDLE_OF_FRAME = 0.5;
const FREE_MARGIN = 0.06;
const isPercentPair = (value) => Array.isArray(value) && value.length === 2 && value.every((part) => typeof part === 'number' && part >= 0 && part <= 100);
const isColor = (value) => typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value);

// The box the template's `Whole` fits a picture in (template/src/_shared/narrado.tsx), as shares of
// the frame: all of it, or with `area` "livre" what the captions leave free, inside a margin.
function roomOf({ area }, legendas, size) {
  if (area !== 'livre') return { left: 0, top: 0, right: 1, bottom: 1 };
  const box = { left: FREE_MARGIN, top: FREE_MARGIN, right: 1 - FREE_MARGIN, bottom: 1 - FREE_MARGIN };
  if (legendas?.ativas !== true || legendas.posicao === 'centro') return box;
  const captions = captionRowsOf(legendas, size);
  return captions.top < MIDDLE_OF_FRAME ? { ...box, top: captions.bottom + FREE_MARGIN } : { ...box, bottom: captions.top - FREE_MARGIN };
}

// `escala` shows the picture smaller than that room, around the room's centre.
function wholeBox(framing, legendas, size) {
  const { left, top, right, bottom } = roomOf(framing, legendas, size);
  const given = framing.escala > 0 && framing.escala < 1 ? (1 - framing.escala) / 2 : 0;
  const [side, foot] = [(right - left) * given, (bottom - top) * given];
  return { left: left + side, top: top + foot, right: right - side, bottom: bottom - foot };
}

function wholePicture(size, { framing, legendas }, background) {
  const { width, height } = size;
  const box = wholeBox(framing, legendas, size);
  const [left, top] = [Math.round(width * box.left), Math.round(height * box.top)];
  const [boxWidth, boxHeight] = [Math.max(1, Math.round(width * (box.right - box.left))), Math.max(1, Math.round(height * (box.bottom - box.top)))];
  return `scale=${boxWidth}:${boxHeight}:force_original_aspect_ratio=decrease:flags=area,pad=${width}:${height}:${left}+(${boxWidth}-iw)/2:${top}+(${boxHeight}-ih)/2:color=0x${background.slice(1)}`;
}

// Where a picture shown whole sits in its frame: one byte per pixel of `size`, INSIDE_PICTURE where
// the picture covers it. Null for a picture that covers the frame, or one ffmpeg cannot read.
export async function pictureMask({
  scheduler, ffmpeg, file, frame, size, framed,
}) {
  if (framed.framing.modo !== 'inteiro') return null;
  const graph = `format=rgb24,lutrgb=r=255:g=255:b=255,${wholePicture(frame, framed, '#000000')},scale=${size.width}:${size.height}:flags=area,format=gray`;
  const run = await scheduler.run(FFMPEG_STEP, () => runToolAsync(
    ffmpeg,
    ['-v', 'error', '-i', file, '-vf', graph, '-frames:v', '1', '-f', 'rawvideo', '-'],
    { maxBuffer: BUFFER_BYTES },
  ));
  return run.status === 0 && run.stdout.length === size.width * size.height ? run.stdout : null;
}

function framingGraph(size, framed) {
  const { width, height } = size;
  const { framing, background } = framed;
  if (framing.modo === 'inteiro') return wholePicture(size, framed, background);
  const [x, y] = isPercentPair(framing.foco) ? framing.foco : [50, 50];
  const [toX, toY] = isPercentPair(framing.ate) ? framing.ate : [x, y];
  const kept = (from, to) => (from + (to - from) * MIDDLE_OF_SHOT) / 100;
  return `scale=${width}:${height}:force_original_aspect_ratio=increase:flags=area,crop=${width}:${height}:(iw-ow)*${kept(x, toX)}:(ih-oh)*${kept(y, toY)}`;
}

// The Narrado template grades every picture it shows (template/src/_shared/narrado.tsx):
// CSS brightness and saturate on the picture, the Kit's accent multiplied over it at the
// tom's `azul` opacity, a vignette and a bottom scrim in the Kit's background colour, as strong
// as the tom's `sombra`, `escurecer` fading the shot to that colour, and the dark edges a shot
// with the clima `tensao` breathes (Pulso, in movimento.tsx). A dark grade makes many pictures
// look alike, so the reference is graded the same way before it is held against the frame.
const VIGNETTE_ALPHA = 0x99 / 255;
const SCRIM_ALPHA = 0xb3 / 255;
const VIGNETTE_CENTER = [0.5, 0.45];
const VIGNETTE_CLEAR_UNTIL = 0.55;
const SCRIM_CLEAR_UNTIL = 0.45;
const PULSO_ALPHA = (0xf0 / 255) * 0.55;
const PULSO_CENTER = [0.5, 0.5];
const PULSO_CLEAR_UNTIL = 0.45;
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

// CSS clips what `brightness` lifts past white before `saturate` reads it, so a lift is a step of
// its own; and ffmpeg's colour mixer takes no factor above 2, so a strong matrix is mixed at half
// and doubled.
const MIXER_LIMIT = 2;
const liftOf = (gain) => `lutrgb=${['r', 'g', 'b'].map((channel) => `${channel}='min(255,val*${gain})'`).join(':')}`;
function pictureFilter({ brilho, saturacao }) {
  const lift = brilho > 1 ? [liftOf(brilho)] : [];
  const matrix = pictureMatrix({ brilho: Math.min(1, brilho), saturacao });
  const strong = matrix.flat().some((factor) => Math.abs(factor) > MIXER_LIMIT);
  const mixed = strong ? [mixerOf(matrix.map((row) => row.map((factor) => factor / MIXER_LIMIT))), liftOf(MIXER_LIMIT)] : [mixerOf(matrix)];
  return [...lift, ...mixed].join(',');
}

const clamp01 = (value) => Math.min(1, Math.max(0, value));

// The alpha of a CSS `radial-gradient(ellipse at centre, clear until, alpha 100%)` at one point.
function ellipseAlpha(x, y, { width, height }, { center: [centerX, centerY], clearUntil, alpha }) {
  const radiusX = Math.min(centerX, 1 - centerX) * width;
  const radiusY = Math.min(centerY, 1 - centerY) * height;
  const farthest = Math.hypot(Math.max(centerX, 1 - centerX) * width / radiusX, Math.max(centerY, 1 - centerY) * height / radiusY);
  const reach = Math.hypot((x - centerX * width) / radiusX, (y - centerY * height) / radiusY) / farthest;
  return alpha * clamp01((reach - clearUntil) / (1 - clearUntil));
}

function graded(look, size, {
  tom, escurecer, tensao, background, accent,
}) {
  if (!tom && !(escurecer > 0) && !tensao) return look;
  const out = Buffer.from(look);
  const { width, height } = size;
  const fundo = rgbOf(background);
  const destaque = rgbOf(accent);
  const fade = escurecer > 0 ? escurecer * MIDDLE_OF_SHOT : 0;
  const sombra = tom ? sombraDe(tom) : 0;
  const vignette = { center: VIGNETTE_CENTER, clearUntil: VIGNETTE_CLEAR_UNTIL, alpha: VIGNETTE_ALPHA * sombra };
  const pulso = { center: PULSO_CENTER, clearUntil: PULSO_CLEAR_UNTIL, alpha: tensao ? PULSO_ALPHA : 0 };
  for (let row = 0; row < height; row += 1) {
    const y = row + 0.5;
    const scrim = SCRIM_ALPHA * sombra * clamp01((y / height - SCRIM_CLEAR_UNTIL) / (1 - SCRIM_CLEAR_UNTIL));
    for (let column = 0; column < width; column += 1) {
      const over = [ellipseAlpha(column + 0.5, y, size, vignette), scrim, fade, ellipseAlpha(column + 0.5, y, size, pulso)];
      const at = (row * width + column) * 3;
      for (let channel = 0; channel < 3; channel += 1) {
        let value = out[at + channel];
        if (tom) value *= 1 - tom.azul + (tom.azul * destaque[channel]) / 255;
        for (const alpha of over) value += (fundo[channel] - value) * alpha;
        out[at + channel] = Math.round(Math.min(255, Math.max(0, value)));
      }
    }
  }
  return out;
}

const LUMA = [0.299, 0.587, 0.114];
const grayOfRgb = (red, green, blue) => LUMA[0] * red + LUMA[1] * green + LUMA[2] * blue;

// The gray a whole picture on black fades into: with `clarear` the template shows only what is
// lighter than the Kit's background.
const meltedGrayOf = ({ framing, background }) => (framing.modo === 'inteiro' && framing.clarear && framing.fundo !== 'desfocado' ? grayOfRgb(...rgbOf(background)) : null);

export function framingOf(dir) {
  const kit = kitOfVideo(dir);
  const background = isColor(kit?.cores?.fundo) ? kit.cores.fundo : '#000000';
  const accent = isColor(kit?.cores?.destaque) ? kit.cores.destaque : background;
  const enquadramento = readJson(path.join(dir, ENQUADRAMENTO));
  const cenas = enquadramento?.cenas;
  const shots = cenas && typeof cenas === 'object' && !Array.isArray(cenas) ? cenas : {};
  return (scene) => {
    const shot = shots[String(scene.cena)];
    const framing = shot && typeof shot === 'object' ? shot : {};
    const escurecer = typeof framing.escurecer === 'number' && Number.isFinite(framing.escurecer) ? clamp01(framing.escurecer) : 0;
    return {
      framing, background, accent, legendas: kit?.legendas, tom: tomDaCena(framing.tom, enquadramento?.tom), escurecer, tensao: framing.clima === 'tensao',
    };
  };
}

export async function lookOf(scheduler, ffmpeg, file, size, {
  framing = {}, background = '#000000', accent = '#000000', legendas = null, tom = null, escurecer = 0, tensao = false,
} = {}, second = 0) {
  const picture = tom ? `${pictureFilter(tom)},` : '';
  const graph = `format=rgb24,${picture}${framingGraph(size, { framing, background, legendas })},format=rgb24`;
  const { width, height } = size;
  const run = await scheduler.run(FFMPEG_STEP, () => runToolAsync(
    ffmpeg,
    ['-v', 'error', ...(second > 0 ? ['-ss', String(second)] : []), '-i', file, '-vf', graph, '-frames:v', '1', '-f', 'rawvideo', '-'],
    { maxBuffer: BUFFER_BYTES },
  ));
  if (run.status !== 0 || run.stdout.length !== width * height * 3) return null;
  return graded(run.stdout, size, {
    tom, escurecer, tensao, background, accent,
  });
}

// The brightness a picture will have in the finished frame, from its file and its framing alone.
export function brightnessOfLook(look, mask, framed) {
  const grays = Array.from({ length: look.length / 3 }, (_, pixel) => grayOfRgb(look[pixel * 3], look[pixel * 3 + 1], look[pixel * 3 + 2]));
  return brightnessOf(grays, mask, meltedGrayOf(framed));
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
  // The picture of a collage lies on a table beside others, so its frame is no copy of its file.
  const ownLooks = await Promise.all(entries.map(({ scene }) => scene.detalhes.ativo && !scene.naMesa && lookOfShot(scene)));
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

// Which caption colours cannot be read in each finished frame, for a Kit whose captions have no outline.
export async function unreadableByShot({
  scheduler, ffmpeg, dir, quadros, kit, media,
}) {
  const size = viewingSize(media);
  return Promise.all(quadros.filter(({ arquivo }) => arquivo).map(async ({ cena, arquivo }) => {
    const shown = await lookOf(scheduler, ffmpeg, path.join(dir, ...arquivo.split('/')), size);
    return { cena, ilegiveis: shown ? unreadableCaptions(kit, shown, size) : [] };
  }));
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
  scheduler, shots, ffmpeg, renderFile, media, dir,
}) {
  const reached = shots.filter((shot) => shot.reached);
  const framed = framingOf(dir);
  const maskOf = ({ detalhes: { ativo }, ...scene }) => (isInsideVideo(ativo) ? pictureMask({
    scheduler, ffmpeg, file: path.join(dir, ...ativo.split('/')), frame: viewingSize(media), size: { width: SAMPLE_SIDE, height: SAMPLE_SIDE }, framed: framed(scene),
  }) : null);
  const extractions = await Promise.all(reached.map(async ({ scene, quadro, file }) => extractFrame({
    scheduler, ffmpeg, renderFile, media, tempo: quadro.tempo, file, mask: await maskOf(scene), melted: meltedGrayOf(framed(scene)),
  })));
  const extractionOf = new Map(reached.map((shot, index) => [shot, extractions[index]]));
  return shots.map((shot) => ({ ...shot, extraction: extractionOf.get(shot) }));
}

function judgedShots({
  shots, media, pacoteFolder, narrado,
}) {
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
    if (extraction.problem) {
      problems.push(`${describe(quadro)} ${extraction.problem}`);
      continue;
    }
    if (narrado) quadro.brilho = extraction.brilho;
    goodFrames.push({ scene, quadro });
  }
  return { problems, goodFrames };
}

export async function frameEntry({
  scheduler, ffmpeg, renderFile, media, dir, pacoteFolder, tipo,
}) {
  const narrado = tem(tipo, 'narracao');
  const scenes = planoScenes(dir, narrado);
  if (scenes.length === 0) return inconclusive('frames', 'the Vídeo has no Plano with scenes (plano.json) to hold the frames against');
  const folder = path.join(dir, ...pacoteFolder.split('/'), QUADROS_DA_PROVA);
  fs.rmSync(folder, { recursive: true, force: true });
  fs.mkdirSync(folder, { recursive: true });
  const shots = await extractedShots({
    scheduler, shots: shotsOf({ scenes, folder, media }), ffmpeg, renderFile, media, dir,
  });
  const { problems, goodFrames } = judgedShots({
    shots, media, pacoteFolder, narrado,
  });
  if (narrado) {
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

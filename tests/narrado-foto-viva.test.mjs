import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../plugin/estudio/mcp/file-hash.mjs';
import { cleanup } from './support/narrado.mjs';
import { runBatch } from './support/comandos.mjs';
import { PROJETO, RENDER_CENAS, VIDEO, videoComRender } from './support/construcao.mjs';
import { ffmpeg, needsRender, pixelsNear } from './support/tools.mjs';
import { boundsOf, pixelsMatching, pixelsOf } from './support/pixels.mjs';

export const resourceClasses = ['render'];

after(cleanup);

const ACCENT = '#FFD700';
const FRAME = { width: 1920, height: 1080 };
const NEAR = '#E03030';
const FAR = '#3050E0';
const WORD = 2;
const cue = { indice: WORD, palavra: `palavra${WORD}` };
const QUIET = { camera: 'panoramica' };

// A grey photo with a red block (near) on the left half and a blue one (far) on the right, the
// same size and height, and its map: one half near, the left one unless told otherwise, the other far.
function writeScene(video, nearHalf) {
  fs.mkdirSync(path.join(video, 'construcao', 'profundidade'), { recursive: true });
  const photo = path.join(video, 'ativos', 'verde.png');
  const block = (color, x) => `drawbox=x=${x}:y=440:w=200:h=200:color=0x${color.slice(1)}:t=fill`;
  ffmpeg('-f', 'lavfi', '-i', `color=c=0x808080:s=${FRAME.width}x${FRAME.height}`, '-vf', `${block(NEAR, 380)},${block(FAR, 1340)}`, '-frames:v', '1', photo);
  ffmpeg('-f', 'lavfi', '-i', 'color=c=black:s=960x540', '-vf', `drawbox=x=${nearHalf === 'right' ? 480 : 0}:y=0:w=480:h=540:color=white:t=fill,format=gray`, '-frames:v', '1', path.join(video, 'construcao', 'profundidade', 'cena.png'));
  return photo;
}

function estudioWith({ tratamento, mapa, quadro, nearHalf }) {
  const { dir, video } = videoComRender({
    cenas: [{ ...RENDER_CENAS[0], ...(tratamento ? { tratamento } : {}), fim: 6 }], recorded: false, kit: { cores: { destaque: ACCENT } },
  });
  const photo = writeScene(video, nearHalf);
  const written = (name, value) => fs.writeFileSync(path.join(video, 'construcao', name), JSON.stringify(value));
  written('enquadramento.json', { cenas: { 1: quadro } });
  if (mapa) written('profundidade/mapas.json', { schemaVersion: 1, mapas: { 'ativos/verde.png': { arquivo: 'construcao/profundidade/cena.png', sha256: sha256Of(photo) } } });
  return dir;
}

async function stillsOf(dir, frames) {
  const props = { projeto: PROJETO, video: VIDEO, formato: null, legenda: [] };
  const quadros = frames.map((quadro) => ({ arquivo: `${quadro}.png`, destino: path.join(dir, 'saida', `${quadro}.png`), composicao: 'NarradoLongo', quadro, props }));
  await runBatch(dir, { quadros });
  return Object.fromEntries(quadros.map(({ quadro, destino }) => [quadro, destino]));
}

const START = 2;
const END = 140;
const placeOf = (file, color) => {
  const { x0, x1 } = boundsOf(pixelsMatching(pixelsOf(file, FRAME), color, { tolerance: 60 }));
  return (x0 + x1) / 2;
};
const travel = (stills, color) => placeOf(stills[END], color) - placeOf(stills[START], color);

let clean;
let living;
let unmapped;
let marked;
let cornered;
before(async () => {
  if (needsRender.skip) return;
  const marcas = [
    { tipo: 'circulo', em: [25, 50], raio: 8, gatilho: cue }, { tipo: 'texto', em: [50, 20], texto: 'Aqui', gatilho: { indice: 4, palavra: 'palavra4' } },
  ];
  [clean, living, unmapped, marked, cornered] = await Promise.all([
    stillsOf(estudioWith({ quadro: QUIET }), [START, END]),
    stillsOf(estudioWith({ tratamento: 'viva', mapa: true, quadro: QUIET }), [START, END]),
    stillsOf(estudioWith({ tratamento: 'viva', mapa: false, quadro: QUIET }), [START, END]),
    stillsOf(estudioWith({ tratamento: 'viva', mapa: true, quadro: { ...QUIET, marcas } }), [START, WORD * 15 - 1, WORD * 15 + 16, 90]),
    stillsOf(estudioWith({ tratamento: 'viva', mapa: true, nearHalf: 'right', quadro: { camera: 'deriva', foco: [100, 50] } }), [START, END]),
  ]);
});

test('in a living photo what is near travels away from what is far, and in a clean one all of it moves together', needsRender, () => {
  const apart = (stills) => Math.abs(travel(stills, NEAR) - travel(stills, FAR));
  assert.ok(apart(clean) < 4, `the clean photo came apart by ${apart(clean)} px`);
  assert.ok(apart(living) > 40, `near and far moved together (${apart(living)} px)`);
});

test('a living photo without its map is still drawn, flat, and the render does not stop', needsRender, () => {
  assert.ok(Math.abs(travel(unmapped, NEAR) - travel(unmapped, FAR)) < 4);
});

test('a living photo fills the frame at both ends of its path, also when its focus is at a side, with no background at an edge', needsRender, () => {
  for (const file of [living, cornered].flatMap(Object.values)) {
    for (const x of [0, FRAME.width - 12]) assert.equal(pixelsNear(file, '#808080', { region: { x, y: 0, width: 12, height: FRAME.height }, tolerance: 30 }), 12 * FRAME.height, `background at x=${x} of ${file}`);
  }
});

test('a mark waits for its word, in the accent color of the Kit, and stays on what it marks as the camera moves', needsRender, () => {
  const ink = (file) => pixelsMatching(pixelsOf(file, FRAME), ACCENT, { inside: { x0: 0, y0: 300, x1: FRAME.width, y1: 800 } });
  assert.equal(ink(marked[WORD * 15 - 1]).length, 0, 'the mark came before its word');
  const drawn = Object.fromEntries([WORD * 15 + 16, 90].map((frame) => [frame, boundsOf(ink(marked[frame]))]));
  for (const [frame, { x0, x1 }] of Object.entries(drawn)) {
    assert.ok(Math.abs((x0 + x1) / 2 - placeOf(marked[frame], NEAR)) < 25, `the circle left the block at frame ${frame}`);
  }
  assert.ok(pixelsNear(marked[90], ACCENT, { region: { x: 860, y: 160, width: 200, height: 110 } }) > 3000, 'the written mark is not on its word');
});

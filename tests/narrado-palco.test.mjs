import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import { runBatch } from './support/comandos.mjs';
import { PROJETO, VIDEO, changePlano, videoComRender } from './support/construcao.mjs';
import { needsRender } from './support/tools.mjs';
import { boundsOf, lumaOf, pixelAt, pixelsOf } from './support/pixels.mjs';

export const resourceClasses = ['render'];

after(cleanup);

const FRAME = { width: 1920, height: 1080 };
const STANDING = { width: 1080, height: 1920 };
const SHOT = 6;
const cue = (indice) => ({ indice, palavra: `palavra${indice}` });
const MAQUETE = 'construcao/maquetes/predio.json';
const DESENHO = 'construcao/desenhos/corte.svg';
const TORRE = { id: 'torre', forma: 'bloco', em: [0, 0], tamanho: [18, 12, 40], andares: 12 };
const ESCADA = { id: 'escada', forma: 'barra', de: [16, 0, 14], ate: [6, 26, 7], largura: 2.4, cor: 'destaque' };
const CORTE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080">
  <g id="predio"><rect x="600" y="140" width="700" height="800" fill="var(--claro)" stroke="var(--tinta)" stroke-width="7"/></g>
  <g id="escada"><rect x="820" y="400" width="240" height="300" fill="var(--destaque)" stroke="none"/></g>
  <text id="conta" x="100" y="200" font-size="90" fill="var(--tinta)">25</text>
</svg>`;
// A drawing whose dark ground goes to its own four edges, with two parts nearly as tall as it is: in a
// vertical frame, a view that holds one is a sliver smaller than the drawing, and the other a sliver larger.
const ESCURO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080">
  <rect width="1920" height="1080" fill="var(--tinta)"/>
  <g id="poste"><rect x="880" y="80" width="160" height="920" fill="var(--destaque)"/></g>
  <g id="mastro"><rect x="1470" y="65" width="60" height="950" fill="var(--destaque)"/></g>
</svg>`;
// Two shots of one stage, on the words the test Narração says every half second.
const PASSOS = {
  1: [{ acao: 'camera', alvo: ['torre', 'escada'], giro: 30, altura: 14 }, { acao: 'surgir', alvo: 'escada', gatilho: cue(4), durante: 1 }],
  2: [{ acao: 'realcar', alvo: 'torre', andares: [9, 12], gatilho: cue(16) }],
};
const NO_DESENHO = {
  1: [{ acao: 'surgir', alvo: 'escada', gatilho: cue(4), durante: 1 }],
  2: [{ acao: 'riscar', alvo: 'escada', gatilho: cue(16) }, { acao: 'camera', alvo: 'escada', gatilho: cue(18), durante: 1 }],
};
const shotsOf = (tipo) => [0, SHOT].map((inicio) => ({
  tipo, inicio, fim: inicio + SHOT, visual: 'a escada diante do prédio', funcao: 'explicar', entende: 'a escada não chegava ao topo',
  ativo: tipo === 'maquete' ? MAQUETE : DESENHO, gatilho: cue(inicio * 2), ...(tipo === 'maquete' ? { medidas: ['altura 40 m (af-1)'] } : {}),
}));

function videoWithStage(tipo, passos, desenho = CORTE) {
  const fixture = videoComRender({ duracao: SHOT * 2, recorded: false, kit: { canal: { template: { planosPorMinuto: 10, loudnessLufs: -16 } }, cores: { destaque: '#FFD700' }, movimento: { transicao: 'fusão lenta', entradaMs: 600 } } });
  changePlano(fixture, (plano) => { plano.cenas = shotsOf(tipo); });
  const written = (name, value) => {
    fs.mkdirSync(path.dirname(path.join(fixture.video, name)), { recursive: true });
    fs.writeFileSync(path.join(fixture.video, name), value);
  };
  written(MAQUETE, JSON.stringify({ pecas: [TORRE, ESCADA] }));
  written(DESENHO, desenho);
  written('construcao/enquadramento.json', JSON.stringify({ cenas: Object.fromEntries(Object.entries(passos).map(([cena, list]) => [cena, { passos: list }])) }));
  return fixture;
}

async function stillsOf({ dir }, frames, composicao = 'NarradoLongo', size = FRAME) {
  const props = { projeto: PROJETO, video: VIDEO, formato: null, legenda: [] };
  const quadros = frames.map((quadro) => ({ arquivo: `${quadro}.png`, destino: path.join(dir, 'saida', `${quadro}.png`), composicao, quadro, props }));
  await runBatch(dir, { quadros });
  return Object.fromEntries(quadros.map(({ quadro, destino }) => [quadro, pixelsOf(destino, size)]));
}

// The yellow of the Kit's accent, in the sun or in the shade.
function accentOf({ width, data }) {
  const found = [];
  for (let at = 0; at < data.length; at += 3) if (data[at] - data[at + 2] > 60 && data[at + 1] > 80) found.push({ x: (at / 3) % width, y: Math.floor(at / 3 / width) });
  return found;
}
const differenceOf = (one, other) => one.data.reduce((sum, value, at) => sum + Math.abs(value - other.data[at]), 0) / one.data.length;

// The points of the outermost pixels of the frame, between two of its rows, that are lighter than a dark ground.
function lightOnTheRim(still, rows = [0, still.height]) {
  const found = [];
  const look = (x, y) => { if (y >= rows[0] && y < rows[1] && lumaOf(pixelAt(still, x, y)) > 70) found.push([x, y]); };
  for (let depth = 0; depth < 3; depth += 1) {
    for (let x = 0; x < still.width; x += 1) [depth, still.height - 1 - depth].forEach((y) => look(x, y));
    for (let y = 0; y < still.height; y += 1) [depth, still.width - 1 - depth].forEach((x) => look(x, y));
  }
  return found;
}

const [BEFORE, RISING, RISEN, LAST, NEXT, WORDS, END] = [59, 72, 100, 179, 181, 238, 350];
let maquette;
let drawing;
before(async () => {
  if (needsRender.skip) return;
  maquette = await stillsOf(videoWithStage('maquete', PASSOS), [BEFORE, RISING, RISEN, LAST, NEXT, WORDS, 270]);
  drawing = await stillsOf(videoWithStage('desenho', NO_DESENHO), [BEFORE, RISEN, LAST, NEXT, 300, END]);
});

test('a part of the maquette is not there before its word, then rises, and stays', needsRender, () => {
  assert.equal(accentOf(maquette[BEFORE]).length, 0, 'the ladder came before its word');
  const top = (still) => boundsOf(accentOf(still)).y0;
  assert.ok(accentOf(maquette[RISING]).length > 200 && top(maquette[RISING]) > top(maquette[RISEN]) + 40, 'the ladder did not rise');
  assert.ok(accentOf(maquette[RISEN]).length > 2000);
});

test('the next shot of a stage goes on from where it stood, with no cut and no dissolve of the Kit', needsRender, () => {
  assert.ok(differenceOf(maquette[LAST], maquette[NEXT]) < 1.5, `the maquette jumped by ${differenceOf(maquette[LAST], maquette[NEXT])}`);
  assert.ok(differenceOf(drawing[LAST], drawing[NEXT]) < 3, `the drawing jumped by ${differenceOf(drawing[LAST], drawing[NEXT])}`);
  assert.ok(accentOf(maquette[270]).length > accentOf(maquette[WORDS]).length + 3000, 'the floors were not marked on their word');
});

test('a part of the drawing waits for its word, and the camera goes to what is said', needsRender, () => {
  assert.equal(accentOf(drawing[BEFORE]).length, 0, 'the part was drawn before its word');
  const widthOf = (still) => { const { x0, x1 } = boundsOf(accentOf(still)); return x1 - x0; };
  assert.ok(widthOf(drawing[RISEN]) > 200 && widthOf(drawing[END]) > widthOf(drawing[RISEN]) * 1.6, `${widthOf(drawing[RISEN])} then ${widthOf(drawing[END])}`);
});

// One still for each of the six drawings the tremble goes through, then the views of the two parts.
const TREMBLING = [20, 24, 28, 32, 36, 40];
const [ON_THE_POST, ON_THE_MAST] = [[110, 170], [290, 320]];
const TO_THE_PARTS = { 1: [{ acao: 'camera', alvo: 'poste', gatilho: cue(4), durante: 1 }], 2: [{ acao: 'camera', alvo: 'mastro', gatilho: cue(16), durante: 1 }] };

test('the tremble of a drawing never brings the paper behind it to the edges of the frame', needsRender, async () => {
  const stills = await stillsOf(videoWithStage('desenho', TO_THE_PARTS, ESCURO), [...TREMBLING, ...ON_THE_POST, ...ON_THE_MAST]);
  for (const [frame, still] of Object.entries(stills)) assert.equal(lightOnTheRim(still).length, 0, `frame ${frame}: ${lightOnTheRim(still).length} light points on the rim`);
});

test('in a vertical frame no line of paper comes and goes at an edge: there is none, or a strip clear of the drawing', needsRender, async () => {
  const stills = await stillsOf(videoWithStage('desenho', TO_THE_PARTS, ESCURO), [...TREMBLING, ...ON_THE_POST, ...ON_THE_MAST], 'NarradoCurto', STANDING);
  const lightAt = (frame, rows) => lightOnTheRim(stills[frame], rows).length;
  const sides = [STANDING.height / 2 - 250, STANDING.height / 2 + 250];
  for (const frame of [...TREMBLING, ...ON_THE_MAST]) assert.equal(lightAt(frame, sides), 0, `frame ${frame}: ${lightAt(frame, sides)} light points at the sides`);
  for (const frame of ON_THE_POST) assert.equal(lightAt(frame), 0, `frame ${frame}: ${lightAt(frame)} light points on the rim`);
  for (const frame of ON_THE_MAST) {
    const [top, foot] = [lightAt(frame, [0, 3]), lightAt(frame, [STANDING.height - 3, STANDING.height])];
    assert.ok(Math.min(top, foot) >= STANDING.width * 3, `frame ${frame}: ${top} light points at the top and ${foot} at the foot, not a whole strip`);
  }
});

test('a part that moved leaves no line of paper that comes and goes, and a drawing twice as wide as it is tall is shown whole', needsRender, async () => {
  const moved = { 1: [{ acao: 'mover', alvo: 'poste', por: [-60, 0], gatilho: cue(1), durante: 0.5 }, { acao: 'camera', alvo: 'poste', gatilho: cue(4), durante: 1 }] };
  const stills = await stillsOf(videoWithStage('desenho', moved, ESCURO), ON_THE_POST, 'NarradoCurto', STANDING);
  for (const [frame, still] of Object.entries(stills)) assert.equal(lightOnTheRim(still).length, 0, `frame ${frame}: ${lightOnTheRim(still).length} light points on the rim`);

  const long = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2000 1000"><rect x="100" y="400" width="1800" height="200" fill="var(--destaque)"/></svg>';
  const [whole] = Object.values(await stillsOf(videoWithStage('desenho', {}, long), [60]));
  const { x0, x1 } = boundsOf(accentOf(whole));
  assert.ok(x0 > 30 && x1 < FRAME.width - 30, `the drawing goes from ${x0} to ${x1}`);
});

test('in a vertical frame a part keeps its room, and the camera follows a part that moves with no jump', needsRender, async () => {
  const drawing = (parts) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080">${parts}</svg>`;
  const wide = drawing('<g id="casa"><rect x="640" y="330" width="575" height="420" fill="var(--destaque)"/></g>');
  const [seen] = Object.values(await stillsOf(videoWithStage('desenho', { 1: [{ acao: 'camera', alvo: 'casa' }] }, wide), [60], 'NarradoCurto', STANDING));
  const { x0, x1 } = boundsOf(accentOf(seen));
  assert.ok(x0 > 40 && x1 < STANDING.width - 40, `the part goes from ${x0} to ${x1}`);

  const pair = drawing('<g id="a"><rect x="600" y="440" width="150" height="150" fill="var(--destaque)"/></g><g id="b"><rect x="890" y="440" width="150" height="150" fill="var(--meio)"/></g>');
  const passos = { 1: [{ acao: 'camera', alvo: ['a', 'b'] }, { acao: 'mover', alvo: 'b', por: [200, 0], gatilho: cue(2), durante: 3 }] };
  const following = await stillsOf(videoWithStage('desenho', passos, pair), Array.from({ length: 17 }, (_, n) => 50 + n * 3), 'NarradoCurto', STANDING);
  const widths = Object.values(following).map((still) => { const box = boundsOf(accentOf(still)); return box.x1 - box.x0; });
  assert.ok(widths[0] > widths.at(-1) * 1.2, `the view did not open: ${widths}`);
  widths.slice(1).forEach((width, n) => assert.ok(widths[n] / width < 1.05, `the view jumped: ${widths}`));
});

test('the camera waits on a part that is still to rise, and a place of the ground is two numbers', needsRender, async () => {
  const passos = {
    1: [{ acao: 'camera', em: [0, 0], raio: 22 }, { acao: 'camera', alvo: 'escada', gatilho: cue(3), durante: 0.8 }, { acao: 'surgir', alvo: 'escada', gatilho: cue(6) }],
    2: [{ acao: 'sumir', alvo: 'escada', gatilho: cue(16), durante: 0.1 }],
  };
  const stills = await stillsOf(videoWithStage('maquete', passos), [20, 89, 92, 238, 246]);
  const lit = ({ data }) => new Set(data.filter((_, at) => at % 997 === 0)).size;
  assert.ok(lit(stills[20]) > 40, 'the camera went to an empty place');
  assert.ok(differenceOf(stills[89], stills[92]) < 2, `the view jumped by ${differenceOf(stills[89], stills[92])} when the part began to rise`);
  assert.ok(differenceOf(stills[238], stills[246]) < 6, `the view jumped by ${differenceOf(stills[238], stills[246])} when the part left`);
});

test('two renders of one maquette are the same picture', needsRender, async () => {
  const again = await stillsOf(videoWithStage('maquete', PASSOS), [RISEN]);
  assert.equal(differenceOf(again[RISEN], maquette[RISEN]), 0);
});

test('the render is refused for a stage nobody drew, for a step that names no part, and is old when a drawing changes', needsRender, () => {
  const fixture = videoWithStage('maquete', { ...PASSOS, 2: [{ acao: 'realcar', alvo: 'ponte', gatilho: cue(16) }] });
  assert.equal(run('mixar-audio', fixture.dir, PROJETO, VIDEO, 'ffmpeg', 'ffprobe').out.mixed, true);
  const plan = () => run('partes-do-render', fixture.dir, PROJETO, VIDEO, 'ffmpeg', 'ffprobe').out;
  assert.deepEqual([plan().reason, plan().problemas[0].cena], ['invalid-enquadramento', 2]);
  fs.writeFileSync(path.join(fixture.video, 'construcao', 'enquadramento.json'), JSON.stringify({ cenas: { 1: { passos: PASSOS[1] }, 2: { passos: PASSOS[2] } } }));
  const planned = plan();
  assert.equal(planned.planned, true, JSON.stringify(planned));
  const still = () => run('comandos-de-render', fixture.dir, PROJETO, VIDEO, '{"quadros": [{"quadro": 30, "arquivo": "a.png"}]}').out;
  const shared = path.join(fixture.dir, 'src', '_shared', 'maquete.tsx');
  const current = fs.readFileSync(shared, 'utf8');
  assert.equal(still().answered, true, JSON.stringify(still()));
  fs.writeFileSync(shared, `${current}// older\n`);
  assert.deepEqual([still().reason, still().arquivos], ['modelo-desatualizado', ['src/_shared/maquete.tsx']]);
  fs.writeFileSync(shared, current);
  const file = path.join(fixture.video, MAQUETE);
  fs.writeFileSync(file, JSON.stringify({ pecas: [{ ...TORRE, andares: 13 }, ESCADA] }));
  const asked = run('comandos-de-render', fixture.dir, PROJETO, VIDEO, '{"partes": true}').out;
  assert.equal(asked.reason, 'stale-partes', JSON.stringify(asked));
  fs.renameSync(file, `${file}.antes`);
  assert.deepEqual(plan().cenas, [1, 2].map((cena) => ({ cena, tipo: 'maquete', ativo: MAQUETE })));
});

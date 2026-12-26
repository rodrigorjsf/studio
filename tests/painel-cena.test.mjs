import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { pluginRoot } from './support/mcp-session.mjs';

const { TILE, BALLOON_MS, layoutOf, pathOf, createScene } = await import(pathToFileURL(path.join(pluginRoot, 'painel', 'pagina', 'cena.mjs')).href);

const cast = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'painel', 'elenco.json'), 'utf8'));
const layout = layoutOf(cast);
const NOW = 1_000_000;
const SECOND = 1000;

const personaIds = [...Object.keys(cast.personas), 'helper'];
const areaOfPersona = (persona) => (persona === 'helper' ? cast.ajudante.area : cast.personas[persona].area);

const working = (persona, over = {}) => ({
  id: over.id ?? `a-${persona}`,
  session: 's1',
  sessionNumber: 1,
  persona,
  name: persona === 'helper' ? 'Ajudante' : cast.personas[persona].name,
  area: areaOfPersona(persona),
  project: null,
  video: null,
  status: 'working',
  work: 'working',
  sentence: 'Trabalhando no Vídeo',
  outsideKind: null,
  verdict: null,
  result: null,
  endText: null,
  since: NOW - 5 * SECOND,
  lastNews: NOW - SECOND,
  until: null,
  ...over,
});

const finished = (persona, over = {}) => working(persona, {
  status: 'finished', verdict: 'finished', result: over.result ?? 'terminou', endText: over.result ?? 'terminou', until: NOW - 2 * SECOND, ...over,
});

const director = (over = {}) => ({
  session: 's1', sessionNumber: 1, status: 'free', reason: null, sentence: 'Livre, sem nada em andamento', work: null, area: 'direcao', ...over,
});

const stateOf = ({ directors = [director()], personas = [], needed = false, neededReason = null, neededSentence = null } = {}) => ({
  now: NOW, title: 'Painel do Estúdio', needed, neededReason, neededSentence, waiting: [], directors, personas, events: [],
});

const sceneWith = (state, options = { snap: true }) => {
  const scene = createScene(layout);
  scene.update(state, NOW, options);
  return scene;
};

const figureOf = (scene, persona) => scene.figures().find((figure) => figure.persona === persona);
const viewOf = (scene, persona) => scene.view().filter((figure) => figure.persona === persona);

const tileOf = (figure) => ({ col: Math.floor(figure.x / TILE), row: Math.floor((figure.y - 1) / TILE) });

test('the studio has a room for each area of the cast table and a desk, in the persona own area, for every persona of the table', () => {
  assert.deepEqual(layout.rooms.map((room) => room.area).sort(), Object.keys(cast.areas).sort());
  for (const room of layout.rooms) assert.equal(room.name, cast.areas[room.area].name);
  const desksOf = (area) => layout.stations.filter((station) => station.area === area);
  for (const [persona, entry] of Object.entries(cast.personas)) {
    const home = layout.stations.find((station) => station.home === persona);
    assert.equal(home?.area, entry.area, `${persona} has a desk in ${entry.area}`);
  }
  assert.equal(layout.stations.find((station) => station.home === 'helper').area, cast.ajudante.area);
  assert.equal(layout.stations.find((station) => station.home === 'diretor').area, cast.diretor.area);
  assert.deepEqual(layout.stations.map((station) => station.home).filter(Boolean).sort(), [...Object.keys(cast.personas), 'diretor', 'helper'].sort());
  assert.ok(desksOf('criticos').length >= 7);
  assert.equal(new Set(layout.stations.map((station) => `${station.seat.col},${station.seat.row}`)).size, layout.stations.length, 'no two desks share a seat');
});

test('everything stands inside the studio, every persona has a place of its own to rest, and every seat, visiting place and resting place can be walked to from every other', () => {
  assert.equal(layout.width, layout.columns * TILE);
  assert.equal(layout.height, layout.rows * TILE);
  const places = [
    ...layout.stations.map((station) => ({ what: `seat of ${station.home ?? station.area}`, ...station.seat })),
    ...Object.entries(layout.visits).flatMap(([area, spots]) => spots.map((spot) => ({ what: `visit to ${area}`, ...spot }))),
    ...Object.entries(layout.rests).map(([persona, spot]) => ({ what: `rest of ${persona}`, ...spot })),
  ];
  for (const place of places) assert.ok(place.col >= 0 && place.col < layout.columns && place.row >= 0 && place.row < layout.rows, `${place.what} is inside`);
  assert.deepEqual(Object.keys(layout.rests).sort(), personaIds.sort());
  assert.equal(new Set(Object.values(layout.rests).map((spot) => `${spot.col},${spot.row}`)).size, personaIds.length, 'each persona rests in a place of its own');
  for (const area of Object.keys(cast.areas)) assert.ok(layout.visits[area].length >= 1, `${area} can be visited`);
  const [first, ...others] = places;
  for (const place of others) {
    assert.ok(pathOf(layout, first, place), `${first.what} reaches ${place.what}`);
    assert.ok(pathOf(layout, place, first), `${place.what} reaches ${first.what}`);
  }
  assert.deepEqual(pathOf(layout, first, first), [{ col: first.col, row: first.row }]);
});

test('with nothing happening every persona rests in its own place, the Diretor sits at his desk, and nobody carries a balloon', () => {
  const scene = sceneWith(stateOf());
  const figures = scene.figures();
  assert.equal(figures.length, personaIds.length + 1);
  for (const persona of personaIds) {
    const figure = figureOf(scene, persona);
    assert.equal(figure.place, 'rest', persona);
    assert.equal(figure.pose, 'standing', persona);
    assert.deepEqual(tileOf(figure), layout.rests[persona], persona);
  }
  const boss = figureOf(scene, 'diretor');
  assert.deepEqual([boss.place, boss.pose, boss.area, boss.balloon], ['desk', 'seated', 'direcao', null]);
  assert.deepEqual(tileOf(boss), layout.stations.find((station) => station.home === 'diretor').seat);
  assert.ok(figures.every((figure) => figure.balloon === null));
});

test('a persona that works is at a desk of its own area, working in the way its tool says, while the others keep resting', () => {
  const scene = sceneWith(stateOf({
    personas: [working('motion-designer', { work: 'rendering' }), working('critico-de-roteiro', { work: 'reading' }), working('helper')],
  }));
  const designer = figureOf(scene, 'motion-designer');
  assert.deepEqual([designer.place, designer.area, designer.pose, designer.activity], ['desk', 'construcao', 'seated', 'typing']);
  assert.deepEqual(tileOf(designer), layout.stations.find((station) => station.home === 'motion-designer').seat);
  const critic = figureOf(scene, 'critico-de-roteiro');
  assert.deepEqual([critic.place, critic.area, critic.activity], ['desk', 'criticos', 'reading']);
  assert.deepEqual([figureOf(scene, 'helper').area, figureOf(scene, 'helper').place], ['direcao', 'desk']);
  assert.equal(figureOf(scene, 'analista-do-canal').place, 'rest');
  assert.equal(scene.figures().length, personaIds.length + 1);
});

test('the same persona working on two Vídeos is drawn twice, each at a desk of the area, and the persona has no one left resting', () => {
  const scene = sceneWith(stateOf({
    personas: [working('critico-de-roteiro', { id: 'one', video: 'video-um' }), working('critico-de-roteiro', { id: 'two', video: 'video-dois' })],
  }));
  const both = viewOf(scene, 'critico-de-roteiro');
  assert.equal(both.length, 2);
  assert.deepEqual(both.map((figure) => [figure.area, figure.place]), [['criticos', 'desk'], ['criticos', 'desk']]);
  const seats = scene.figures().filter((figure) => figure.persona === 'critico-de-roteiro').map((figure) => `${tileOf(figure).col},${tileOf(figure).row}`);
  assert.equal(new Set(seats).size, 2);
  assert.equal(scene.figures().length, personaIds.length + 1 + 1);
});

test('when every desk of an area is taken the extra persona still stands in that area, and nobody shares a place', () => {
  const crowd = Array.from({ length: 6 }, (_, index) => working('motion-designer', { id: `m${index}`, since: NOW - (10 - index) * SECOND }));
  const scene = sceneWith(stateOf({ personas: [...crowd, working('assistente-de-edicao'), working('editor-de-pre-corte'), working('montador-higgsedit')] }));
  const inBuild = scene.figures().filter((figure) => figure.area === 'construcao');
  assert.equal(inBuild.length, 9);
  assert.equal(new Set(inBuild.map((figure) => `${tileOf(figure).col},${tileOf(figure).row}`)).size, 9, 'one place each');
  assert.ok(inBuild.some((figure) => figure.place === 'visit'));
  assert.equal(inBuild.filter((figure) => figure.place === 'desk').length, layout.stations.filter((station) => station.area === 'construcao').length);
});

test('a persona that finished keeps its desk and shows its result in a balloon for a while, then walks back to rest, and the balloon follows the verdict', () => {
  const rejection = finished('critico-de-roteiro', { verdict: 'rejected', result: 'reprovou: sem gancho' });
  const approval = finished('critico-do-espectador', { verdict: 'approved', result: 'aprovado' });
  const doubt = finished('verificador-de-fatos', { verdict: 'doubt', result: 'ficou em dúvida' });
  const plain = finished('motion-designer');
  const scene = sceneWith(stateOf({ personas: [rejection, approval, doubt, plain] }));
  const balloons = Object.fromEntries(['critico-de-roteiro', 'critico-do-espectador', 'verificador-de-fatos', 'motion-designer'].map((persona) => [persona, figureOf(scene, persona).balloon]));
  assert.deepEqual(balloons, {
    'critico-de-roteiro': { text: 'reprovou: sem gancho', tone: 'rejected' },
    'critico-do-espectador': { text: 'aprovado', tone: 'approved' },
    'verificador-de-fatos': { text: 'ficou em dúvida', tone: 'doubt' },
    'motion-designer': { text: 'terminou', tone: 'finished' },
  });
  assert.equal(figureOf(scene, 'critico-de-roteiro').place, 'desk');

  scene.update(stateOf({ personas: [rejection, approval, doubt, plain] }), NOW + BALLOON_MS - 3 * SECOND, { snap: true });
  assert.equal(figureOf(scene, 'critico-de-roteiro').balloon.text, 'reprovou: sem gancho');
  scene.update(stateOf({ personas: [rejection, approval, doubt, plain] }), NOW + BALLOON_MS + 3 * SECOND, { snap: true });
  for (const persona of ['critico-de-roteiro', 'critico-do-espectador', 'verificador-de-fatos', 'motion-designer']) {
    assert.deepEqual([figureOf(scene, persona).place, figureOf(scene, persona).balloon], ['rest', null], persona);
  }
  assert.equal(scene.figures().length, personaIds.length + 1);
});

test('a persona found already finished long ago is resting with no balloon when the page opens, and one that stopped without finishing says so for a while', () => {
  const long = finished('critico-de-roteiro', { until: NOW - 10 * BALLOON_MS, result: 'aprovado', verdict: 'approved' });
  const cut = working('motion-designer', { status: 'cut-off', until: NOW - SECOND, endText: 'parou sem terminar' });
  const silent = working('social-media', { status: 'silent', lastNews: NOW - 6 * 60 * SECOND });
  const scene = sceneWith(stateOf({ personas: [long, cut, silent] }));
  assert.deepEqual([figureOf(scene, 'critico-de-roteiro').place, figureOf(scene, 'critico-de-roteiro').balloon], ['rest', null]);
  assert.deepEqual([figureOf(scene, 'motion-designer').place, figureOf(scene, 'motion-designer').balloon], ['desk', { text: 'parou sem terminar', tone: 'quiet' }]);
  assert.deepEqual([figureOf(scene, 'social-media').place, figureOf(scene, 'social-media').activity, figureOf(scene, 'social-media').balloon], ['desk', 'idle', { text: 'sem notícias', tone: 'quiet' }]);
});

test('the Diretor visits the area of the stage he works on, sits at his desk to wait for the others, and waiting for her he is at his desk with a balloon that stands out', () => {
  const visiting = sceneWith(stateOf({ directors: [director({ status: 'working', work: 'narrating', area: 'narracao', sentence: 'Conduzindo o estúdio' })] }));
  const boss = figureOf(visiting, 'diretor');
  assert.deepEqual([boss.place, boss.area, boss.pose, boss.balloon], ['visit', 'narracao', 'standing', null]);
  assert.ok(layout.visits.narracao.some((spot) => spot.col === tileOf(boss).col && spot.row === tileOf(boss).row));

  const waitingOthers = figureOf(sceneWith(stateOf({ directors: [director({ status: 'waiting-others', sentence: 'Esperando as personas terminarem' })] })), 'diretor');
  assert.deepEqual([waitingOthers.place, waitingOthers.area, waitingOthers.balloon], ['desk', 'direcao', { text: 'Esperando as personas terminarem', tone: 'quiet' }]);

  const asked = sceneWith(stateOf({
    directors: [director({ status: 'waiting-her', reason: 'question', sentence: 'Esperando a sua resposta' })], needed: true, neededReason: 'question', neededSentence: 'Esperando a sua resposta',
  }));
  const waiting = figureOf(asked, 'diretor');
  assert.deepEqual([waiting.place, waiting.area, waiting.balloon], ['desk', 'direcao', { text: 'Esperando a sua resposta', tone: 'attention' }]);
  assert.equal(asked.attention(), true);
  assert.equal(visiting.attention(), false);
});

test('when the studio waits for her with no session known, the Diretor at rest asks for her, and each open session has a Diretor of its own', () => {
  const scene = sceneWith(stateOf({ directors: [], needed: true, neededReason: 'video', neededSentence: 'Esperando a sua decisão sobre um Vídeo' }));
  const boss = figureOf(scene, 'diretor');
  assert.deepEqual([boss.place, boss.balloon], ['desk', { text: 'Esperando a sua decisão sobre um Vídeo', tone: 'attention' }]);
  assert.equal(scene.attention(), true);

  const two = sceneWith(stateOf({ directors: [director({ session: 's1' }), director({ session: 's2', sessionNumber: 2, status: 'working', work: 'imaging', area: 'arte' })] }));
  const bosses = two.figures().filter((figure) => figure.persona === 'diretor');
  assert.deepEqual(bosses.map((figure) => [figure.place, figure.area]).sort(), [['desk', 'direcao'], ['visit', 'arte']]);
});

test('a persona that starts walks from its resting place to its desk, turning on the way, and gets there; a page that opens in the middle of the work finds it already seated', () => {
  const scene = createScene(layout);
  scene.update(stateOf(), NOW, { snap: true });
  const resting = { ...figureOf(scene, 'motion-designer') };
  scene.update(stateOf({ personas: [working('motion-designer')] }), NOW, { snap: false });
  const started = figureOf(scene, 'motion-designer');
  assert.deepEqual([started.place, started.pose, started.x, started.y], ['desk', 'walking', resting.x, resting.y]);
  assert.equal(scene.moving(), true);

  const facings = new Set();
  let seconds = 0;
  while (scene.moving() && seconds < 60) {
    scene.step(100);
    facings.add(figureOf(scene, 'motion-designer').facing);
    seconds += 0.1;
  }
  const seated = figureOf(scene, 'motion-designer');
  assert.deepEqual([seated.pose, seated.activity, seated.facing], ['seated', 'typing', 'baixo']);
  assert.deepEqual(tileOf(seated), layout.stations.find((station) => station.home === 'motion-designer').seat);
  assert.ok(facings.has('cima'), 'it walked up to the construction area');
  assert.ok(seconds > 1 && seconds < 30, `it took ${seconds} s`);

  const late = createScene(layout);
  late.update(stateOf({ personas: [working('motion-designer')] }), NOW, { snap: true });
  assert.deepEqual([figureOf(late, 'motion-designer').pose, late.moving()], ['seated', false]);
});

test('a persona never walks through a desk: every step of its path is on a tile that can be walked', () => {
  const [first, ...others] = Object.values(layout.rests);
  const seat = layout.stations.find((station) => station.home === 'critico-de-roteiro').seat;
  for (const target of [seat, ...others, ...Object.values(layout.visits).flat()]) {
    for (const step of pathOf(layout, first, target).slice(1, -1)) assert.ok(!layout.blocked.has(`${step.col},${step.row}`), `(${step.col},${step.row}) is blocked`);
  }
});

test('a Diretor at rest keeps his desk when a session opens, and a persona that is told about again and again while it walks still gets to its desk', () => {
  const scene = createScene(layout);
  scene.update(stateOf({ directors: [] }), NOW, { snap: true });
  scene.update(stateOf({ directors: [director()] }), NOW, { snap: false });
  const boss = figureOf(scene, 'diretor');
  assert.deepEqual([boss.place, boss.pose], ['desk', 'seated']);

  const state = stateOf({ personas: [working('motion-designer')] });
  scene.update(state, NOW, { snap: false });
  let seconds = 0;
  while (scene.moving() && seconds < 60) {
    scene.step(100);
    seconds += 0.1;
    if (Math.round(seconds * 10) % 10 === 0) scene.update(state, NOW + seconds * SECOND, { snap: false });
  }
  assert.equal(figureOf(scene, 'motion-designer').pose, 'seated');
  assert.ok(seconds < 30, `it took ${seconds} s`);
});

test('each character says who it is when it is pointed at: its name and what it does on a Vídeo, or that it rests, and the Diretor his sentence', () => {
  const scene = sceneWith(stateOf({
    directors: [director({ status: 'working', sentence: 'Conduzindo o estúdio' })],
    personas: [working('motion-designer', { video: 'video-um', sentence: 'Renderizando a edição do Vídeo' }), working('critico-de-roteiro', { id: 'sem-video', sentence: 'Julgando o roteiro' })],
  }));
  assert.equal(figureOf(scene, 'motion-designer').label, 'Motion designer · Vídeo: video-um · Renderizando a edição do Vídeo');
  assert.equal(figureOf(scene, 'critico-de-roteiro').label, 'Crítico de roteiro · Vídeo não identificado · Julgando o roteiro');
  assert.equal(figureOf(scene, 'analista-do-canal').label, 'Analista do canal · descansando');
  assert.equal(figureOf(scene, 'helper').label, 'Ajudante · descansando');
  assert.equal(figureOf(scene, 'diretor').label, 'Diretor · Conduzindo o estúdio');
});

test('the figure under a point of the picture is the one that stands there, the one in front when two overlap, and nothing on bare floor', () => {
  const scene = sceneWith(stateOf());
  const rest = layout.rests['motion-designer'];
  const feet = { x: rest.col * TILE + TILE / 2, y: rest.row * TILE + TILE };
  assert.equal(scene.figureAt(feet.x, feet.y - 10).persona, 'motion-designer');
  assert.equal(scene.figureAt(feet.x, feet.y - 31).persona, 'motion-designer');
  assert.equal(scene.figureAt(feet.x, feet.y + 1), null);
  assert.equal(scene.figureAt(18 * TILE, 19 * TILE), null);
  assert.equal(scene.figureAt(2, 2), null);
});

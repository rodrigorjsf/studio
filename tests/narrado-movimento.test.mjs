import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup } from './support/narrado.mjs';
import { drawStill } from './support/comandos.mjs';
import { PROJETO, VIDEO, videoComRender } from './support/construcao.mjs';
import {
  ffmpeg, needsRender, pixelsNear, solidImage, tools,
} from './support/tools.mjs';

export const resourceClasses = ['render'];

after(cleanup);

const FRAME_RATE = 30;
const FUNDO = '#0B1F3A';
const DESTAQUE = '#E0522D';
const GREEN = '#20A060';
const RED = '#C02020';
const KIT = { cores: { fundo: FUNDO, primaria: '#F5E6C8', destaque: DESTAQUE } };
const BORDER = 60;
const TITLE_PIXELS_IN_THE_LEFT_BAND = 955;

// A shot's own picture: green, with a red band around it that a camera moving in crops away.
function framedImage(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  ffmpeg('-f', 'lavfi', '-i', `color=c=0x${GREEN.slice(1)}:s=1920x1080:d=1`, '-vf', `drawbox=x=0:y=0:w=iw:h=ih:t=${BORDER}:c=0x${RED.slice(1)}`, '-frames:v', '1', file);
}

let fixture;
function estudio() {
  if (!fixture) {
    const made = videoComRender({ kit: KIT, duracao: 60 });
    framedImage(path.join(made.video, 'ativos', 'moldura.png'));
    solidImage(path.join(made.video, 'ativos', 'verde.png'), GREEN);
    fs.writeFileSync(path.join(made.video, 'ativos', 'desenho.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">
  <rect x="200" y="150" width="1200" height="600" fill="${GREEN}" stroke="#FFFFFF" stroke-width="8"/></svg>`);
    fixture = made;
  }
  return fixture;
}

const photo = (inicio, fim, ativo = 'ativos/moldura.png') => ({ tipo: 'arquivo', inicio, fim, ativo });
const card = (inicio, fim, texto) => ({ tipo: 'cartao', inicio, fim, texto });

async function still(label, seconds, {
  cenas, enquadramento = {}, duracao = 60, legenda = [], composicao = 'NarradoLongo',
}) {
  const { dir } = estudio();
  const out = path.join(dir, 'saida', `${label}.png`);
  await drawStill(dir, {
    composicao,
    quadro: Math.round(seconds * FRAME_RATE),
    destino: out,
    props: {
      projeto: PROJETO, video: VIDEO, formato: null, duracao, cenas, legenda, enquadramento,
    },
  });
  return out;
}

const LEFT_EDGE = { x: 0, y: 300, width: 20, height: 400 };
const redAtEdge = (file) => pixelsNear(file, RED, { region: LEFT_EDGE, tolerance: 40 });

test('a photo\'s slow move happens over its own shot, not over the whole Vídeo: by the shot\'s end the camera has moved in', needsRender, async () => {
  const cenas = [photo(0, 3), photo(3, 60, 'ativos/verde.png')];
  assert.equal(redAtEdge(await still('deriva-inicio', 0, { cenas })), 20 * 400, 'the shot starts on the whole picture, its red band showing');
  assert.equal(redAtEdge(await still('deriva-fim', 2.95, { cenas })), 0, 'by its end the move has cropped the band away');
});

test('each camera moves its own way: a push in crops toward the centre, a pull back starts close and opens to the whole picture', needsRender, async () => {
  const tensao = { cenas: [photo(0, 3), photo(3, 60, 'ativos/verde.png')], enquadramento: { cenas: { 1: { camera: 'aproximar' } } } };
  assert.equal(redAtEdge(await still('tensao-inicio', 0, tensao)), 20 * 400);
  assert.equal(redAtEdge(await still('tensao-fim', 2.9, tensao)), 0);
  const revelacao = { cenas: [photo(0, 3), photo(3, 60, 'ativos/verde.png')], enquadramento: { cenas: { 1: { camera: 'afastar' } } } };
  assert.equal(redAtEdge(await still('afastar-inicio', 0, revelacao)), 0, 'a pull back starts close in');
  assert.equal(redAtEdge(await still('afastar-fim', 2.95, revelacao)), 20 * 400, 'and ends on the whole picture');
});

test('a shot that arrives out of black follows a shot that fades to black, and an impact lands on a white flash', needsRender, async () => {
  const cenas = [photo(0, 3, 'ativos/verde.png'), photo(3, 6, 'ativos/verde.png'), photo(6, 60, 'ativos/verde.png')];
  const enquadramento = { cenas: { 2: { clima: 'tensao' }, 3: { clima: 'impacto' } } };
  const whole = 1920 * 1080;
  assert.ok(pixelsNear(await still('antes-do-preto', 2.98, { cenas, enquadramento }), '#000000', { tolerance: 30 }) > whole * 0.9, 'the shot before does not end in black');
  assert.ok(pixelsNear(await still('chegada-do-preto', 3, { cenas, enquadramento }), '#000000', { tolerance: 30 }) > whole * 0.9, 'the shot does not rise out of black');
  assert.ok(pixelsNear(await still('flash', 6, { cenas, enquadramento }), '#FFFFFF', { tolerance: 30 }) > whole * 0.9, 'the impact has no flash');
  assert.ok(pixelsNear(await still('depois-do-flash', 6.5, { cenas, enquadramento }), GREEN, { tolerance: 40, region: { x: 760, y: 340, width: 400, height: 400 } }) > 400 * 400 * 0.9, 'the flash does not clear');
});

test('a shot that slides in stops on the frame, with no line of the background left at the side it came from', needsRender, async () => {
  const cenas = [photo(0, 3, 'ativos/verde.png'), photo(3, 6, 'ativos/verde.png'), photo(6, 60, 'ativos/verde.png')];
  const enquadramento = { cenas: { 2: { entrada: 'deslize' }, 3: { entrada: 'deslize' } } };
  const side = { y: 200, width: 2, height: 600 };
  assert.equal(pixelsNear(await still('deslize-da-esquerda', 4.5, { cenas, enquadramento }), GREEN, { region: { ...side, x: 1918 } }), 2 * 600);
  assert.equal(pixelsNear(await still('deslize-da-direita', 7.5, { cenas, enquadramento }), GREEN, { region: { ...side, x: 0 } }), 2 * 600);
});

test('a Kit transition that names a dissolve anywhere, as "corte seco e fusão lenta", dissolves the shots', needsRender, async () => {
  const { dir, video } = videoComRender({ kit: { ...KIT, movimento: { transicao: 'corte seco e fusão lenta', entradaMs: 1000 } } });
  solidImage(path.join(video, 'ativos', 'verde.png'), GREEN);
  const out = path.join(dir, 'saida', 'fusao-no-meio.png');
  await drawStill(dir, {
    composicao: 'NarradoLongo', quadro: 2.5 * FRAME_RATE, destino: out, props: { projeto: PROJETO, video: VIDEO, formato: null, legenda: [] },
  });
  const corner = { x: 0, y: 0, width: 200, height: 100 };
  assert.equal(pixelsNear(out, FUNDO, { region: corner }), 0, 'the card is not fading in over the photo');
});

test('film grain changes the picture from frame to frame, and the Vídeo without texture keeps its flat colours', needsRender, async () => {
  const cenas = [photo(0, 60, 'ativos/verde.png')];
  const centre = { x: 760, y: 340, width: 400, height: 400 };
  const flat = await still('sem-grao', 1, { cenas });
  assert.equal(pixelsNear(flat, GREEN, { region: centre, tolerance: 4 }), 400 * 400);
  const grain = { cenas, enquadramento: { textura: { grao: 1 } } };
  const first = await still('grao-1', 1, grain);
  const second = await still('grao-2', 1 + 1 / FRAME_RATE, grain);
  assert.ok(pixelsNear(first, GREEN, { region: centre, tolerance: 4 }) < 400 * 400 * 0.8, 'no grain over the picture');
  assert.notDeepEqual(fs.readFileSync(first), fs.readFileSync(second), 'the grain is frozen');
});

test('a stamped date lands in the Kit accent, and a typed line appears letter by letter', needsRender, async () => {
  const cenas = [card(0, 4, '13 de setembro de 1987'), card(4, 60, 'Ninguém sabia o que havia dentro da cápsula.')];
  const enquadramento = { cenas: { 1: { cartao: 'carimbo' }, 2: { cartao: 'dossie' } } };
  assert.ok(pixelsNear(await still('carimbo', 1, { cenas, enquadramento }), DESTAQUE, { tolerance: 40 }) > 3000, 'no stamp in the accent colour');
  const text = (file) => pixelsNear(file, '#F5E6C8', { tolerance: 60 });
  const early = text(await still('dossie-inicio', 4.15, { cenas, enquadramento }));
  const later = text(await still('dossie-depois', 6, { cenas, enquadramento }));
  assert.ok(later > early * 3 + 100, `the line is not typed out (${early} then ${later} text pixels)`);
});

test('a vector drawing is drawn line by line and only then filled', needsRender, async () => {
  const cenas = [photo(0, 4, 'ativos/desenho.svg'), photo(4, 60, 'ativos/verde.png')];
  const enquadramento = { cenas: { 1: { desenhar: true } } };
  const centre = { x: 760, y: 340, width: 400, height: 400 };
  assert.equal(pixelsNear(await still('desenho-inicio', 0.2, { cenas, enquadramento }), GREEN, { region: centre, tolerance: 30 }), 0, 'filled before it is drawn');
  assert.equal(pixelsNear(await still('desenho-fim', 3.9, { cenas, enquadramento }), GREEN, { region: centre, tolerance: 30 }), 400 * 400, 'never filled');
});

test('a place label slides in over a photo in the top left corner, clear of the captions, and is gone before the shot ends', needsRender, async () => {
  const cenas = [photo(0, 4, 'ativos/verde.png'), photo(4, 60, 'ativos/verde.png')];
  const enquadramento = { cenas: { 1: { rotulo: { titulo: 'GOIÂNIA, GO', linha: '13 de setembro de 1987' } } } };
  const corner = { x: 100, y: 70, width: 700, height: 160 };
  const white = (file) => pixelsNear(file, '#FFFFFF', { region: corner, tolerance: 30 });
  assert.equal(white(await still('rotulo-antes', 0, { cenas, enquadramento })), 0, 'the label is there before it enters');
  assert.ok(white(await still('rotulo-dentro', 1.5, { cenas, enquadramento })) > 2000, 'no label once it entered');
  assert.equal(white(await still('rotulo-saiu', 3.95, { cenas, enquadramento })), 0, 'the label is still there at the end of the shot');
});

test('in a vertical frame the place label sits under the apps\' top 13%, its line at the Kit\'s body size', needsRender, async () => {
  const cenas = [photo(0, 4, 'ativos/verde.png'), photo(4, 60, 'ativos/verde.png')];
  const enquadramento = { cenas: { 1: { rotulo: { titulo: 'GOIÂNIA, GO', linha: '13 de setembro de 1987' } } } };
  const file = await still('rotulo-vertical', 1.5, { cenas, enquadramento, composicao: 'NarradoCurto' });
  const white = (region) => pixelsNear(file, '#FFFFFF', { region, tolerance: 30 });
  assert.equal(white({ x: 0, y: 0, width: 1080, height: Math.floor(1920 * 0.13) }), 0, 'the label reaches into the top 13%');
  assert.ok(white({ x: 40, y: Math.floor(1920 * 0.15), width: 900, height: 200 }) > 2000, 'no label under the top 13%');
});

test('a title card brings its words in one after the other, and paints a key word in the accent', needsRender, async () => {
  const cenas = [card(0, 4, 'Ninguém sabia o que havia dentro da cápsula'), photo(4, 60, 'ativos/verde.png')];
  const enquadramento = { cenas: { 1: { destaque: ['cápsula'] } } };
  const text = (file) => pixelsNear(file, '#F5E6C8', { tolerance: 60 });
  assert.equal(text(await still('titulo-0', 0, { cenas, enquadramento })), 0, 'the words are there before they rise');
  const partway = text(await still('titulo-meio', 0.25, { cenas, enquadramento }));
  const done = await still('titulo-pronto', 2, { cenas, enquadramento });
  assert.ok(partway < text(done) * 0.7, `the words did not enter one by one (${partway} then ${text(done)})`);
  assert.ok(pixelsNear(done, DESTAQUE, { tolerance: 40, region: { x: 0, y: 300, width: 1920, height: 400 } }) > 2000, 'the key word is not in the accent');
});

test('a card\'s source sits in a small line at its foot, out of the title, and lands only after the title', needsRender, async () => {
  const foot = { x: 0, y: 425, width: 1920, height: 45 };
  const text = (file) => pixelsNear(file, '#F5E6C8', { region: foot, tolerance: 70 });
  const semFonte = text(await still('cartao-sem-fonte', 2, { cenas: [card(0, 60, 'Dezenove gramas')] }));
  const comFonte = await still('cartao-com-fonte', 2, { cenas: [card(0, 60, 'Dezenove gramas\nFonte: IAEA, 1988')] });
  assert.ok(text(comFonte) > semFonte + 500, `no source line at the card's foot (${semFonte} then ${text(comFonte)} text pixels)`);
  assert.ok(text(await still('cartao-fonte-cedo', 0.1, { cenas: [card(0, 60, 'Dezenove gramas\nFonte: IAEA, 1988')] })) <= semFonte + 50, 'the source line is there from the first frame');
});

test('captions over a photo carry a dark shadow that keeps them readable on a bright picture', needsRender, async () => {
  const file = await still('legenda-sombra', 1, { cenas: [photo(0, 60, 'ativos/verde.png')], legenda: [{ texto: 'Goiânia', inicio: 0 }] });
  assert.ok(pixelsNear(file, '#000000', { tolerance: 90 }) > 500, 'no shadow under the caption');
});

test('a card keeps its line breaks, and a counter\'s source sits under its bar, never across it', needsRender, async () => {
  const text = (file, region) => pixelsNear(file, '#F5E6C8', { region, tolerance: 70 });
  const upperLine = { x: 0, y: 245, width: 1920, height: 40 };
  const umaLinha = await still('cartao-uma-linha', 3.5, { cenas: [card(0, 60, 'Dezenove gramas de césio')] });
  const duasLinhas = await still('cartao-duas-linhas', 3.5, { cenas: [card(0, 60, 'Dezenove gramas\nde césio')] });
  assert.ok(text(duasLinhas, upperLine) > text(umaLinha, upperLine) + 1000, 'the line break is lost');
  const numero = await still('numero-com-fonte', 5, { cenas: [card(0, 60, 'Césio-137: 19 gramas\nFonte: IAEA, 1988')], enquadramento: { cenas: { 1: { cartao: 'numero' } } } });
  const sourceLine = { x: 0, y: 430, width: 1920, height: 45 };
  assert.ok(text(numero, sourceLine) > 500, 'no source line under the counter');
  assert.equal(pixelsNear(numero, DESTAQUE, { region: sourceLine, tolerance: 40 }), 0, 'the bar runs across the source line');
});

test('a caption group starts again after a sentence ends, never showing its end beside the next one\'s start', needsRender, async () => {
  const legenda = [['A', 0], ['casa', 0.2], ['ficou', 0.4], ['abandonada', 0.6, true], ['Esse', 0.9], ['lugar', 1.1]]
    .map(([texto, inicio, fimDeFrase]) => ({ texto, inicio, ...(fimDeFrase ? { fimDeFrase } : {}) }));
  const left = { x: 800, y: 760, width: 80, height: 100 };
  const drawn = async (label, seconds) => 80 * 100 - pixelsNear(await still(label, seconds, { cenas: [photo(0, 60, 'ativos/verde.png')], legenda }), GREEN, { region: left, tolerance: 30 });
  assert.ok(await drawn('legenda-frase', 0.7) > 200, 'the first sentence is not shown');
  assert.equal(await drawn('legenda-nova-frase', 1.0), 0, 'the next sentence starts beside the end of the last');
});

test('a long card with its source stays clear of the captions under it', needsRender, async () => {
  const legenda = [{ texto: 'Os', inicio: 0 }, { texto: 'catadores', inicio: 0.2 }];
  const file = await still('cartao-longo', 4, { cenas: [card(0, 60, 'Os catadores venderam\na peça a um\nferro-velho da cidade\nFonte: CNEN, 1988')], legenda });
  const aboveCaptions = { x: 0, y: 600, width: 1920, height: 120 };
  assert.equal(pixelsNear(file, '#F5E6C8', { region: aboveCaptions, tolerance: 70 }), 0, 'the card runs down into the captions');
});

test('a Vídeo can set plain cards with their source in the true foot, under the captions, in the Kit body size', needsRender, async () => {
  const texto = 'Os catadores venderam\na peça a um\nferro-velho da cidade\nFonte: CNEN, 1988';
  const legenda = [{ texto: 'Os', inicio: 0 }, { texto: 'catadores', inicio: 0.2 }];
  const background = { x: 0, y: 0, width: 300, height: 1080 };
  const glow = await still('cartao-brilho', 1, { cenas: [card(0, 60, texto)], legenda });
  const liso = await still('cartao-liso', 4, { cenas: [card(0, 60, texto)], legenda, enquadramento: { cartoes: { fundo: 'liso', fonte: 'rodape' } } });
  const notBackground = background.width * background.height - pixelsNear(liso, FUNDO, { region: background, tolerance: 4 });
  assert.ok(notBackground <= TITLE_PIXELS_IN_THE_LEFT_BAND, `the plain card still glows: ${notBackground} pixels of the left band are not the background`);
  assert.ok(pixelsNear(glow, FUNDO, { region: background, tolerance: 4 }) < 300 * 1080 * 0.5, 'the default card lost its glow');
  const foot = { x: 0, y: 900, width: 1920, height: 120 };
  assert.ok(pixelsNear(liso, '#F5E6C8', { region: foot, tolerance: 70 }) > 1500, 'no source line in the card\'s foot, under the captions');
  assert.equal(pixelsNear(liso, '#F5E6C8', { region: { x: 0, y: 600, width: 1920, height: 160 }, tolerance: 70 }), 0, 'the source line sits above the captions');
});

// How many lines of text a still shows: the runs of rows that hold the card's text colour.
function textLines(file) {
  const run = spawnSync(tools.ffmpeg, ['-v', 'error', '-i', file, '-vf', 'format=rgb24', '-f', 'rawvideo', '-'], { maxBuffer: 256 * 1024 * 1024 });
  const wanted = [0xF5, 0xE6, 0xC8];
  const width = 1920;
  let lines = 0;
  let inText = false;
  for (let y = 0; y < 1080; y += 1) {
    let count = 0;
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 3;
      if (wanted.every((channel, index) => Math.abs(run.stdout[offset + index] - channel) < 60)) count += 1;
    }
    if (count > 3 && !inText) lines += 1;
    inText = count > 3;
  }
  return lines;
}

test('a card title that tightens over its shot keeps the lines it was laid out on to its last frame', needsRender, async () => {
  const cenas = [card(0, 8, 'Instituto Goiano de Radioterapia'), photo(8, 60, 'ativos/verde.png')];
  const early = textLines(await still('titulo-largo', 2.5, { cenas }));
  const late = textLines(await still('titulo-apertado', 7.9, { cenas }));
  assert.equal(late, early, `the title went from ${early} to ${late} lines as it tightened`);
});

// Where each line of text sits: the left and right edges of the rows that hold the card's text colour.
function lineEdges(file) {
  const run = spawnSync(tools.ffmpeg, ['-v', 'error', '-i', file, '-vf', 'format=rgb24', '-f', 'rawvideo', '-'], { maxBuffer: 256 * 1024 * 1024 });
  const wanted = [0xF5, 0xE6, 0xC8];
  const edges = [];
  let current = null;
  for (let y = 0; y < 1080; y += 1) {
    const xs = [];
    for (let x = 0; x < 1920; x += 1) {
      const offset = (y * 1920 + x) * 3;
      if (wanted.every((channel, index) => Math.abs(run.stdout[offset + index] - channel) < 60)) xs.push(x);
    }
    if (xs.length > 3) {
      if (!current) {
        current = [Infinity, -Infinity];
        edges.push(current);
      }
      current[0] = Math.min(current[0], xs[0]);
      current[1] = Math.max(current[1], xs[xs.length - 1]);
    } else current = null;
  }
  return edges;
}

test('a counter card keeps its words where they land while its figure counts up to its final value', needsRender, async () => {
  // A long shot, so the card's slow drift moves nothing by a pixel between the two frames.
  const cenas = [card(0, 60, 'Ao todo 112.000 pessoas foram examinadas no estádio')];
  const enquadramento = { cenas: { 1: { cartao: 'numero' } } };
  const counting = lineEdges(await still('numero-contando', 0.2, { cenas, enquadramento }));
  const counted = lineEdges(await still('numero-contado', 1.6, { cenas, enquadramento }));
  assert.equal(counting.length, counted.length, `the card went from ${counting.length} to ${counted.length} lines`);
  counting.forEach((edges, line) => edges.forEach((x, side) => assert.ok(Math.abs(x - counted[line][side]) <= 2,
    `the card's lines moved while its figure counted up: ${JSON.stringify(counting)} then ${JSON.stringify(counted)}`)));
});

// How tall the card's text is: the rows that hold the card's text colour.
function textHeight(file) {
  const run = spawnSync(tools.ffmpeg, ['-v', 'error', '-i', file, '-vf', 'format=rgb24', '-f', 'rawvideo', '-'], { maxBuffer: 256 * 1024 * 1024 });
  const wanted = [0xF5, 0xE6, 0xC8];
  const rows = [];
  for (let y = 0; y < 1080; y += 1) {
    let hits = 0;
    for (let x = 0; x < 1920; x += 1) {
      const offset = (y * 1920 + x) * 3;
      if (wanted.every((channel, index) => Math.abs(run.stdout[offset + index] - channel) < 60)) hits += 1;
    }
    if (hits > 3) rows.push(y);
  }
  return rows.length === 0 ? 0 : rows.at(-1) - rows[0] + 1;
}

test('a counter card draws its figure at the Kit\'s title size, as tall as the same words on a title card', needsRender, async () => {
  const cenas = [card(0, 60, '1987')];
  const titulo = textHeight(await still('altura-titulo', 3, { cenas }));
  const numero = textHeight(await still('altura-numero', 3, { cenas, enquadramento: { cenas: { 1: { cartao: 'numero' } } } }));
  assert.ok(titulo > 40, `no title measured (${titulo} px)`);
  assert.ok(Math.abs(numero - titulo) <= 2, `the counter's figure is ${numero} px tall and the title's ${titulo} px`);
});

test('the Vídeo\'s last shot fades to black in its last second instead of stopping on a lit frame', needsRender, async () => {
  const cenas = [photo(0, 30, 'ativos/verde.png'), photo(30, 60, 'ativos/verde.png')];
  const green = (file) => pixelsNear(file, GREEN, { region: { x: 600, y: 200, width: 700, height: 300 }, tolerance: 30 });
  assert.ok(green(await still('fim-aceso', 58, { cenas })) > 700 * 300 * 0.9, 'the last shot is dark before its fade');
  assert.equal(green(await still('fim-escuro', 59.95, { cenas })), 0, 'the last frame is still lit');
});

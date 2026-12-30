import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { runBatch } from './support/comandos.mjs';
import {
  PROJETO, VIDEO, inVideo, videoComRender,
} from './support/construcao.mjs';
import { cleanup } from './support/narrado.mjs';
import { needsRender, pixelsNear, tools } from './support/tools.mjs';

export const resourceClasses = ['render'];

after(cleanup);

const FRAME_RATE = 30;
const STARTS_AT = 1;
const LASTS = 5.5;
const BLACK = '#000000';
const KIT = { cores: { fundo: '#FFFFFF', primaria: '#10202F', destaque: '#E0522D', texto: '#10202F' }, legendas: { ativas: false } };
const GATILHO = { indice: 2, palavra: 'palavra2' };
const LEFT = { x: 96, y: 740, width: 570, height: 146 };
const RIGHT = { ...LEFT, x: 1920 - LEFT.x - LEFT.width };
const LOOK = { width: 32, height: 18 };
// How far a frame may be from its own picture before the Prova says it shows another (prova-quadros.mjs).
const SHOWS_ANOTHER_BY = 0.06;

const stills = {};

before(async () => {
  if (needsRender.skip) return;
  const fixture = videoComRender({
    duracao: 8,
    cenas: [{ tipo: 'ia', inicio: 0, fim: 8, visual: 'preto', semRegistro: 'sem fotografia', ativo: 'ativos/preto.png', gatilho: { indice: 0, palavra: 'palavra0' } }],
    assets: { 'preto.png': BLACK },
    kit: KIT,
  });
  const palavras = JSON.parse(fs.readFileSync(inVideo(fixture.video, 'transcricao/palavras.json'), 'utf8'));
  const still = (label, second, convite) => {
    stills[label] = path.join(fixture.dir, 'saida', `${label}.png`);
    return {
      arquivo: `${label}.png`,
      destino: stills[label],
      composicao: 'NarradoLongo',
      quadro: Math.round(second * FRAME_RATE),
      props: { projeto: PROJETO, video: VIDEO, formato: null, legenda: [], palavras, enquadramento: { ...(convite && { convite }) } },
    };
  };
  await runBatch(fixture.dir, {
    quadros: [
      still('sem', 3, null),
      still('antes', STARTS_AT - 0.1, { gatilho: GATILHO }),
      still('pedindo', 2, { gatilho: GATILHO }),
      still('pedido', 5.5, { gatilho: GATILHO }),
      still('direita', 2, { gatilho: GATILHO, lado: 'direita' }),
      still('depois', STARTS_AT + LASTS, { gatilho: GATILHO }),
    ],
  });
});

const panelIn = (label, region) => pixelsNear(stills[label], KIT.cores.fundo, { region, tolerance: 40 });
const accentIn = (label, { x, y, width, height }) => pixelsNear(stills[label], KIT.cores.destaque, { region: { x, y, width, height } });
const lookOf = (label) => execFileSync(tools.ffmpeg, [
  '-v', 'error', '-i', stills[label], '-vf', `scale=${LOOK.width}:${LOOK.height}:flags=area,format=gray`, '-f', 'rawvideo', '-',
]);

test('the Convite is on screen only while it lasts, in the lower left corner or on the side it was asked for', needsRender, () => {
  for (const label of ['sem', 'antes', 'depois']) assert.equal(panelIn(label, { x: 0, y: 0, width: 1920, height: 1080 }), 0, label);
  assert.ok(panelIn('pedindo', LEFT) > 20000, `${panelIn('pedindo', LEFT)} px of the panel on the left`);
  assert.equal(panelIn('pedindo', RIGHT), 0);
  assert.ok(panelIn('direita', RIGHT) > 20000);
  assert.equal(panelIn('direita', LEFT), 0);
});

test('nothing of it reaches the foot of the frame, where the player draws its bar and its captions', needsRender, () => {
  const foot = { x: 0, y: 900, width: 1920, height: 180 };
  for (const label of ['pedindo', 'pedido', 'direita']) assert.equal(panelIn(label, foot), 0, label);
});

test('the button is in the accent color until it is pressed, and then the thumb and the bell are', needsRender, () => {
  const button = { x: LEFT.x + 134, y: LEFT.y + 30, width: 300, height: 84 };
  const thumb = { x: LEFT.x + 20, y: LEFT.y + 30, width: 90, height: 84 };
  const bell = { x: LEFT.x + LEFT.width - 110, y: LEFT.y + 30, width: 90, height: 84 };
  assert.ok(accentIn('pedindo', button) > 10000);
  assert.deepEqual([accentIn('pedindo', thumb), accentIn('pedindo', bell)], [0, 0]);
  assert.equal(accentIn('pedido', button), 0);
  assert.ok(accentIn('pedido', thumb) > 500 && accentIn('pedido', bell) > 500);
});

test('the Prova still knows the picture under it, even a white panel on a black picture', needsRender, () => {
  const [plain, covered] = [lookOf('sem'), lookOf('pedido')];
  const apart = plain.reduce((sum, value, index) => sum + Math.abs(value - covered[index]), 0) / plain.length / 255;
  assert.ok(apart > 0.01 && apart < SHOWS_ANOTHER_BY, `the frame is ${apart} from its picture`);
});

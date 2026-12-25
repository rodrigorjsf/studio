import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup } from './support/narrado.mjs';
import { drawStill } from './support/comandos.mjs';
import { PROJETO, VIDEO, videoComRender } from './support/construcao.mjs';
import {
  ffmpeg, needsRender, pixelsNear, pngSize, solidImage,
} from './support/tools.mjs';

export const resourceClasses = ['render'];

after(cleanup);

const KIT_LOOK = {
  cores: { fundo: '#0B1F3A', primaria: '#F5E6C8', destaque: '#E0522D' },
  legendas: { cor: '#FFFFFF' },
};
const GREEN = '#20A060';
const BLUE = '#2050A0';
const FRAME_RATE = 30;

let estudio;
const stills = {};

async function still(label, frame, props = {}) {
  const out = path.join(estudio, 'saida', `${label}.png`);
  await drawStill(estudio, {
    composicao: 'NarradoLongo', quadro: frame, destino: out, props: { projeto: PROJETO, video: VIDEO, formato: null, ...props },
  });
  stills[label] = out;
}

before(async () => {
  if (needsRender.skip) return;
  ({ dir: estudio } = videoComRender({ kit: KIT_LOOK }));
  await Promise.all([
    still('arquivo', 1 * FRAME_RATE),
    still('arquivo-sem-legenda', 1 * FRAME_RATE, { legenda: [] }),
    still('cartao', 3 * FRAME_RATE),
    still('ia', 5 * FRAME_RATE),
  ]);
});

test('the long composition is 16:9 whatever the Kit, drawn at the size YouTube takes', needsRender, () => {
  assert.deepEqual(pngSize(stills.cartao), { width: 1920, height: 1080 });
});

test('an archive shot fills the frame with its file, and an AI shot with its own', needsRender, () => {
  const fills = (file, color) => pixelsNear(file, color, { region: { x: 560, y: 200, width: 800, height: 400 } });
  assert.equal(fills(stills.arquivo, GREEN), 800 * 400);
  assert.equal(fills(stills.ia, BLUE), 800 * 400);
});

test('a card is drawn with the Kit: its background, its title color and its accent bar', needsRender, () => {
  const corner = { x: 0, y: 0, width: 200, height: 100 };
  assert.equal(pixelsNear(stills.cartao, KIT_LOOK.cores.fundo, { region: corner }), 200 * 100);
  assert.ok(pixelsNear(stills.cartao, KIT_LOOK.cores.primaria, { tolerance: 40 }) > 300, 'no title in the Kit primary color');
  assert.ok(pixelsNear(stills.cartao, KIT_LOOK.cores.destaque) > 1500, 'no accent bar in the Kit accent color');
});

async function stillIn(dir, label, frame) {
  const out = path.join(dir, 'saida', `${label}.png`);
  await drawStill(dir, {
    composicao: 'NarradoLongo', quadro: frame, destino: out, props: { projeto: PROJETO, video: VIDEO, formato: null, legenda: [] },
  });
  return out;
}

const DARK_KIT = { cores: { fundo: '#05080F', primaria: '#0B1A2E', destaque: '#E0522D', texto: '#E8EEF6' } };
let darkStills;
const darkKitStills = () => {
  darkStills ??= (async () => {
    const { dir, video } = videoComRender({ kit: DARK_KIT });
    solidImage(path.join(video, 'ativos', 'verde.png'), GREEN, '540x1080');
    fs.mkdirSync(path.join(video, 'construcao'), { recursive: true });
    fs.writeFileSync(path.join(video, 'construcao', 'enquadramento.json'), JSON.stringify({ cenas: { 1: { modo: 'inteiro', zoom: 0 } } }));
    return { inteiro: await stillIn(dir, 'inteiro', FRAME_RATE), cartao: await stillIn(dir, 'cartao-escuro', 3 * FRAME_RATE) };
  })();
  return darkStills;
};

let fusaoStills;
const fusaoKitStills = () => {
  fusaoStills ??= (async () => {
    const { dir } = videoComRender({ kit: { ...KIT_LOOK, movimento: { transicao: 'fusão', entradaMs: 1000 } } });
    return { primeiro: await stillIn(dir, 'primeiro-quadro', 0), fusao: await stillIn(dir, 'fusao', 2.5 * FRAME_RATE) };
  })();
  return fusaoStills;
};

test('a card title is drawn in the Kit text color when the primary color would vanish on the background', needsRender, async () => {
  const { cartao } = await darkKitStills();
  assert.ok(pixelsNear(cartao, DARK_KIT.cores.texto, { tolerance: 40 }) > 300, 'no title in the Kit text color');
});

test('a shot the framing file shows whole keeps all of its picture, centred on the Kit background', needsRender, async () => {
  const { inteiro } = await darkKitStills();
  assert.equal(pixelsNear(inteiro, GREEN, { region: { x: 760, y: 100, width: 400, height: 880 } }), 400 * 880, 'the picture is not in the middle');
  assert.equal(pixelsNear(inteiro, DARK_KIT.cores.fundo, { region: { x: 0, y: 0, width: 400, height: 1080 } }), 400 * 1080, 'the sides are not the Kit background');
});

test('the first frame of a photo shot covers the whole frame, with no strip of background at an edge', needsRender, async () => {
  const { primeiro } = await fusaoKitStills();
  for (const x of [0, 1890]) {
    assert.equal(pixelsNear(primeiro, GREEN, { region: { x, y: 0, width: 30, height: 1080 } }), 30 * 1080, `background shows at x=${x}`);
  }
});

test('a named look is drawn as it says: the bright one keeps the light and colour of the picture, the dark one of a single shot does not', needsRender, async () => {
  const { dir, video } = videoComRender({ kit: KIT_LOOK });
  fs.mkdirSync(path.join(video, 'construcao'), { recursive: true });
  fs.writeFileSync(path.join(video, 'construcao', 'enquadramento.json'), JSON.stringify({ tom: 'claro', cenas: { 3: { tom: 'sombrio' } } }));
  const [claro, sombrio] = await Promise.all([stillIn(dir, 'tom-claro', FRAME_RATE), stillIn(dir, 'tom-sombrio', 5 * FRAME_RATE)]);
  const centre = { x: 860, y: 380, width: 200, height: 100 };
  assert.equal(pixelsNear(claro, GREEN, { region: centre }), 200 * 100, 'the bright look changed the middle of the picture');
  assert.equal(pixelsNear(claro, GREEN, { region: { x: 0, y: 1040, width: 40, height: 40 } }), 0, 'the bright look has no soft dark edge');
  assert.equal(pixelsNear(sombrio, BLUE, { region: centre }), 0, 'the shot that asked for the dark look kept its colour');
});

test('a Kit whose transition is a fusão dissolves each shot into the next, and a cut does not', needsRender, async () => {
  const { fusao } = await fusaoKitStills();
  const corner = { x: 0, y: 0, width: 200, height: 100 };
  assert.equal(pixelsNear(fusao, GREEN, { region: corner }), 0, 'the next shot is not fading in');
  assert.equal(pixelsNear(fusao, KIT_LOOK.cores.fundo, { region: corner }), 0, 'the shot before is gone');
  assert.equal(pixelsNear(stills.cartao, KIT_LOOK.cores.fundo, { region: corner }), 200 * 100);
});

test('the captions of the Kit are burned over the shot, in its caption color, and only when there are words', needsRender, () => {
  const bottom = { x: 0, y: 648, width: 1920, height: 432 };
  assert.ok(pixelsNear(stills.arquivo, KIT_LOOK.legendas.cor, { region: bottom }) > 200, 'no caption drawn');
  assert.equal(pixelsNear(stills['arquivo-sem-legenda'], KIT_LOOK.legendas.cor, { region: bottom }), 0);
});

test('a shot whose file is not there yet stops the render and says which shot', needsRender, async () => {
  const { dir } = videoComRender({ cenas: [{ tipo: 'arquivo', inicio: 0, fim: 6, visual: 'foto sem arquivo', fonte: 'wikimedia-commons', busca: 'x', gatilho: { indice: 0, palavra: 'palavra0' } }] });
  const rendering = drawStill(dir, {
    composicao: 'NarradoLongo', quadro: 10, destino: path.join(dir, 'saida', 'falha.png'), props: { projeto: PROJETO, video: VIDEO, formato: null },
  });
  await assert.rejects(rendering, (error) => /A cena 1 \(arquivo, 0 s\) ainda não tem o ativo/.test(`${error.stdout}${error.stderr}`));
});

test('footage shown whole keeps its size through the shot, small on the Kit background, under its note', needsRender, async () => {
  const shot = {
    tipo: 'arquivo', midia: 'video', registro: 'acontecimento', gravadoEm: '2015', inicio: 0, fim: 6, visual: 'registro pequeno', fonte: 'wikimedia-commons', busca: 'x', ativo: 'ativos/registro.mp4', gatilho: { indice: 0, palavra: 'palavra0' },
  };
  const { dir, video } = videoComRender({ cenas: [shot], assets: {}, recorded: false, kit: DARK_KIT });
  fs.mkdirSync(path.join(video, 'ativos'), { recursive: true });
  fs.mkdirSync(path.join(video, 'construcao'), { recursive: true });
  ffmpeg('-f', 'lavfi', '-i', `color=c=0x${GREEN.slice(1)}:s=640x360:r=30:d=6`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(video, 'ativos', 'registro.mp4'));
  fs.writeFileSync(path.join(video, 'construcao', 'enquadramento.json'), JSON.stringify({
    cenas: { 1: { modo: 'inteiro', escala: 0.5, zoom: 0.4, clima: 'tensao', aviso: 'Imagem ilustrativa' } },
  }));

  const late = await stillIn(dir, 'registro-no-fim', 5 * FRAME_RATE);

  const inside = { x: 490, y: 280, width: 940, height: 520 };
  assert.ok(pixelsNear(late, GREEN, { region: inside, tolerance: 60 }) > 940 * 520 * 0.6, 'the footage is not in the middle at half the frame');
  for (const region of [{ x: 0, y: 200, width: 470, height: 680 }, { x: 1450, y: 200, width: 470, height: 680 }]) {
    assert.equal(pixelsNear(late, GREEN, { region }), 0, 'the footage grew past half the frame');
  }
  const note = { x: 1300, y: 80, width: 520, height: 70 };
  assert.ok(pixelsNear(late, '#FFFFFF', { region: note, tolerance: 40 }) > 200, 'no note in the top right corner');
});

test('a clip shorter than its shot holds its last frame until the shot ends', needsRender, async () => {
  const shot = {
    tipo: 'ia', inicio: 0, fim: 6, visual: 'clipe curto', semRegistro: 'nenhum registro', ativo: 'gerados/clipe.mp4', gatilho: { indice: 0, palavra: 'palavra0' },
  };
  const { dir, video } = videoComRender({ cenas: [shot], assets: {}, recorded: false });
  fs.mkdirSync(path.join(video, 'gerados'), { recursive: true });
  ffmpeg('-f', 'lavfi', '-i', `color=c=0x${GREEN.slice(1)}:s=1920x1080:r=30:d=1`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(video, 'gerados', 'clipe.mp4'));
  const out = path.join(dir, 'saida', 'depois-do-clipe.png');
  await drawStill(dir, {
    composicao: 'NarradoLongo', quadro: 4 * FRAME_RATE, destino: out, props: { projeto: PROJETO, video: VIDEO, formato: null },
  });
  assert.equal(pixelsNear(out, GREEN, { region: { x: 560, y: 200, width: 800, height: 400 } }), 800 * 400);
});

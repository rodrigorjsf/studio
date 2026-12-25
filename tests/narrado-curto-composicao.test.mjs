import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { cleanup } from './support/narrado.mjs';
import { drawStill } from './support/comandos.mjs';
import { PROJETO, VIDEO, videoComRender } from './support/construcao.mjs';
import { needsRender, pixelsNear, pngSize } from './support/tools.mjs';

export const resourceClasses = ['render'];

after(cleanup);

const KIT_LOOK = {
  cores: { fundo: '#0B1F3A', primaria: '#F5E6C8', destaque: '#E0522D' },
  legendas: { cor: '#FFFFFF' },
};
const GREEN = '#20A060';
const FRAME_RATE = 30;
const FRAME = { width: 1080, height: 1920 };
const TOP_BAND = { x: 0, y: 0, width: FRAME.width, height: 250 };
const BOTTOM_BAND = { x: 0, y: 1500, width: FRAME.width, height: 420 };
const FREE_AREA = { x: 0, y: 250, width: FRAME.width, height: 1250 };
const LONG_TITLE = 'Em vinte e quatro de outubro do ano setenta e nove a manhã começou como qualquer outra na baía de Nápoles, e ninguém ainda sabia que a montanha acordaria antes do meio-dia, cobrindo de cinza as ruas, os mercados e as casas de uma cidade inteira.';
const SHOTS = [
  { tipo: 'cartao', inicio: 0, fim: 3, visual: 'cartão curto', texto: 'Dia 1', gatilho: { indice: 0, palavra: 'palavra0' } },
  { tipo: 'cartao', inicio: 3, fim: 6, visual: 'cartão longo', texto: LONG_TITLE, gatilho: { indice: 6, palavra: 'palavra6' } },
  { tipo: 'arquivo', inicio: 6, fim: 9, visual: 'foto verde', fonte: 'wikimedia-commons', busca: 'verde', ativo: 'ativos/verde.png', gatilho: { indice: 12, palavra: 'palavra12' } },
];
const INSIDE = { tolerance: 40 };
const UNDER_THE_AREA = { x: 0, y: 1500, width: FRAME.width, height: 60 };
const CAPTION_SHADOW_PIXELS_ON_THE_AREA_EDGE = 9;

const SHORT_LEGENDAS = {
  cor: '#FFFFFF', destaque: '#FFD700', contorno: '#000000', tamanho: 104, fonte: 'titulo', caixaAlta: true,
};
const CAPTION_AREA = { x: 0, y: 1200, width: FRAME.width, height: 340 };

const stills = {};

async function still(estudio, label, frame, props = {}) {
  const out = path.join(estudio, 'saida', `${label}.png`);
  await drawStill(estudio, {
    composicao: 'NarradoCurto', quadro: frame, destino: out, props: { projeto: PROJETO, video: VIDEO, formato: null, ...props },
  });
  stills[label] = out;
}

before(async () => {
  if (needsRender.skip) return;
  const base = { duracao: 9, cenas: SHOTS, assets: { 'verde.png': GREEN } };
  const { dir: estudio } = videoComRender({ ...base, kit: KIT_LOOK });
  const { dir: outlined } = videoComRender({ ...base, kit: { ...KIT_LOOK, legendas: SHORT_LEGENDAS } });
  const said = (...words) => ({ legenda: words.map((texto, index) => ({ texto, inicio: index * 0.2 })) });
  const { dir: top } = videoComRender({ ...base, kit: { ...KIT_LOOK, legendas: { cor: '#FFFFFF', posicao: 'superior' } } });
  await Promise.all([
    still(estudio, 'cartao-curto', 1.5 * FRAME_RATE),
    still(estudio, 'cartao-longo', 4 * FRAME_RATE),
    still(estudio, 'cartao-longo-no-fim', 6 * FRAME_RATE - 1),
    still(estudio, 'cartao-longo-sem-legenda', 4 * FRAME_RATE, { legenda: [] }),
    still(estudio, 'arquivo', 7 * FRAME_RATE),
    still(top, 'legenda-no-topo', 7 * FRAME_RATE),
    still(outlined, 'legenda-com-contorno', 7 * FRAME_RATE, said('o', 'fogo', 'subiu')),
    still(outlined, 'legenda-de-palavra-longa', 7 * FRAME_RATE, said('inconstitucionalissimamente')),
    still(outlined, 'legenda-de-tres-palavras', 7 * FRAME_RATE, said('hospital', 'atendeu', 'pessoas')),
    still(outlined, 'legenda-na-primeira-palavra', 7 * FRAME_RATE, { legenda: [{ texto: 'hospital', inicio: 0 }, { texto: 'atendeu', inicio: 8 }, { texto: 'pessoas', inicio: 8.5 }] }),
    still(outlined, 'legenda-de-uma-palavra', 7 * FRAME_RATE, said('hospital')),
  ]);
});

const inBand = (label, band, color) => pixelsNear(stills[label], color, { region: band, ...INSIDE });

test('the Short composition is 9:16 whatever the Kit, drawn at the size the apps take', needsRender, () => {
  assert.deepEqual(pngSize(stills['cartao-curto']), FRAME);
});

test('a card of a Short puts its title inside the Área livre, clear of the 250 px the app covers on top and the 420 px at the bottom', needsRender, () => {
  assert.ok(inBand('cartao-curto', FREE_AREA, KIT_LOOK.cores.primaria) > 300, 'no title in the Área livre');
  assert.equal(inBand('cartao-curto', TOP_BAND, KIT_LOOK.cores.primaria), 0);
  assert.equal(inBand('cartao-curto', BOTTOM_BAND, KIT_LOOK.cores.primaria), 0);
});

test('a long title shrinks to fit the Área livre instead of running under the app, at the first and the last frame of its card', needsRender, () => {
  for (const label of ['cartao-longo', 'cartao-longo-no-fim']) {
    assert.ok(inBand(label, FREE_AREA, KIT_LOOK.cores.primaria) > 3000, `${label}: no title in the Área livre`);
    assert.equal(inBand(label, TOP_BAND, KIT_LOOK.cores.primaria), 0, `${label}: title over the top of the app`);
    assert.equal(inBand(label, BOTTOM_BAND, KIT_LOOK.cores.primaria), 0, `${label}: title over the bottom of the app`);
  }
});

test('a card of a Short ends above the caption the Kit draws over it, whose place stays reserved when no word is spoken yet', needsRender, () => {
  const captionBand = { x: 0, y: 1360, width: FRAME.width, height: 140 };
  assert.ok(inBand('cartao-longo', { x: 0, y: 1380, width: FRAME.width, height: 100 }, '#FFFFFF') > 200, 'no caption over the card');
  assert.equal(inBand('cartao-longo-sem-legenda', captionBand, KIT_LOOK.cores.primaria), 0);
  assert.equal(inBand('cartao-longo-sem-legenda', captionBand, KIT_LOOK.cores.destaque), 0);
});

test('a card of a Short is still drawn with the Kit: its background and its accent bar', needsRender, () => {
  assert.equal(pixelsNear(stills['cartao-curto'], KIT_LOOK.cores.fundo, { region: { x: 0, y: 0, width: 100, height: 100 } }), 100 * 100);
  assert.ok(pixelsNear(stills['cartao-curto'], KIT_LOOK.cores.destaque) > 1500, 'no accent bar in the Kit accent color');
});

test('a shot of a Short fills the whole vertical frame with its file, text or not', needsRender, () => {
  assert.equal(pixelsNear(stills.arquivo, GREEN, { region: TOP_BAND }), TOP_BAND.width * TOP_BAND.height);
  const notGreen = UNDER_THE_AREA.width * UNDER_THE_AREA.height - pixelsNear(stills.arquivo, GREEN, { region: UNDER_THE_AREA });
  assert.ok(notGreen <= CAPTION_SHADOW_PIXELS_ON_THE_AREA_EDGE, `${notGreen} pixels under the Área livre are not the file's green`);
});

test('the Kit captions of a Short stay inside the Área livre, whether the Kit puts them at the bottom or at the top', needsRender, () => {
  const white = KIT_LOOK.legendas.cor;
  assert.ok(inBand('arquivo', FREE_AREA, white) > 200, 'no caption in the Área livre');
  assert.equal(inBand('arquivo', TOP_BAND, white), 0);
  assert.equal(inBand('arquivo', BOTTOM_BAND, white), 0);
  assert.ok(inBand('legenda-no-topo', FREE_AREA, white) > 200, 'no caption in the Área livre');
  assert.equal(inBand('legenda-no-topo', TOP_BAND, white), 0);
  assert.equal(inBand('legenda-no-topo', BOTTOM_BAND, white), 0);
});

test('the captions of a Short are drawn with a black line around each letter and the spoken word in yellow', needsRender, () => {
  assert.ok(inBand('legenda-com-contorno', CAPTION_AREA, '#FFFFFF') > 3000, 'no white words');
  assert.ok(inBand('legenda-com-contorno', CAPTION_AREA, SHORT_LEGENDAS.destaque) > 3000, 'the spoken word is not in the highlight colour');
  assert.ok(pixelsNear(stills['legenda-com-contorno'], '#000000', { region: CAPTION_AREA, tolerance: 6 }) > 6000, 'no black line around the letters');
  assert.equal(pixelsNear(stills.arquivo, '#000000', { region: { x: 0, y: 250, width: FRAME.width, height: 900 }, tolerance: 6 }), 0);
});

test('a word too long for the frame is drawn smaller, whole and inside the side margins', needsRender, () => {
  const margins = [{ x: 0, y: 1200, width: 80, height: 300 }, { x: 1000, y: 1200, width: 80, height: 300 }];
  for (const region of margins) assert.equal(inBand('legenda-de-palavra-longa', region, SHORT_LEGENDAS.destaque), 0, `the word reaches x=${region.x}`);
  const edges = [{ x: 86, y: 1200, width: 80, height: 300 }, { x: 914, y: 1200, width: 80, height: 300 }];
  for (const region of edges) assert.ok(inBand('legenda-de-palavra-longa', region, SHORT_LEGENDAS.destaque) > 200, `the word does not fill the room up to x=${region.x}`);
});

test('three ordinary words of an outlined caption take two lines, inside the band a card keeps free for them, at one size from the first word on', needsRender, () => {
  const aboveTheBand = { x: 0, y: 1100, width: FRAME.width, height: 140 };
  for (const color of [SHORT_LEGENDAS.cor, SHORT_LEGENDAS.destaque, SHORT_LEGENDAS.contorno]) {
    assert.equal(inBand('legenda-de-tres-palavras', aboveTheBand, color), 0, `${color} is drawn above the two lines`);
  }
  assert.ok(inBand('legenda-de-tres-palavras', CAPTION_AREA, SHORT_LEGENDAS.destaque) > 3000, 'the third word is not drawn');
  const alone = inBand('legenda-de-uma-palavra', CAPTION_AREA, SHORT_LEGENDAS.destaque);
  const first = inBand('legenda-na-primeira-palavra', CAPTION_AREA, SHORT_LEGENDAS.destaque);
  assert.ok(first < alone, `the first word is drawn at full size (${first} of ${alone} pixels) and shrinks when the others are said`);
});

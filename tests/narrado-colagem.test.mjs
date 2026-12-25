import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup } from './support/narrado.mjs';
import { runBatch } from './support/comandos.mjs';
import { PROJETO, VIDEO, changePlano, videoComRender } from './support/construcao.mjs';
import { ffmpeg, needsRender } from './support/tools.mjs';
import { boundsOf, pixelsMatching, pixelsOf } from './support/pixels.mjs';

export const resourceClasses = ['render'];

after(cleanup);

const FRAME = { width: 1920, height: 1080 };
const SHOT = 4;
const RED = '#D02828';
const PAGE = '#F4F4F0';
const HIGHLIGHTED = '#F4D94A';
const cue = (indice) => ({ indice, palavra: `palavra${indice}` });
const HALF_THE_PICTURE = [[0, 0], [100, 0], [100, 50], [0, 50]];

function videoWithCollage(first) {
  const fixture = videoComRender({ duracao: SHOT * 2, recorded: false, kit: { cores: { destaque: '#20A040' }, movimento: { transicao: 'fusão lenta', entradaMs: 600 } } });
  [['foto', RED], ['pagina', PAGE]].forEach(([name, color]) => ffmpeg('-f', 'lavfi', '-i', `color=c=0x${color.slice(1)}:s=1600x900`, '-frames:v', '1', path.join(fixture.video, 'ativos', `${name}.png`)));
  changePlano(fixture, (plano) => {
    plano.cenas = ['foto', 'pagina'].map((name, index) => ({
      tipo: 'arquivo', inicio: index * SHOT, fim: (index + 1) * SHOT, visual: name, funcao: 'provar', tratamento: 'colagem', fonte: 'wikimedia-commons', busca: name, ativo: `ativos/${name}.png`, gatilho: cue(index * SHOT * 2),
    }));
  });
  const cenas = { 1: first, 2: { marcas: [{ tipo: 'grifo', de: [20, 50], ate: [80, 50], grossura: 10, gatilho: cue(12) }], foco: [50, 50], zoom: 1.5 } };
  fs.mkdirSync(path.join(fixture.video, 'construcao'), { recursive: true });
  fs.writeFileSync(path.join(fixture.video, 'construcao', 'enquadramento.json'), JSON.stringify({ cenas }));
  return fixture;
}

async function stillsOf({ dir }, frames) {
  const props = { projeto: PROJETO, video: VIDEO, formato: null, legenda: [] };
  const quadros = frames.map((quadro) => ({ arquivo: `${quadro}.png`, destino: path.join(dir, 'saida', `${quadro}.png`), composicao: 'NarradoLongo', quadro, props }));
  await runBatch(dir, { quadros });
  return Object.fromEntries(quadros.map(({ quadro, destino }) => [quadro, pixelsOf(destino, FRAME)]));
}
const differenceOf = (one, other) => one.data.reduce((sum, value, at) => sum + Math.abs(value - other.data[at]), 0) / one.data.length;
const middle = ({ x0, x1 }) => (x0 + x1) / 2;

const [LAID, LAST, NEXT, ARRIVED, BEFORE_WORD, AFTER_WORD] = [45, 119, 120, 165, 178, 215];
let whole;
let cutOut;
before(async () => {
  if (needsRender.skip) return;
  whole = await stillsOf(videoWithCollage({ nome: 'a foto' }), [LAID, LAST, NEXT, ARRIVED, BEFORE_WORD, AFTER_WORD]);
  cutOut = await stillsOf(videoWithCollage({ recorte: HALF_THE_PICTURE }), [LAID]);
});

test('a picture is laid whole on the table, in the middle of the frame and with paper around it', needsRender, () => {
  const photo = boundsOf(pixelsMatching(whole[LAID], RED));
  assert.ok(Math.abs(middle(photo) - FRAME.width / 2) < 60, JSON.stringify(photo));
  assert.ok(photo.x0 > 250 && photo.x1 < 1670 && photo.y0 > 60 && photo.y1 < 1000, JSON.stringify(photo));
});

test('the next picture of the collage comes with no cut, and the one before it stays on the table at the side', needsRender, () => {
  assert.ok(differenceOf(whole[LAST], whole[NEXT]) < 2.5, `the table jumped by ${differenceOf(whole[LAST], whole[NEXT])}`);
  const before = boundsOf(pixelsMatching(whole[ARRIVED], RED));
  assert.ok(before.x1 > 0 && before.x1 < 420, JSON.stringify(before));
  assert.ok(pixelsMatching(whole[ARRIVED], PAGE, { tolerance: 14, inside: { x0: 700, y0: 300, x1: 1200, y1: 700 } }).length > 190_000, 'the second picture is not in the middle');
});

test('the highlighter waits for its word, and the camera closes in on the point it was given', needsRender, () => {
  assert.ok(pixelsMatching(whole[BEFORE_WORD], HIGHLIGHTED).length < 500);
  const line = boundsOf(pixelsMatching(whole[AFTER_WORD], HIGHLIGHTED));
  assert.ok(line.x1 - line.x0 > 1000, JSON.stringify(line));
  assert.ok(Math.abs((line.y0 + line.y1) / 2 - FRAME.height / 2) < 90, JSON.stringify(line));
});

test('a cut-out shows only what is inside its outline', needsRender, () => {
  const area = (image) => pixelsMatching(image, RED).length;
  const [cut, uncut] = [boundsOf(pixelsMatching(cutOut[LAID], RED)), boundsOf(pixelsMatching(whole[LAID], RED))];
  const shape = ({ x0, x1, y0, y1 }) => (x1 - x0) / (y1 - y0);
  assert.ok(shape(cut) > shape(uncut) * 1.6, `${JSON.stringify(cut)} ${JSON.stringify(uncut)}`);
  assert.ok(area(cutOut[LAID]) > 100_000);
});

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup } from './support/narrado.mjs';
import { PROJETO, VIDEO, videoComRender } from './support/construcao.mjs';
import {
  ffmpeg, needsRender, pixelsNear, pngSize, remotionCli,
} from './support/tools.mjs';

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
  await promisify(execFile)(process.execPath, [
    remotionCli, 'still', 'src/index.ts', 'NarradoLongo', out, '--log=error', `--frame=${frame}`,
    `--props=${JSON.stringify({ projeto: PROJETO, video: VIDEO, formato: null, ...props })}`,
  ], { cwd: estudio, maxBuffer: 64 * 1024 * 1024 });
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

test('a card title is drawn in the Kit text color when the primary color would vanish on the background', needsRender, async () => {
  const darkPrimary = { cores: { fundo: '#05080F', primaria: '#0B1A2E', destaque: '#E0522D', texto: '#E8EEF6' } };
  const { dir } = videoComRender({ kit: darkPrimary });
  const out = path.join(dir, 'saida', 'cartao-escuro.png');
  await promisify(execFile)(process.execPath, [
    remotionCli, 'still', 'src/index.ts', 'NarradoLongo', out, '--log=error', `--frame=${3 * FRAME_RATE}`,
    `--props=${JSON.stringify({ projeto: PROJETO, video: VIDEO, formato: null })}`,
  ], { cwd: dir, maxBuffer: 64 * 1024 * 1024 });
  assert.ok(pixelsNear(out, darkPrimary.cores.texto, { tolerance: 40 }) > 300, 'no title in the Kit text color');
});

test('the captions of the Kit are burned over the shot, in its caption color, and only when there are words', needsRender, () => {
  const bottom = { x: 0, y: 648, width: 1920, height: 432 };
  assert.ok(pixelsNear(stills.arquivo, KIT_LOOK.legendas.cor, { region: bottom }) > 200, 'no caption drawn');
  assert.equal(pixelsNear(stills['arquivo-sem-legenda'], KIT_LOOK.legendas.cor, { region: bottom }), 0);
});

test('a shot whose file is not there yet stops the render and says which shot', needsRender, async () => {
  const { dir } = videoComRender({ cenas: [{ tipo: 'arquivo', inicio: 0, fim: 6, visual: 'foto sem arquivo', fonte: 'wikimedia-commons', busca: 'x', gatilho: { indice: 0, palavra: 'palavra0' } }] });
  const rendering = promisify(execFile)(process.execPath, [
    remotionCli, 'still', 'src/index.ts', 'NarradoLongo', path.join(dir, 'saida', 'falha.png'), '--log=error', '--frame=10',
    `--props=${JSON.stringify({ projeto: PROJETO, video: VIDEO, formato: null })}`,
  ], { cwd: dir, maxBuffer: 64 * 1024 * 1024 });
  await assert.rejects(rendering, (error) => /A cena 1 \(arquivo, 0 s\) ainda não tem o ativo/.test(`${error.stdout}${error.stderr}`));
});

test('a clip shorter than its shot holds its last frame until the shot ends', needsRender, async () => {
  const shot = {
    tipo: 'ia', inicio: 0, fim: 6, visual: 'clipe curto', semRegistro: 'nenhum registro', ativo: 'gerados/clipe.mp4', gatilho: { indice: 0, palavra: 'palavra0' },
  };
  const { dir, video } = videoComRender({ cenas: [shot], assets: {}, recorded: false });
  fs.mkdirSync(path.join(video, 'gerados'), { recursive: true });
  ffmpeg('-f', 'lavfi', '-i', `color=c=0x${GREEN.slice(1)}:s=1920x1080:r=30:d=1`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(video, 'gerados', 'clipe.mp4'));
  const out = path.join(dir, 'saida', 'depois-do-clipe.png');
  await promisify(execFile)(process.execPath, [
    remotionCli, 'still', 'src/index.ts', 'NarradoLongo', out, '--log=error', `--frame=${4 * FRAME_RATE}`,
    `--props=${JSON.stringify({ projeto: PROJETO, video: VIDEO, formato: null })}`,
  ], { cwd: dir, maxBuffer: 64 * 1024 * 1024 });
  assert.equal(pixelsNear(out, GREEN, { region: { x: 560, y: 200, width: 800, height: 400 } }), 800 * 400);
});

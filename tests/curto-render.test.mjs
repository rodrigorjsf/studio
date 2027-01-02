import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import { askRenderCommands, runBatch } from './support/comandos.mjs';
import { batchOf } from './support/render-batch.mjs';
import { PROJETO } from './support/construcao.mjs';
import { SHORT, curtoEmConstrucao } from './support/curto.mjs';
import {
  needsFfmpeg, needsRender, pictureColors, streamsOf, tools,
} from './support/tools.mjs';

export const resourceClasses = ['render'];

after(cleanup);

const mix = (dir) => run('mixar-audio', dir, PROJETO, SHORT, tools.ffmpeg, tools.ffprobe).out;
const plan = (dir, request) => run('partes-do-render', dir, PROJETO, SHORT, tools.ffmpeg, tools.ffprobe, ...(request ? [JSON.stringify(request)] : [])).out;

test('a Short is planned for the vertical composition over its own Narração, its reused assets already recorded for it', needsFfmpeg, () => {
  const { dir, duracao } = curtoEmConstrucao();
  assert.equal(duracao, 55.5);
  assert.equal(mix(dir).mixed, true);
  const planned = plan(dir);
  assert.equal(planned.planned, true, JSON.stringify(planned));
  assert.deepEqual([planned.composicao, planned.fps, planned.quadros, planned.partes.length], ['NarradoCurto', 30, 1665, 1]);
});

test('a reused asset changed after the Short was created is no longer recorded for it', needsFfmpeg, () => {
  const { dir, video } = curtoEmConstrucao();
  assert.equal(mix(dir).mixed, true);
  fs.appendFileSync(path.join(video, 'ativos', 'verde.png'), 'alterado');
  const refused = plan(dir);
  assert.deepEqual([refused.planned, refused.reason], [false, 'unrecorded-assets']);
  assert.ok(refused.cenas.length > 0);
  assert.ok(refused.cenas.every(({ ativo }) => ativo === 'ativos/verde.png'));
});

test('a Short is not planned before its Plano is approved', needsFfmpeg, () => {
  const { dir, video } = curtoEmConstrucao();
  assert.equal(mix(dir).mixed, true);
  const planFile = path.join(video, 'plano.json');
  const unstamped = { ...JSON.parse(fs.readFileSync(planFile, 'utf8')), aprovadoEm: null };
  fs.writeFileSync(planFile, JSON.stringify(unstamped));
  assert.equal(plan(dir).reason, 'plano-not-approved');
});

test('a chunk of a Short renders from its own folder in 9:16, muted, as many frames as planned', needsRender, async () => {
  const { dir, video } = curtoEmConstrucao();
  assert.equal(mix(dir).mixed, true);
  const planned = plan(dir, { quadrosPorParte: 30 });
  assert.equal(planned.planned, true, JSON.stringify(planned));
  const [first] = planned.partes;
  const out = path.join(video, ...first.arquivo.split('/'));
  const answer = askRenderCommands(dir, PROJETO, SHORT, { partes: true });
  const { videos, codificacao } = batchOf(answer.comando);
  assert.deepEqual(answer.partes.map(({ arquivo }) => arquivo), planned.partes.map(({ arquivo }) => arquivo));
  assert.equal(videos[0].arquivo, first.arquivo);
  await runBatch(dir, { videos: [videos[0]], codificacao });
  const [picture, ...others] = streamsOf(out);
  assert.deepEqual([picture.codec_type, picture.width, picture.height, Number(picture.nb_frames), others.length], ['video', 1080, 1920, 30, 0]);
});

test('a Short ends on its last shot, as bright as it was: nothing closes to black before the loop starts again', needsRender, async () => {
  const { dir, video } = curtoEmConstrucao();
  assert.equal(mix(dir).mixed, true);
  const planned = plan(dir, { quadrosPorParte: 30 });
  const last = planned.partes.at(-1);
  const { videos, codificacao } = batchOf(askRenderCommands(dir, PROJETO, SHORT, { partes: true }).comando);

  await runBatch(dir, { videos: [videos.at(-1)], codificacao });

  const levels = pictureColors(path.join(video, ...last.arquivo.split('/'))).map(([red, green, blue]) => red + green + blue);
  assert.ok(levels[0] > 60, `the last shot is at ${levels[0]}`);
  assert.ok(Math.abs(levels.at(-1) - levels[0]) <= 12, `it goes from ${levels[0]} to ${levels.at(-1)}`);
});

test('a Short\'s render is refused while the long Vídeo renders, draws nothing, and goes on once that render has ended', needsRender, async () => {
  const { dir, video } = curtoEmConstrucao();
  assert.equal(mix(dir).mixed, true);
  assert.equal(plan(dir, { quadrosPorParte: 30 }).planned, true);
  const answer = askRenderCommands(dir, PROJETO, SHORT, { partes: true });
  const { videos, codificacao } = batchOf(answer.comando);
  const [first] = videos;
  const lock = path.join(dir, '.bundles', 'render.lock');
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  fs.writeFileSync(lock, `${process.pid}\n`);

  const refused = await runBatch(dir, { videos: [first], codificacao }).catch((error) => error);

  const events = refused.stdout.split('\n').filter(Boolean).map((line) => JSON.parse(line));
  assert.deepEqual([refused.code, events.map(({ evento, etapa }) => [evento, etapa])], [1, [['falha', 'lote']]]);
  assert.match(events[0].erro, /two renders never run at once/);
  assert.equal(fs.existsSync(path.join(video, ...first.arquivo.split('/'))), false);

  fs.rmSync(lock);
  await runBatch(dir, { videos: [first], codificacao });
  assert.equal(fs.existsSync(path.join(video, ...first.arquivo.split('/'))), true);
});

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import { PROJETO } from './support/construcao.mjs';
import { SHORT, curtoEmConstrucao } from './support/curto.mjs';
import {
  needsFfmpeg, needsRender, remotionCli, streamsOf, tools,
} from './support/tools.mjs';

after(cleanup);

const mix = (dir) => run('mixar-audio', dir, PROJETO, SHORT, tools.ffmpeg, tools.ffprobe).out;
const plan = (dir, request) => run('partes-do-render', dir, PROJETO, SHORT, ...(request ? [JSON.stringify(request)] : [])).out;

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
  await promisify(execFile)(process.execPath, [
    remotionCli, 'render', 'src/index.ts', planned.composicao, out, '--log=error',
    `--props=${JSON.stringify({ projeto: PROJETO, video: SHORT, formato: null })}`,
    '--muted', '--codec=h264', '--video-bitrate=8M', '--frames=0-29',
  ], { cwd: dir, maxBuffer: 64 * 1024 * 1024 });
  const [picture, ...others] = streamsOf(out);
  assert.deepEqual([picture.codec_type, picture.width, picture.height, Number(picture.nb_frames), others.length], ['video', 1080, 1920, 30, 0]);
});

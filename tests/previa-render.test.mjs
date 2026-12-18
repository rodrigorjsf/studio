import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { askRenderCommands, runAnswered } from './support/comandos.mjs';
import { PROJETO, VIDEO, videoComRender } from './support/construcao.mjs';
import { cleanup } from './support/narrado.mjs';
import {
  PREVIA_FILE, inVideo, joinPreview, mix, planPreview,
} from './support/previa.mjs';
import { needsRender, streamsOf, tools } from './support/tools.mjs';

export const resourceClasses = ['render'];

after(cleanup);

const SECONDS = 4;
const FRAME_RATE = 30;
const SHOTS = [
  {
    tipo: 'arquivo', inicio: 0, fim: 2, visual: 'foto verde', fonte: 'wikimedia-commons', busca: 'verde', ativo: 'ativos/verde.png', gatilho: { indice: 0, palavra: 'palavra0' },
  },
  {
    tipo: 'arquivo', inicio: 2, fim: 4, visual: 'foto azul', fonte: 'wikimedia-commons', busca: 'azul', ativo: 'ativos/azul.png', gatilho: { indice: 4, palavra: 'palavra4' },
  },
];

function pictureColors(file) {
  const r = spawnSync(tools.ffmpeg, ['-v', 'error', '-i', file, '-an', '-vf', 'scale=1:1,format=rgb24', '-f', 'rawvideo', '-'], { encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 });
  assert.equal(r.status, 0, String(r.stderr));
  return Array.from({ length: r.stdout.length / 3 }, (_, frame) => [...r.stdout.subarray(frame * 3, frame * 3 + 3)]);
}

test('the preview of a Vídeo shorter than a minute is drawn by Remotion, joined with its sound, and holds every frame of the Vídeo', needsRender, async () => {
  const prepared = videoComRender({ duracao: SECONDS, cenas: SHOTS, kit: { legendas: { ativas: false } } });
  assert.equal(mix(prepared.dir).mixed, true);
  const planned = planPreview(prepared.dir);
  assert.equal(planned.planned, true, JSON.stringify(planned));

  await runAnswered(askRenderCommands(prepared.dir, PROJETO, VIDEO, { previa: true }));
  const joined = joinPreview(prepared.dir);

  assert.equal(joined.joined, true, JSON.stringify(joined));
  const file = inVideo(prepared.video, PREVIA_FILE);
  const streams = streamsOf(file);
  const picture = streams.find(({ codec_type: type }) => type === 'video');
  const sound = streams.find(({ codec_type: type }) => type === 'audio');
  assert.deepEqual([Number(picture.nb_frames), picture.width, picture.height], [SECONDS * FRAME_RATE, 1920, 1080]);
  assert.ok(Math.abs(Number(sound.duration) - SECONDS) <= 1 / FRAME_RATE, `the sound lasts ${sound.duration} s`);
  const colors = pictureColors(file);
  const firstBlue = colors.findIndex(([, green, blue]) => blue > green);
  assert.equal(firstBlue, 2 * FRAME_RATE, `the picture changes at frame ${firstBlue}`);
});

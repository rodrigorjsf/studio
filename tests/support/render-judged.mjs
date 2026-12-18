import fs from 'node:fs';
import path from 'node:path';
import { PROJETO, VIDEO } from './construcao.mjs';
import { run } from './narrado.mjs';
import {
  LENGTH_SECONDS, RENDER_NAME, SHOTS, cardsOf, renderOf, videoBeingBuilt,
} from './opiniao.mjs';
import { newTemporaryFolder } from './temporary-folder.mjs';
import { ffmpeg } from './tools.mjs';

export function videoWithRender({ duracao = LENGTH_SECONDS, bytes = 'render of v01' } = {}) {
  const cenas = duracao === LENGTH_SECONDS ? SHOTS : cardsOf(duracao);
  const prepared = videoBeingBuilt({ duracao, cenas });
  const made = run('nova-versao', prepared.dir, PROJETO, VIDEO).out;
  fs.writeFileSync(path.join(made.pasta, RENDER_NAME), bytes);
  return { ...prepared, versao: made.versao, render: renderOf(made.versao) };
}

const realRenders = new Map();

export function realRender(seconds, { size = '320x180', rate = 5, noise = 0 } = {}) {
  const key = `${seconds}/${size}/${rate}/${noise}`;
  if (!realRenders.has(key)) {
    const file = path.join(newTemporaryFolder('estudio-real-render-'), RENDER_NAME);
    const picture = `testsrc2=s=${size}:r=${rate}:d=${seconds}${noise ? `,noise=alls=${noise}:allf=t` : ''}`;
    ffmpeg('-f', 'lavfi', '-i', picture, '-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file);
    realRenders.set(key, fs.readFileSync(file));
  }
  return realRenders.get(key);
}

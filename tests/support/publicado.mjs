import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { estudio, gravadoAprovado, projetoDir, run } from './narrado.mjs';

export const json = (value) => JSON.stringify(value);
export const URL_DO_VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

export const videoDoc = (dir, video, projeto = 'Minutos Finais') => path.join(projetoDir(dir, projeto), 'videos', video, 'video.md');

export const historyOf = (dir, projeto = 'Minutos Finais') => run('historico', dir, projeto).out;

export function gravadoComVideo(video, status, projeto = 'Minha Empresa') {
  const dir = estudio();
  gravadoAprovado(dir, projeto);
  const recording = path.join(path.dirname(dir), 'gravação.mp4');
  fs.writeFileSync(recording, 'vídeo gravado pela Criadora');
  assert.equal(run('novo-video', dir, projeto, video, recording).out.created, true);
  assert.equal(run('registrar-video', dir, projeto, video, json({ status })).out.recorded, true);
  return dir;
}

export function publishedVideo(dir, video, numbers = {}, projeto = 'Minutos Finais') {
  assert.equal(run('novo-video', dir, projeto, video).out.created, true);
  assert.equal(run('registrar-video', dir, projeto, video, json({ status: 'Entregue' })).out.recorded, true);
  assert.equal(run('publicar', dir, projeto, video, json({ url: URL_DO_VIDEO, publicadoEm: '2026-12-01' })).out.published, true);
  if (Object.keys(numbers).length > 0) assert.equal(run('registrar-desempenho', dir, projeto, video, json(numbers)).out.recorded, true);
}

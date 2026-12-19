import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROJETO, VIDEO, planoNarrado, videoPlanejando, writePlano,
} from './construcao.mjs';
import { run } from './narrado.mjs';
import { URL_DO_VIDEO, json } from './publicado.mjs';

export { PROJETO, VIDEO };

export const READ_AT = '2026-12-29T12:00:00.000Z';
export const PARTS = 100;
export const START_AUDIENCE = 0.95;
export const SLOPE = 0.002;

const roundTo = (value, places = 6) => Math.round(value * 10 ** places) / 10 ** places;

export const curveWith = (cliffs = {}, { start = START_AUDIENCE, slope = SLOPE } = {}) => Array.from({ length: PARTS }, (_, index) => {
  const part = index + 1;
  const lost = Object.entries(cliffs).filter(([at]) => Number(at) <= part).reduce((sum, [, size]) => sum + size, 0);
  return roundTo(start - slope * index - lost);
});

export const flatCurve = (level = 0.5) => Array.from({ length: PARTS }, () => level);

export const relativeCurve = (level = 0.6) => Array.from({ length: PARTS }, () => level);

export const without = (list, parts) => list.map((value, index) => (parts.includes(index + 1) ? null : value));

export const scenesEvery = (seconds, total) => Array.from({ length: Math.ceil(total / seconds) }, (_, index) => ({
  tipo: 'arquivo',
  inicio: index * seconds,
  fim: Math.min(total, (index + 1) * seconds),
  visual: `fotografia ${index + 1}`,
  fonte: 'wikimedia-commons',
  busca: 'vesuvio 1944',
}));

const asShort = (video) => {
  const file = path.join(video, 'video.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^status: /m, 'videoLongo: Outro Vídeo\nstatus: '));
};

export function publishedNarrado({ duracao = 600, seconds = 30, short = false } = {}) {
  const fixture = videoPlanejando({ duracao, status: 'Entregue' });
  writePlano(fixture.video, planoNarrado({ cenas: scenesEvery(seconds, duracao) }));
  if (short) asShort(fixture.video);
  assert.equal(run('publicar', fixture.dir, PROJETO, VIDEO, json({ url: URL_DO_VIDEO, publicadoEm: '2026-12-01' })).out.published, true);
  return fixture;
}

export const curveInput = (audiencia, extra = {}) => ({
  audiencia, relativa: relativeCurve(), duracaoPublicadaSeg: 600, em: READ_AT, ...extra,
});

export const registrarRetencao = (dir, input, video = VIDEO) => run('registrar-retencao', dir, PROJETO, video, json(input)).out;

export const historyEntry = (dir, video = VIDEO) => run('historico', dir, PROJETO).out.videos.find((entry) => entry.video === video);

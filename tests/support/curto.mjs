import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROJETO, VIDEO, planoNarrado, shotList, videoComRender, videoPlanejando, writePlano,
} from './construcao.mjs';
import { run } from './narrado.mjs';

export const LONG_SECONDS = 120;
export const SAMPLE_RATE = 8000;
export const SHORT = 'Pompeia Curto 1';

export const wordRef = (palavras, indice) => ({ indice, palavra: palavras[indice].w });

export const stretchOf = (palavras, from, to, extra = {}) => ({ inicio: wordRef(palavras, from), fim: wordRef(palavras, to), ...extra });

export const novoCurto = (dir, name, request) => run('novo-curto', dir, PROJETO, VIDEO, name, JSON.stringify(request)).out;

export const longVideo = (options = {}) => videoPlanejando({ duracao: LONG_SECONDS, ...options });

export const folderOf = (dir, name) => path.join(dir, 'projetos', PROJETO, 'videos', name);

export const readJsonFile = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

export const wavSamples = (file) => (fs.statSync(file).size - 44) / 2;

export const LONG_SHOTS = [
  { tipo: 'arquivo', inicio: 0, fim: 60, visual: 'foto verde', fonte: 'wikimedia-commons', busca: 'verde', ativo: 'ativos/verde.png', gatilho: { indice: 0, palavra: 'palavra0' } },
  { tipo: 'ia', inicio: 60, fim: 120, visual: 'cena azul', semRegistro: 'sem fotografia', ativo: 'ativos/azul.png', gatilho: { indice: 120, palavra: 'palavra120' } },
];
export const LONG_ASSETS = { 'verde.png': '#20A060', 'azul.png': '#2050A0' };

export const SHOTS_PER_SHORT = 14;

export const shortShots = (words, duracao) => shotList({ duracao, palavras: words, shots: SHOTS_PER_SHORT }).map((shot) => {
  if (shot.tipo === 'arquivo') return { ...shot, ativo: 'ativos/verde.png' };
  if (shot.tipo === 'ia') return { ...shot, ativo: 'ativos/azul.png' };
  return shot;
});

export function curtoEmConstrucao({ from = 20, to = 130, kit = { legendas: { ativas: false } } } = {}) {
  const long = videoComRender({
    duracao: LONG_SECONDS, cenas: LONG_SHOTS, assets: LONG_ASSETS, kit,
  });
  const created = novoCurto(long.dir, SHORT, stretchOf(long.palavras, from, to));
  const video = folderOf(long.dir, SHORT);
  const words = readJsonFile(path.join(video, 'transcricao', 'palavras.json'));
  const duracao = created.duracaoSeg;
  writePlano(video, {
    ...planoNarrado({ duracao, palavras: words, cenas: shortShots(words, duracao) }),
    aprovadoEm: '2026-11-30T12:00:00.000Z',
    quadrosAprovadosEm: '2026-11-30T12:00:00.000Z',
  });
  assert.equal(run('registrar-video', long.dir, PROJETO, SHORT, JSON.stringify({ status: 'Construção' })).out.recorded, true);
  return {
    dir: long.dir, video, words, duracao, created,
  };
}

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROJETO, VIDEO, planoNarrado, prepararVideo, writePlano,
} from './construcao.mjs';
import { CUSTO_DO_ESPECTADOR, ESPECTADOR } from './espectador.mjs';
import { canalAprovado, run } from './narrado.mjs';

export const LENGTH_SECONDS = 75;
export const RENDER_NAME = 'render.mp4';
export const OPINION_FILE = 'opiniao-do-espectador.json';
export const STILLS = ['01-abertura.png', '02-numero.png'];

const wordAt = (second) => ({ indice: second * 2, palavra: `palavra${second * 2}` });

const card = (inicio, fim) => ({
  tipo: 'cartao', inicio, fim, visual: `cartão do segundo ${inicio}`, texto: `Segundo ${inicio}`, gatilho: wordAt(inicio),
});

export const SHOTS = [card(0, 20), card(20, 40), card(40, 61), card(61, LENGTH_SECONDS)];

export const cardsOf = (seconds, count = 4) => Array.from({ length: count }, (_, index) => card(
  Math.round((index * seconds) / count),
  index === count - 1 ? seconds : Math.round(((index + 1) * seconds) / count),
));

export const inVideo = (video, relative) => path.join(video, ...relative.split('/'));

export const point = (codigo = 'trecho-parado', segundo = 23, texto = 'a imagem fica parada sem nada de novo por onze segundos') => ({ codigo, segundo, motivo: texto });

export const renderOf = (versao, name = RENDER_NAME) => `revisao/${versao}/${name}`;

export function videoBeingBuilt({ duracao = LENGTH_SECONDS, cenas = SHOTS } = {}) {
  const prepared = prepararVideo(canalAprovado(PROJETO), { duracao, status: 'Construção' });
  writePlano(prepared.video, planoNarrado({ duracao, palavras: prepared.palavras, cenas }));
  return prepared;
}

export function buildVersion(prepared, { bytes = null, name = RENDER_NAME } = {}) {
  const { dir, video } = prepared;
  const made = run('nova-versao', dir, PROJETO, VIDEO).out;
  assert.equal(made.ready, true, JSON.stringify(made));
  for (const still of STILLS) fs.writeFileSync(path.join(made.pasta, still), 'still');
  fs.writeFileSync(path.join(made.pasta, name), bytes ?? `render of ${made.versao}`);
  const render = renderOf(made.versao, name);
  assert.equal(run('prova', dir, PROJETO, VIDEO, render, '', '', '', '').out.veredito, 'inconclusivo');
  const approved = { veredito: 'aprovado', motivos: [] };
  const vereditos = { 'qc-tecnico': approved, 'guardiao-da-marca': approved, 'revisor-de-plataforma': approved };
  const turn = run('qc-interno', dir, PROJETO, VIDEO, JSON.stringify({ vereditos, custo: { tokens: 0, segundos: 0 } })).out;
  assert.equal(turn.recorded, true, JSON.stringify(turn));
  return {
    ...prepared, video, versao: made.versao, pasta: made.pasta, render,
  };
}

export const opinionTurn = (render, pontos = [], extra = {}) => JSON.stringify({
  critico: ESPECTADOR, etapa: 'render', render, pontos, custo: CUSTO_DO_ESPECTADOR, ...extra,
});

export const recordOpinion = (dir, render, pontos = [], extra = {}) => run('registrar-veredito', dir, PROJETO, VIDEO, opinionTurn(render, pontos, extra)).out;

export const openReview = (dir) => run('abrir-revisao', dir, PROJETO, VIDEO).out;

export const decide = (dir, decisao) => run('decidir-revisao', dir, PROJETO, VIDEO, JSON.stringify(decisao)).out;

export const opinionFileOf = (prepared, versao) => inVideo(prepared.video, `revisao/${versao}/${OPINION_FILE}`);

export const opinionOnDisk = (prepared, versao) => JSON.parse(fs.readFileSync(opinionFileOf(prepared, versao), 'utf8'));

export const stateOf = (dir) => run('estado', dir).out.projetos.find((projeto) => projeto.id === PROJETO).videos.find((video) => video.id === VIDEO);

export const documentOf = (prepared) => fs.readFileSync(inVideo(prepared.video, 'video.md'), 'utf8');

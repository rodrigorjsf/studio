import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROJETO, VIDEO, inVideo, planoNarrado, prepararVideo, writePlano,
} from './construcao.mjs';
import { CUSTO_DO_ESPECTADOR, ESPECTADOR } from './espectador.mjs';
import { canalAprovado, run } from './narrado.mjs';

export const LENGTH_SECONDS = 75;
// The Narração and the second the picture takes to close after it.
export const RENDER_SECONDS = LENGTH_SECONDS + 1;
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

export { inVideo } from './construcao.mjs';

export const point = (codigo = 'trecho-parado', segundo = 23, texto = 'a imagem fica parada sem nada de novo por onze segundos') => ({ codigo, segundo, motivo: texto });

export const renderOf = (versao, name = RENDER_NAME) => `revisao/${versao}/${name}`;

export function videoBeingBuilt({
  duracao = LENGTH_SECONDS, cenas = SHOTS, dir = canalAprovado(PROJETO), nome,
} = {}) {
  const prepared = prepararVideo(dir, { duracao, status: 'Construção', nome });
  writePlano(prepared.video, planoNarrado({ duracao, palavras: prepared.palavras, cenas }));
  return prepared;
}

export function buildVersion(prepared, { bytes = null, name = RENDER_NAME } = {}) {
  const { dir, video, nome = VIDEO } = prepared;
  const made = run('nova-versao', dir, PROJETO, nome).out;
  assert.equal(made.ready, true, JSON.stringify(made));
  for (const still of STILLS) fs.writeFileSync(path.join(made.pasta, still), 'still');
  fs.writeFileSync(path.join(made.pasta, name), bytes ?? `render of ${made.versao}`);
  const render = renderOf(made.versao, name);
  assert.equal(run('prova', dir, PROJETO, nome, render, '', '', '', '').out.veredito, 'inconclusivo');
  const approved = { veredito: 'aprovado', motivos: [] };
  const vereditos = { 'qc-tecnico': approved, 'guardiao-da-marca': approved, 'revisor-de-plataforma': approved };
  const turn = run('qc-interno', dir, PROJETO, nome, JSON.stringify({ vereditos, custo: { tokens: 0, segundos: 0 } })).out;
  assert.equal(turn.recorded, true, JSON.stringify(turn));
  return {
    ...prepared, video, versao: made.versao, pasta: made.pasta, render,
  };
}

export const opinionTurn = (render, pontos = [], extra = {}) => JSON.stringify({
  critico: ESPECTADOR, etapa: 'render', render, pontos, custo: CUSTO_DO_ESPECTADOR, ...extra,
});

export const recordOpinion = (dir, render, pontos = [], extra = {}, nome = VIDEO) => run('registrar-veredito', dir, PROJETO, nome, opinionTurn(render, pontos, extra)).out;

export const openReview = (dir, nome = VIDEO) => run('abrir-revisao', dir, PROJETO, nome).out;

export const decide = (dir, decisao, nome = VIDEO) => run('decidir-revisao', dir, PROJETO, nome, JSON.stringify(decisao)).out;

export const opinionFileOf = (prepared, versao) => inVideo(prepared.video, `revisao/${versao}/${OPINION_FILE}`);

export const opinionOnDisk = (prepared, versao) => JSON.parse(fs.readFileSync(opinionFileOf(prepared, versao), 'utf8'));

export const stateOf = (dir) => run('estado', dir).out.projetos.find((projeto) => projeto.id === PROJETO).videos.find((video) => video.id === VIDEO);

export const documentOf = (prepared) => fs.readFileSync(inVideo(prepared.video, 'video.md'), 'utf8');

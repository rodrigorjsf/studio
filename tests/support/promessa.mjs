import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PROMESSAS_ANTERIORES } from '../../plugin/estudio/scripts/lib/layout.mjs';
import { run } from './narrado.mjs';
import {
  folderOf, PROJETO, VIDEO, videoComDossie,
} from './roteiro.mjs';
import { ESCOLHA, json } from './tema.mjs';

export const NOVA_APOSTA = {
  promessa: 'Você vai ver por que a carta de Plínio muda o que se sabe sobre os últimos moradores de Pompeia.',
  titulos: ['A carta de Plínio, o Jovem', 'Pompeia: o que a única testemunha escreveu'],
  frase: 'A carta que sobreviveu',
  cena: 'Uma carta de pergaminho aberta sobre uma mesa de pedra, com a baía de Nápoles ao fundo.',
};

export const MOTIVO = 'As fontes não mostram moradores que podiam fugir: só o relato de Plínio chegou até nós.';

export function videoComAposta({ status = 'Roteiro', dir } = {}) {
  const prepared = videoComDossie({ status: 'Ideia', ...(dir && { dir }) });
  const chosen = run('escolher-tema', prepared, PROJETO, VIDEO, json(ESCOLHA)).out;
  assert.equal(chosen.chosen, true, json(chosen));
  if (status !== 'Pesquisa') assert.equal(run('registrar-video', prepared, PROJETO, VIDEO, json({ status })).out.recorded, true);
  return prepared;
}

export const trocar = (dir, entrada, video = VIDEO) => run('trocar-promessa', dir, PROJETO, video, json(entrada)).out;

export const trocarPor = (dir, aposta = NOVA_APOSTA, motivo = MOTIVO) => trocar(dir, { aposta, motivo });

export const promessasAnterioresFile = (dir) => path.join(folderOf(dir), PROMESSAS_ANTERIORES);

export const lerPromessasAnteriores = (dir) => JSON.parse(fs.readFileSync(promessasAnterioresFile(dir), 'utf8'));

export const entradaDoHistorico = (dir) => run('historico', dir, PROJETO).out.videos.find((entry) => entry.video === VIDEO);

import assert from 'node:assert/strict';
import path from 'node:path';
import { writeFile } from './folha.mjs';
import { canalAprovado, projetoDir, run } from './narrado.mjs';

export const PROJETO = 'Minutos Finais';

export const json = (value) => JSON.stringify(value);

export const videoFolder = (dir, video) => path.join(projetoDir(dir, PROJETO), 'videos', video);

export const KIT_LISTS = {
  aberturas: ['pergunta', 'cena no meio da ação', 'dado chocante'],
  arcos: [
    { nome: 'cinco atos', beats: ['abertura', 'o lugar antes', 'o desastre', 'as consequências', 'hoje'] },
    { nome: 'linha do tempo', beats: ['o primeiro sinal', 'hora a hora', 'o desfecho'] },
    { nome: 'investigação', beats: ['o mistério', 'as pistas', 'a revelação'] },
  ],
  formulasDeTitulo: ['A TRAGÉDIA DE <LUGAR>: <consequência>', 'O DIA EM QUE <LUGAR> <verbo>', '<NÚMERO> HORAS em <LUGAR>'],
};

export const TRAITS_A = { abertura: 'pergunta', arco: 'cinco atos', formulaDoTitulo: 'A TRAGÉDIA DE <LUGAR>: <consequência>' };
export const TRAITS_B = { abertura: 'cena no meio da ação', arco: 'linha do tempo', formulaDoTitulo: 'O DIA EM QUE <LUGAR> <verbo>' };
export const TRAITS_C = { abertura: 'dado chocante', arco: 'investigação', formulaDoTitulo: '<NÚMERO> HORAS em <LUGAR>' };

export function channelWithLists(lists = KIT_LISTS) {
  const dir = canalAprovado(PROJETO);
  assert.equal(run('editar-kit', dir, PROJETO, json({ canal: { template: lists } })).out.edited, true);
  return dir;
}

export const shotsOf = (counts) => Object.entries(counts).flatMap(([tipo, count]) => Array.from({ length: count }, () => ({ tipo })));

export const withMix = (dir, video, counts) => writeFile(videoFolder(dir, video), 'plano.json', `${json({ cenas: shotsOf(counts) })}\n`);

export const withLayouts = (dir, video, layouts) => writeFile(
  videoFolder(dir, video),
  'embalagem.json',
  `${json({ titulos: [], miniaturas: layouts.map((layout, index) => ({ numero: index + 1, layout })) })}\n`,
);

export function addLongVideo(dir, video, { traits = null, layouts = null, mix = null } = {}) {
  assert.equal(run('novo-video', dir, PROJETO, video).out.created, true);
  assert.equal(run('registrar-video', dir, PROJETO, video, json({ tema: `Tema de ${video}` })).out.recorded, true);
  if (traits) assert.equal(run('registrar-variedade', dir, PROJETO, video, json({ etapa: 'tema', tracos: traits })).out.recorded, true);
  if (layouts) withLayouts(dir, video, layouts);
  if (mix) withMix(dir, video, mix);
}

export const check = (dir, video, input) => run('conferir-variedade', dir, PROJETO, video, json(input)).out;

export const register = (dir, video, input) => run('registrar-variedade', dir, PROJETO, video, json(input)).out;

export const historyEntry = (dir, video) => run('historico', dir, PROJETO).out.videos.find((entry) => entry.video === video);

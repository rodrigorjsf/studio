import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { planoOf, writePlano } from './construcao.mjs';
import {
  PROJETO, REQUEST, VIDEO, videoParaEmbalar, writeFile,
} from './folha.mjs';
import { run } from './narrado.mjs';
import { giveKitStyle } from './miniatura.mjs';
import { APOSTA } from './tema.mjs';
import { updateVideoRecord } from '../../plugin/estudio/scripts/lib/video.mjs';

export { PROJETO, REQUEST, VIDEO };

export const COLLAGE_AND_TWO = ['colagem', 'objeto-gigante', 'mapa'];

export const THUMBNAILS_OF_THE_KIT_STYLE = [
  { numero: 1, layout: 'colagem', frase: 'O aviso ignorado', cena: 'Moradores de costas, o Vesúvio fumegando e um relógio de sol quebrado em primeiro plano.' },
  { numero: 2, layout: 'objeto-gigante', frase: 'A carta de Plínio', cena: 'Uma carta de pergaminho enorme, aberta, ocupando todo o quadro.' },
  { numero: 3, layout: 'mapa', frase: 'Onde ninguém fugiu', cena: 'A baía de Nápoles, com a rota de fuga cortada por cinzas.' },
];

export const PLAIN_THUMBNAILS = THUMBNAILS_OF_THE_KIT_STYLE.map(({ numero, cena }) => ({ numero, cena }));

export const packagingRequest = (miniaturas, text = REQUEST) => ({ ...text, miniaturas });

export const STYLED_PACKAGING = packagingRequest(THUMBNAILS_OF_THE_KIT_STYLE);
export const PLAIN_PACKAGING = packagingRequest(PLAIN_THUMBNAILS);

export function approveCost({ dir, video }) {
  assert.equal(run('registrar-video', dir, PROJETO, VIDEO, JSON.stringify({ nivel: 2 })).out.recorded, true);
  writePlano(video, {
    ...planoOf({ video }), aprovadoEm: '2026-12-18T09:00:00.000Z', custoEstimado: { voz: 0, imagens: 0.3, clipes: 0, revisao: 0 },
  });
  const approved = run('aprovar-custo', dir, PROJETO, VIDEO).out;
  assert.equal(approved.approved, true, JSON.stringify(approved));
}

export function videoToPackage({
  layouts = null, status = 'Construção', nivel = 2, costApproved = nivel === 2, thumbnails = [],
} = {}) {
  const prepared = videoParaEmbalar({ status: 'Construção', thumbnails });
  if (layouts) giveKitStyle(prepared.dir, layouts);
  if (costApproved) approveCost(prepared);
  else assert.equal(run('registrar-video', prepared.dir, PROJETO, VIDEO, JSON.stringify({ nivel })).out.recorded, true);
  if (status !== 'Construção') assert.equal(run('registrar-video', prepared.dir, PROJETO, VIDEO, JSON.stringify({ status })).out.recorded, true);
  return prepared;
}

export function giveAposta({ video }, aposta = APOSTA) {
  const { data } = updateVideoRecord(video, (current) => Object.assign(current, aposta));
  assert.ok(data);
}

export const register = (dir, packaging, video = VIDEO) => run('registrar-embalagem', dir, PROJETO, video, JSON.stringify(packaging)).out;

export const readPackaging = (dir) => run('embalagem', dir, PROJETO, VIDEO).out;

export const recordFile = (video) => path.join(video, 'embalagem.json');

export const recordOf = (video) => JSON.parse(fs.readFileSync(recordFile(video), 'utf8'));

export const situations = (out) => out.miniaturas.map(({ numero, situacao }) => [numero, situacao]);

export const thumbnailFile = (numero) => `entrega/miniatura-${numero}.jpg`;

export const makeThumbnail = (video, numero, content = `miniatura ${numero}`) => writeFile(video, thumbnailFile(numero), content);

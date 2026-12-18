import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PROJETO, VIDEO, writePlano } from './construcao.mjs';
import {
  FROM, SHORT, TO, folderOf, longVideo, longWithDossie, novoCurto, ownScript, stretchOf,
} from './curto.mjs';
import { ESPECTADOR, registrarDoEspectador, turnoDoEspectador } from './espectador.mjs';
import { run } from './narrado.mjs';

export { ESPECTADOR };

export const CURTO_VEREDITOS = 'curto-vereditos.json';

const PLANO_APROVADO = {
  schemaVersion: 1,
  cenas: [],
  aprovadoEm: '2026-11-30T12:00:00.000Z',
  quadrosAprovadosEm: '2026-11-30T12:00:00.000Z',
};

export const IMAGENS = { custoEstimado: { voz: 0, imagens: 1, clipes: 0, revisao: 0 } };
export const SO_A_VOZ = { custoEstimado: { voz: 0.5, imagens: 0, clipes: 0, revisao: 0 } };

export const motivoDoCurto = (codigo = 'sem-valor', segundo = 12, texto = 'o Short só manda ver o vídeo longo') => ({ codigo, segundo, motivo: texto });

export const turnoDoCurto = (veredito, motivos = [], extra = {}) => turnoDoEspectador(veredito, motivos, { etapa: 'curto', ...extra });

export const registrarDoCurto = (dir, text, short = SHORT) => registrarDoEspectador(dir, text, short);

export const curtoAprovado = (dir, extra = {}, short = SHORT) => registrarDoCurto(dir, turnoDoCurto('aprovado', [], extra), short);

export const curtoReprovado = (dir, motivos = [motivoDoCurto()], extra = {}, short = SHORT) => registrarDoCurto(dir, turnoDoCurto('reprovado', motivos, extra), short);

export const turnosDoCurto = (dir, short = SHORT) => JSON.parse(fs.readFileSync(path.join(folderOf(dir, short), CURTO_VEREDITOS), 'utf8')).turnos;

function withApprovedPlano(dir) {
  writePlano(folderOf(dir, SHORT), PLANO_APROVADO);
  assert.equal(run('registrar-video', dir, PROJETO, SHORT, JSON.stringify({ nivel: 2 })).out.recorded, true);
  return dir;
}

export function curtoDeRoteiro() {
  const { dir } = longWithDossie();
  assert.equal(novoCurto(dir, SHORT, ownScript()).created, true);
  return withApprovedPlano(dir);
}

export function curtoDeTrecho() {
  const { dir, palavras } = longVideo();
  assert.equal(novoCurto(dir, SHORT, stretchOf(palavras, FROM, TO)).created, true);
  return withApprovedPlano(dir);
}

export const custoDasImagens = (dir, input = IMAGENS, short = SHORT) => run('aprovar-custo', dir, PROJETO, short, JSON.stringify(input)).out;

export const gastarImagem = (dir, arquivo = 'gerados/03_porto.png') => run('gastar-custo', dir, PROJETO, SHORT, JSON.stringify({
  categoria: 'imagem', servico: 'gemini-nano-banana-2.1', arquivo, usd: 0.04,
})).out;

export const gastarVoz = (dir) => run('gastar-custo', dir, PROJETO, SHORT, JSON.stringify({ categoria: 'voz', servico: 'kokoro', usd: 0 })).out;

export const changeScript = (dir) => fs.appendFileSync(path.join(folderOf(dir, SHORT), 'roteiro.md'), 'Ninguém voltou.\n');

export function changeStretch(dir) {
  const file = path.join(folderOf(dir, SHORT), 'narracao', 'curto.json');
  const reference = JSON.parse(fs.readFileSync(file, 'utf8'));
  reference.fim = { indice: reference.fim.indice - 1, palavra: `palavra${reference.fim.indice - 1}` };
  fs.writeFileSync(file, `${JSON.stringify(reference, null, 2)}\n`);
}

export function changeImage(dir) {
  const short = folderOf(dir, SHORT);
  for (const [folder, name] of [['ativos', 'a.png'], ['gerados', 'novo.png']]) {
    fs.mkdirSync(path.join(short, folder), { recursive: true });
    fs.writeFileSync(path.join(short, folder, name), `outra imagem em ${folder}`);
  }
  writePlano(short, { ...PLANO_APROVADO, cenas: [{ tipo: 'ia', inicio: 0, fim: 10, visual: 'outra cena', ativo: 'gerados/novo.png' }] });
}

export const DOS_DOIS_JEITOS = {
  'a Short with a script of its own': { shortOf: curtoDeRoteiro, change: changeScript, changed: 'roteiro' },
  'a Short cut from the long Narração': { shortOf: curtoDeTrecho, change: changeStretch, changed: 'trecho' },
};

export const TOPIC = { tema: 'A erupção do Vesúvio em Pompeia', foco: 'As últimas 24 horas dos moradores' };

export const withTopic = (dir) => {
  const file = path.join(folderOf(dir, VIDEO), 'video.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^status: /m, `tema: ${TOPIC.tema}\nfoco: ${TOPIC.foco}\nstatus: `));
  return dir;
};

export const withoutPromise = (dir) => {
  const file = path.join(folderOf(dir, SHORT), 'video.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^(promessa|entrega): .*\r?\n/gm, ''));
  return dir;
};

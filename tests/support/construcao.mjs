import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { wavBytes } from './fake-voices.mjs';
import { PROJETO, VIDEO, pastaDoVideo, toneSamples } from './narracao.mjs';
import { solidImage, texturedImage } from './tools.mjs';
import {
  canalAprovado, keepForCleanup, projetoDir, repoRoot, run,
} from './narrado.mjs';

export { PROJETO, VIDEO, pastaDoVideo };

export const WORD_SECONDS = 0.5;
export const CHANNEL_LOOK = { visual: { estilo: 'arquivo sépia com cartões em caixa alta' } };

export const wordsOf = (count, secondsPerWord = WORD_SECONDS) => Array.from({ length: count }, (_, index) => ({
  w: `palavra${index}`,
  s: Math.round(index * secondsPerWord * 1000) / 1000,
  e: Math.round((index * secondsPerWord + secondsPerWord * 0.8) * 1000) / 1000,
}));

export function prepararVideo(dir, {
  duracao = 60, palavras = wordsOf(Math.floor(duracao / WORD_SECONDS)), kit = {}, sampleRate = 8000, samples = null, status = 'Planejamento', nome = VIDEO,
} = {}) {
  assert.equal(run('editar-kit', dir, PROJETO, JSON.stringify({ canal: { template: { planosPorMinuto: 9, loudnessLufs: -16 } }, ...kit })).out.edited, true);
  assert.equal(run('novo-video', dir, PROJETO, nome).out.created, true);
  const video = path.join(projetoDir(dir, PROJETO), 'videos', nome);
  fs.mkdirSync(path.join(video, 'narracao'), { recursive: true });
  fs.mkdirSync(path.join(video, 'transcricao'), { recursive: true });
  const audio = wavBytes(samples ?? toneSamples(duracao, 440, sampleRate), sampleRate);
  fs.writeFileSync(path.join(video, 'narracao', 'narracao.wav'), audio);
  fs.writeFileSync(path.join(video, 'narracao', 'narracao.json'), `${JSON.stringify({
    schemaVersion: 1,
    aprovadoEm: '2026-11-30T12:00:00.000Z',
    arquivo: 'narracao/narracao.wav',
    sha256: createHash('sha256').update(audio).digest('hex'),
    duracaoSeg: duracao,
    palavras: palavras.length,
    palavrasEstimadas: 0,
    instrumento: 'whisper',
    alinhamento: 'narracao/alinhamento.json',
    voz: { provedor: 'gemini', voz: 'Charon', estilo: '' },
  }, null, 2)}\n`);
  fs.writeFileSync(path.join(video, 'transcricao', 'palavras.json'), `${JSON.stringify(palavras)}\n`);
  assert.equal(run('registrar-video', dir, PROJETO, nome, JSON.stringify({ nivel: 1, status })).out.recorded, true);
  return {
    dir, video, duracao, palavras, nome,
  };
}

export const videoPlanejando = (options = {}) => prepararVideo(canalAprovado(PROJETO), options);

export function estudioComTemplate() {
  const dir = path.join(keepForCleanup(fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio narrado render '))), 'Meu Estúdio de Vídeos');
  fs.mkdirSync(dir);
  assert.equal(run('criar', dir).out.created, true);
  fs.symlinkSync(path.join(repoRoot, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
  fs.copyFileSync(path.join(repoRoot, 'tests', 'fixtures', 'estudios', 'valido', 'perfil.md'), path.join(dir, 'perfil.md'));
  return dir;
}

export function shotList({ duracao, palavras, shots = Math.round((duracao / 60) * 9) }) {
  const length = duracao / shots;
  return Array.from({ length: shots }, (_, index) => {
    const inicio = Math.round(index * length * 1000) / 1000;
    const fim = index === shots - 1 ? duracao : Math.round((index + 1) * length * 1000) / 1000;
    const gatilho = palavras.map((palavra, position) => ({ position, palavra })).findLast(({ palavra }) => palavra.s <= inicio);
    const trigger = { indice: gatilho.position, palavra: gatilho.palavra.w };
    if (index % 7 === 6) return { tipo: 'cartao', inicio, fim, visual: 'cartão com a data', texto: `Dia ${index}`, gatilho: trigger };
    if (index % 5 === 4) return { tipo: 'ia', inicio, fim, visual: 'a cidade ao amanhecer', semRegistro: 'nenhuma fotografia da cena sobreviveu', gatilho: trigger };
    return { tipo: 'arquivo', inicio, fim, visual: 'fotografia de arquivo', fonte: 'wikimedia-commons', busca: 'vesuvio 1944', gatilho: trigger };
  });
}

export function planoNarrado({ duracao, palavras, shots, cenas } = {}) {
  return {
    schemaVersion: 1,
    tempoEstimadoMin: 90,
    creditosEstimados: null,
    direcoes: [
      { rotulo: 'A', resumo: 'Arquivo sépia, cartões de data e a cidade ao amanhecer.', recomendada: true },
      { rotulo: 'B', resumo: 'Mais imagens geradas, menos cartões.' },
    ],
    pedidosDela: [],
    cenas: cenas ?? shotList({ duracao, palavras, shots }),
    quadros: [
      { rotulo: 'A — abertura', tempo: 2, arquivo: 'quadros/A.png' },
      { rotulo: 'B — cartão', tempo: 30, arquivo: 'quadros/B.png' },
    ],
    aprovadoEm: null,
    quadrosAprovadosEm: null,
  };
}

export const writePlano = (video, plano) => fs.writeFileSync(path.join(video, 'plano.json'), `${JSON.stringify(plano, null, 2)}\n`);

export const inVideo = (video, relative) => path.join(video, ...relative.split('/'));

export const planoOf = (fixture) => JSON.parse(fs.readFileSync(path.join(fixture.video, 'plano.json'), 'utf8'));

export function changePlano(fixture, change) {
  const plano = planoOf(fixture);
  change(plano);
  writePlano(fixture.video, plano);
}

export function writeQuadros(video) {
  fs.mkdirSync(path.join(video, 'quadros'), { recursive: true });
  for (const name of ['A.png', 'B.png']) fs.writeFileSync(path.join(video, 'quadros', name), 'quadro');
}

export const videoFolderOf = (dir) => path.join(projetoDir(dir, PROJETO), 'videos', VIDEO);

export function recordAsset(dir, ativo, shot) {
  const recorded = run('registrar-licenca', dir, PROJETO, JSON.stringify({
    arquivo: `videos/${VIDEO}/${ativo}`,
    tipo: 'imagem',
    fonte: 'wikimedia-commons',
    urls: { pagina: 'https://commons.wikimedia.org/wiki/File:Teste.png' },
    licenca: 'CC0-1.0',
    textoDaLicenca: 'Public domain dedication',
    credito: `Imagem ${shot}, domínio público`,
    usoComercial: true,
    somenteHotlink: false,
    modificado: false,
    colocacoes: [{ video: VIDEO, onde: `cena ${shot}` }],
  })).out;
  assert.equal(recorded.recorded, true, JSON.stringify(recorded));
}

export const RENDER_CENAS = [
  { tipo: 'arquivo', inicio: 0, fim: 2, visual: 'foto verde', fonte: 'wikimedia-commons', busca: 'verde', ativo: 'ativos/verde.png', gatilho: { indice: 0, palavra: 'palavra0' } },
  { tipo: 'cartao', inicio: 2, fim: 4, visual: 'cartão da data', texto: 'Dia 1', gatilho: { indice: 4, palavra: 'palavra4' } },
  { tipo: 'ia', inicio: 4, fim: 6, visual: 'cena azul', semRegistro: 'sem fotografia', ativo: 'ativos/azul.png', gatilho: { indice: 8, palavra: 'palavra8' } },
];
export const RENDER_ASSETS = { 'verde.png': '#20A060', 'azul.png': '#2050A0' };

// An image no test looks at: a file with the asset's name, so a test that renders nothing needs no ffmpeg.
function writeUnseen(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, path.basename(file));
}

export function videoComRender({
  duracao = 6, cenas = RENDER_CENAS, assets = RENDER_ASSETS, kit = {}, palavras = wordsOf(Math.floor(duracao / WORD_SECONDS)), stamped = true,
  samples = null, sampleRate = 8000, recorded = true,
} = {}) {
  const dir = estudioComTemplate();
  canalAprovado(PROJETO, dir);
  const prepared = prepararVideo(dir, {
    duracao, palavras, status: 'Construção', kit: { canal: { template: { planosPorMinuto: 30, loudnessLufs: -16 } }, ...kit }, samples, sampleRate,
  });
  for (const [name, color] of Object.entries(assets)) {
    const file = path.join(prepared.video, 'ativos', name);
    if (color === 'unseen') writeUnseen(file);
    else if (color === 'textured') texturedImage(file);
    else solidImage(file, color);
  }
  if (recorded) {
    cenas
      .map((cena, index) => ({ cena, shot: index + 1 }))
      .filter(({ cena }) => cena.tipo === 'arquivo' && cena.ativo && fs.existsSync(path.join(prepared.video, cena.ativo)))
      .forEach(({ cena, shot }) => recordAsset(dir, cena.ativo, shot));
  }
  const plano = planoNarrado({ duracao, palavras, cenas });
  writePlano(prepared.video, stamped ? { ...plano, aprovadoEm: '2026-11-30T12:00:00.000Z', quadrosAprovadosEm: '2026-11-30T12:00:00.000Z' } : plano);
  return prepared;
}

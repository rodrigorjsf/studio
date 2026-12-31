// A Ficção Vídeo taken from an approved script to the first paid shot, one record at a time.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { projetoDir, run } from './narrado.mjs';
import {
  PROJETO, SERIE, VIDEO, ok, personagemDir, readFicha, veredito, videoDir, videoEmRoteiro,
} from './ficcao.mjs';

export const EPISODIO = 'E01';
export const CUSTO = { tokens: 10, segundos: 5 };

const withVideo = (video) => (video === undefined ? [] : [video]);
export const gravar = (dir, registro, edit, video) => run('gravar-registro', dir, PROJETO, registro, JSON.stringify(edit), ...withVideo(video));
export const ler = (dir, registro, video) => run('registro', dir, PROJETO, registro, ...withVideo(video)).out;
export const aprovar = (dir, registro, itens = 'todos', video = undefined) => run('aprovar-registro', dir, PROJETO, registro, JSON.stringify({ itens }), ...withVideo(video));
export const parecer = (dir, turno, video) => run('registrar-parecer', dir, PROJETO, JSON.stringify({ veredito: 'aprovado', custo: CUSTO, ...turno }), ...withVideo(video));
export const prontidao = (dir) => run('prontidao', dir, PROJETO, VIDEO).out;
export const situacaoDe = (dir, item) => prontidao(dir).itens.find((line) => line.item === item).situacao;
export const aprovarGasto = (dir, pedido, video) => run('aprovar-gasto', dir, PROJETO, JSON.stringify({
  para: 'os planos do episódio', moeda: 'creditos', palavrasDela: 'pode gastar', ...pedido,
}), ...withVideo(video)).out;
export const gastar = (dir, pedido) => run('gastar-tomada', dir, PROJETO, JSON.stringify(pedido)).out;
export const avaliar = (dir, pedido) => run('avaliar-tomada', dir, PROJETO, JSON.stringify(pedido)).out;

export function arquivo(base, relative, content = relative) {
  const file = path.join(base, ...relative.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}
export const noProjeto = (dir, relative, content) => arquivo(projetoDir(dir, PROJETO), relative, content);

export const TRACOS = {
  adversario: 'o mar', lugar: 'o farol', meio: 'o rádio', virada: 'o barco é de amanhã', sentimento: 'espanto',
};

export function roteiroAprovado(dir = videoEmRoteiro()) {
  ok(veredito(dir), 'recorded');
  ok(run('aprovar-roteiro-de-ficcao', dir, PROJETO, VIDEO), 'approved');
  ok(run('registrar-video', dir, PROJETO, VIDEO, '{"status":"Pré-produção"}'), 'recorded');
  return dir;
}

export function elencoAprovado(dir) {
  for (const nome of ['Jurema', 'Garoa']) {
    for (const vista of ['rosto', 'corpo']) arquivo(personagemDir(dir, nome), `imagens/${vista}.png`, `${nome} ${vista}`);
    const imagens = ['rosto', 'corpo'].map((vista) => ({ arquivo: `imagens/${vista}.png`, uso: 'oficial', vista }));
    ok(run('editar-ficha', dir, PROJETO, nome, JSON.stringify({ imagens })), 'edited');
    ok(run('aprovar-ficha', dir, PROJETO, nome), 'approved');
    assert.ok(readFicha(dir, nome).aprovacao);
  }
}

export const CONTINUIDADE = {
  series: {
    [SERIE]: {
      fim: 'A vigia apaga a luz por vontade própria.',
      epocas: 'Tudo acontece em um inverno.',
      estado: { Jurema: { onde: 'no farol', leva: 'a lanterna' } },
      pistas: { P01: { descricao: 'o rádio responde antes da pergunta', plantadaEm: EPISODIO, pagaEm: 'E03', como: 'ela ouve a própria voz' } },
      episodios: {
        [EPISODIO]: {
          titulo: 'O barco que voltou', video: VIDEO, recebe: 'ela nunca viu um barco voltar', muda: 'ela responde ao rádio', deixa: 'o rádio sabe o nome dela', virada: 'o barco é de amanhã', tracos: TRACOS,
        },
      },
    },
  },
};

const voz = (nome) => ({
  servico: 'serviço de voz', modelo: 'm1', voz: `voz-${nome}`, idioma: 'pt-BR', amostra: `vozes/${nome}.mp3`, direito: 'plano pago dela',
});

export function vozesProntas(dir) {
  const vozes = { Jurema: voz('jurema'), 'Voz do rádio': voz('radio') };
  for (const { amostra } of Object.values(vozes)) noProjeto(dir, amostra);
  ok(gravar(dir, 'vozes', { vozes }), 'saved');
  ok(aprovar(dir, 'vozes'), 'approved');
  arquivo(videoDir(dir), 'falas/F01.mp3');
  arquivo(videoDir(dir), 'falas/F02.mp3');
  ok(gravar(dir, 'falas', { falas: { F01: { arquivo: 'falas/F01.mp3', duracaoSeg: 1.9 }, F02: { arquivo: 'falas/F02.mp3', duracaoSeg: 1.8 } } }, VIDEO), 'saved');
  ok(aprovar(dir, 'falas', 'todos', VIDEO), 'approved');
}

export const TRILHA = {
  identidade: { base: 'violão de nylon, sopro e mar ao fundo', instrumentos: ['violão de nylon', 'flauta'], mixagem: 'a música cede 6 dB sob a fala' },
  motor: {
    servico: 'serviço de música', modelo: 'm2', rota: 'site', duracaoMaxSeg: 180, direitos: 'uso comercial no plano pago', conferidoEm: new Date().toISOString(),
  },
  temas: {
    farol: {
      personagem: 'Jurema',
      melodia: 'três notas que sobem e voltam',
      tom: 'A minor',
      versoes: {
        calmo: {
          funcao: 'a chegada da neblina', bpm: 84, tom: 'A minor', compasso: '4/4', duracaoSeg: 12, instrumentos: ['violão de nylon'], energia: 'baixa', voz: 'instrumental', pedido: 'Nylon guitar over a slow sea swell, 84 BPM, in A minor, sparse and tense, instrumental only, ends on one held note.',
        },
      },
    },
  },
};

export function trilhaPronta(dir) {
  ok(gravar(dir, 'trilha', TRILHA), 'saved');
  ok(aprovar(dir, 'trilha', ['identidade', 'motor']), 'approved');
  ok(parecer(dir, { olhar: 'trilha', alvo: 'farol/calmo' }), 'registered');
  noProjeto(dir, 'trilha/farol-calmo.wav');
  // What medir-musica writes, so the walk needs no ffmpeg.
  const file = path.join(projetoDir(dir, PROJETO), 'trilha.json');
  const trilha = JSON.parse(fs.readFileSync(file, 'utf8'));
  Object.assign(trilha.temas.farol.versoes.calmo, { arquivo: 'trilha/farol-calmo.wav', medidas: { duracaoSeg: 12, bpm: 84 } });
  fs.writeFileSync(file, JSON.stringify(trilha));
  ok(aprovar(dir, 'trilha', ['farol/calmo']), 'approved');
  ok(gravar(dir, 'trilha-do-video', {
    entradas: { M01: { inicio: 0, fim: 10, tema: 'farol', versao: 'calmo', forca: 2, funcao: 'a neblina chega', entra: 'devagar, sob o mar', sai: 'corta na porta', pontos: [{ em: 5, descricao: 'o bicho corre' }] } },
    silencios: [{ inicio: 10, fim: 12, porque: 'o nome da série aparece no silêncio' }],
  }, VIDEO), 'saved');
  ok(aprovar(dir, 'trilha-do-video', 'todos', VIDEO), 'approved');
}

export const GERACAO = {
  servico: 'serviço de vídeo',
  moeda: 'creditos',
  papeis: {
    principal: { faz: 'video', modelo: 'v-pro', quando: 'planos com personagem', aceita: ['image', 'end_image'], duracaoMinSeg: 4, duracaoMaxSeg: 8, resolucao: '720p', preco: 5, unidade: 'segundo', conferidoEm: new Date().toISOString() },
    quadro: { faz: 'imagem', modelo: 'i-pro', quando: 'quadro inicial de um plano', preco: 2, unidade: 'peca', conferidoEm: new Date().toISOString() },
  },
  estilo: { prefixo: 'Hand-drawn 2D animation, clean ink lines, limited palette', evitar: ['3D render', 'text'] },
};

const plano = (id, inicio, fim, extra) => ({
  cena: id, inicio, fim, papel: 'principal', acao: 'uma ação só', camera: 'parada', recebe: 'ela na janela', deixa: 'ela na janela', pedido: 'One action: she turns her head to the sea.', ...extra,
});
const rosto = (nome) => ({ arquivo: `personagens/${nome}/imagens/rosto.png`, papel: `o rosto de ${nome}` });

export const PLANOS = {
  P001: plano('C01', 0, 5, { personagens: ['Jurema', 'Garoa'], falas: ['F01'], referencias: [rosto('Jurema'), rosto('Garoa')] }),
  P002: plano('C02', 5, 10, { personagens: ['Garoa'], referencias: [rosto('Garoa')] }),
  P003: plano('C03', 10, 12, {}),
};

export const TODOS = Object.keys(PLANOS).map((id) => `plano:${id}`);

export function planosProntos(dir) {
  ok(gravar(dir, 'geracao', GERACAO), 'saved');
  ok(aprovar(dir, 'geracao'), 'approved');
  arquivo(videoDir(dir), 'esboco/esboco.mp4');
  ok(gravar(dir, 'esboco', { arquivo: 'esboco/esboco.mp4', duracaoSeg: 12, comVozes: true, comTrilha: true }, VIDEO), 'saved');
  ok(aprovar(dir, 'esboco', 'todos', VIDEO), 'approved');
  ok(gravar(dir, 'decupagem', { planos: PLANOS }, VIDEO), 'saved');
  ok(aprovar(dir, 'decupagem', 'todos', VIDEO), 'approved');
  ok(parecer(dir, { olhar: 'prontidao', alvo: 'tudo' }, VIDEO), 'registered');
}

export function prontoParaGerar() {
  const dir = roteiroAprovado();
  elencoAprovado(dir);
  ok(gravar(dir, 'continuidade', CONTINUIDADE), 'saved');
  ok(aprovar(dir, 'continuidade'), 'approved');
  vozesProntas(dir);
  trilhaPronta(dir);
  planosProntos(dir);
  return dir;
}

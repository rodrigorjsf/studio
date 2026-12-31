// A Ficção Projeto with two invented series that share nothing with any real channel.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { answerBriefing, estudio, projetoDir, run } from './narrado.mjs';

export const PROJETO = 'Contos do Farol';
export const SERIE = 'Vigia do Farol';
export const OUTRA_SERIE = 'Oficina de Nuvens';

export const ok = (answer, key) => {
  assert.equal(answer.code, 0);
  assert.equal(answer.out[key], true, JSON.stringify(answer.out));
  return answer.out;
};

export function ficcaoCriada(dir = estudio(), nome = PROJETO) {
  ok(run('novo-projeto', dir, nome, 'ficcao'), 'created');
  return dir;
}

export function ficcaoAprovada(dir = estudio(), nome = PROJETO) {
  ficcaoCriada(dir, nome);
  answerBriefing(dir, nome);
  ok(run('aprovar-kit', dir, nome), 'approved');
  return dir;
}

export function serieCriada(dir, serie = SERIE, edit = {}) {
  ok(run('nova-serie', dir, PROJETO, serie), 'created');
  ok(run('editar-serie', dir, PROJETO, serie, JSON.stringify({
    premissa: 'Uma vigia guarda um farol que chama barcos de outros dias.',
    mundo: 'Uma vila de pescadores inventada.',
    estilos: [{ nome: 'dia', descricao: 'cores claras' }, { nome: 'neblina', descricao: 'azul e cinza' }],
    ...edit,
  })), 'edited');
}

export const HEROINA = {
  forma: 'pessoa',
  papel: 'protagonista',
  series: [SERIE],
  identidade: { idade: '19 anos', origem: 'Vila da Pedra Alta', personalidade: 'curiosa e teimosa' },
  visual: { rosto: 'redondo, com sardas', cabelo: 'crespo, curto', corpo: 'baixa e forte' },
  figurinos: [{ nome: 'capa de chuva', quando: 'sempre', descricao: 'amarela, grande demais para ela' }],
  fala: { jeito: 'frases curtas' },
  voz: { descricao: 'jovem e rouca' },
};

export const BICHO = {
  forma: 'animal',
  papel: 'companheiro',
  series: [SERIE, OUTRA_SERIE],
  identidade: { personalidade: 'medroso e fiel' },
  visual: { rosto: 'focinho comprido', corpo: 'magro, de pelo cinza' },
  naoSeAplica: ['identidade.idade', 'identidade.origem', 'visual.cabelo', 'figurinos', 'fala.jeito', 'voz.descricao'],
};

export function fichaCriada(dir, nome, campos) {
  ok(run('nova-ficha', dir, PROJETO, nome), 'created');
  return ok(run('editar-ficha', dir, PROJETO, nome, JSON.stringify(campos)), 'edited');
}

export const personagemDir = (dir, nome) => path.join(projetoDir(dir, PROJETO), 'personagens', nome);
export const readFicha = (dir, nome) => JSON.parse(fs.readFileSync(path.join(personagemDir(dir, nome), 'ficha.json'), 'utf8'));

export function elencoPronto(dir = ficcaoAprovada()) {
  serieCriada(dir);
  serieCriada(dir, OUTRA_SERIE);
  fichaCriada(dir, 'Jurema', HEROINA);
  fichaCriada(dir, 'Garoa', BICHO);
  return dir;
}

export const roteiro = (mudancas = {}) => ({
  schemaVersion: 1,
  titulo: 'O barco que voltou',
  serie: SERIE,
  duracaoSeg: 12,
  quadrosPorSegundo: 24,
  avisoDeAbertura: null,
  estilos: [{ nome: 'vinheta', descricao: 'o desenho da marca' }],
  vozes: [{ nome: 'Voz do rádio', descricao: 'chiada, distante' }],
  cenas: [
    {
      id: 'C01', inicio: 0, fim: 5, estilo: 'neblina', personagens: ['Jurema', 'Garoa'], imagem: 'O farol na neblina', camera: 'parada',
      som: [{ em: 0, descricao: 'mar' }],
      falas: [
        { id: 'F01', quem: 'Jurema', inicio: 0.5, fim: 2.5, texto: 'Esse barco afundou ontem.', modo: 'em-cena', intencao: 'baixo' },
        { id: 'F02', quem: 'Voz do rádio', inicio: 4, fim: 6, texto: 'Alguém acende a luz?', modo: 'fora-de-quadro', intencao: 'urgente' },
      ],
    },
    { id: 'C02', inicio: 5, fim: 10, estilo: 'dia', personagens: ['Garoa'], imagem: 'O bicho corre para a porta', falas: [] },
    { id: 'C03', inicio: 10, fim: 12, estilo: 'vinheta', imagem: 'O nome da série' },
  ],
  aprovacao: null,
  ...mudancas,
});

export const VIDEO = 'Episódio 1';
export const videoDir = (dir, video = VIDEO) => path.join(projetoDir(dir, PROJETO), 'videos', video);
export const scriptFile = (dir, video = VIDEO) => path.join(videoDir(dir, video), 'roteiro-de-ficcao.json');
export const writeScript = (dir, script) => fs.writeFileSync(scriptFile(dir), JSON.stringify(script, null, 2));

export function videoEmRoteiro(dir = elencoPronto(), script = roteiro()) {
  ok(run('novo-video', dir, PROJETO, VIDEO), 'created');
  ok(run('registrar-video', dir, PROJETO, VIDEO, '{"status":"Roteiro"}'), 'recorded');
  writeScript(dir, script);
  return dir;
}

export const veredito = (dir, turno = {}) => run('registrar-veredito', dir, PROJETO, VIDEO, JSON.stringify({
  critico: 'critico-de-roteiro', veredito: 'aprovado', custo: { tokens: 10, segundos: 5 }, ...turno,
}));

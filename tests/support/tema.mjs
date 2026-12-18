import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { canalAprovado, projetoDir, run } from './narrado.mjs';
import { VIDEO } from './narracao.mjs';
import { comAutonomiaDe } from './roteiro.mjs';

export const PROJETO = 'Minutos Finais';

export const json = (value) => JSON.stringify(value);

export const NO_ORIGEM = { outlier: null, volume: null, concorrencia: null };

export const NO_EVIDENCE = {
  outlier: null, volume: null, concorrencia: null, origem: NO_ORIGEM,
};

export const OUTLIER = {
  titulo: 'Pompeia: o último dia', canal: 'Minutos Finais', multiplicador: 16.5, inscritos: 45000,
};

export const FONTES = [
  'https://arquivo.example.org/cartas/plinio-a-tacito Carta de Plínio, o Jovem, a Tácito',
  'Museu Arqueológico, Pompeia: a última manhã, https://museu.example.net/pompeia/ultima-manha',
];

export const NICHO = { nicho: 'borda', nichoMotivo: 'Pompeia é do ano 79, mas é a mesma tragédia contada hora a hora.' };

export const APOSTA = {
  promessa: 'Você vai ver as últimas 24 horas de Pompeia pelos olhos de quem ainda podia fugir.',
  titulos: ['O último dia de Pompeia, hora a hora', 'Pompeia: o aviso que ninguém quis ouvir'],
  frase: 'Eles sabiam?',
  cena: 'Um morador de Pompeia olha para o Vesúvio, a nuvem de cinzas sobe atrás dele e um relógio de sol quebrado ocupa o primeiro plano.',
};

export const ESCOLHA = {
  tema: 'A erupção do Vesúvio em Pompeia', foco: 'As últimas 24 horas dos moradores', fontes: FONTES, ...NICHO, aposta: APOSTA,
};

export const documentoPath = (dir, video) => path.join(projetoDir(dir, PROJETO), 'videos', video, 'video.md');

export const documento = (dir, video) => fs.readFileSync(documentoPath(dir, video), 'utf8');

export const liberarConsulta = (dir, pergunta = 'volume-e-concorrencia', video = 'Pompeia') => run('liberar-consulta-vidiq', dir, PROJETO, video, json({ pergunta }));

export const videoEm = (dir, video) => run('estado', dir).out.projetos.find((p) => p.id === PROJETO).videos.find((v) => v.id === video);

export function videoEmIdeia(video = 'Pompeia', dir = canalAprovado()) {
  assert.equal(run('novo-video', dir, PROJETO, video).out.created, true);
  return dir;
}

export function perfilComAposta(dir, valor) {
  const file = path.join(dir, 'perfil.md');
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((line) => !line.startsWith('aposta:'));
  const at = lines.findIndex((line) => line.startsWith('autonomia:')) + 1;
  if (valor !== null) lines.splice(at, 0, `aposta: ${valor}`);
  fs.writeFileSync(file, lines.join('\n'));
}

export function perfilComAutonomia(dir, autonomia, aposta = null) {
  comAutonomiaDe(dir, autonomia);
  perfilComAposta(dir, aposta);
}

export function chooseTopic(dir, status = 'Planejamento', escolha = ESCOLHA) {
  const moves = [['registrar-video', json({ status: 'Ideia' })], ['escolher-tema', json(escolha)], ['registrar-video', json({ status })]];
  for (const [command, input] of moves) {
    const out = run(command, dir, PROJETO, VIDEO, input).out;
    assert.equal(out.recorded ?? out.chosen, true, json(out));
  }
}

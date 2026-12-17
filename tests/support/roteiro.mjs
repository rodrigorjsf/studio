import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { canalAprovado, projetoDir, run } from './narrado.mjs';

export const PROJETO = 'Minutos Finais';
export const VIDEO = 'Pompeia';

export const ROTEIRO = [
  '# Pompeia',
  '',
  'A manhã de 24 de outubro de 79 começou como qualquer outra. O silêncio caiu sobre a baía.',
  'Plínio, o Jovem, viu a nuvem subir sobre o Vesúvio.',
].join('\n');

export const fontePrimaria = (extra = {}) => ({
  url: 'https://arquivo.example.org/cartas/plinio-a-tacito',
  titulo: 'Carta de Plínio, o Jovem, a Tácito',
  editora: 'Arquivo Clássico',
  data: '106',
  tipo: 'primaria',
  independente: true,
  ...extra,
});

export const fonteSecundaria = (editora, extra = {}) => ({
  url: `https://${editora.toLowerCase().replaceAll(' ', '')}.example.net/pompeia`,
  titulo: `Pompeia segundo ${editora}`,
  editora,
  data: '2019-05-02',
  tipo: 'secundaria',
  independente: true,
  ...extra,
});

export const DOSSIE = {
  schemaVersion: 1,
  afirmacoes: [
    {
      id: 'a1',
      frase: 'A manhã de 24 de outubro de 79 começou como qualquer outra.',
      fontes: [fontePrimaria()],
      divergencia: null,
    },
    {
      id: 'a2',
      frase: 'Plínio, o Jovem, viu a nuvem subir sobre o Vesúvio.',
      fontes: [fonteSecundaria('Revista de História Antiga'), fonteSecundaria('Museu Arqueológico')],
      divergencia: null,
    },
  ],
};

export const folderOf = (dir) => path.join(projetoDir(dir, PROJETO), 'videos', VIDEO);

export function videoComDossie({ roteiro = ROTEIRO, dossie = DOSSIE, dir = canalAprovado(), status = 'Roteiro' } = {}) {
  assert.equal(run('novo-video', dir, PROJETO, VIDEO).out.created, true);
  assert.equal(run('registrar-video', dir, PROJETO, VIDEO, JSON.stringify({ status })).out.recorded, true);
  if (roteiro !== null) fs.writeFileSync(path.join(folderOf(dir), 'roteiro.md'), roteiro);
  if (dossie !== null) fs.writeFileSync(path.join(folderOf(dir), 'dossie.json'), typeof dossie === 'string' ? dossie : JSON.stringify(dossie));
  return dir;
}

export const documento = (dir) => fs.readFileSync(path.join(folderOf(dir), 'video.md'), 'utf8');

export function comAutonomia(autonomia, options) {
  const dir = videoComDossie(options);
  const perfil = path.join(dir, 'perfil.md');
  fs.writeFileSync(perfil, fs.readFileSync(perfil, 'utf8').replace(/^autonomia: .*$/m, `autonomia: ${autonomia}`));
  return dir;
}

export const VERIFICADOR = 'verificador-de-fatos';
export const CRITICO_DE_ROTEIRO = 'critico-de-roteiro';
export const CUSTO = { tokens: 18000, segundos: 42 };

export const turno = (veredito, motivos = [], extra = {}) => JSON.stringify({
  critico: VERIFICADOR, veredito, motivos, custo: CUSTO, ...extra,
});

export const turnoDoCritico = (veredito, motivos = [], extra = {}) => turno(veredito, motivos, { critico: CRITICO_DE_ROTEIRO, ...extra });

export const registrarVeredito = (dir, text) => run('registrar-veredito', dir, PROJETO, VIDEO, text).out;

function aprova(dir, text) {
  const out = registrarVeredito(dir, text);
  assert.equal(out.recorded, true, JSON.stringify(out));
  return dir;
}

export const verificadorAprova = (dir) => aprova(dir, turno('aprovado'));

export const criticoDeRoteiroAprova = (dir) => aprova(dir, turnoDoCritico('aprovado'));

export const criticosAprovam = (dir) => criticoDeRoteiroAprova(verificadorAprova(dir));

export const registroDe = (dir) => path.join(folderOf(dir), 'roteiro-vereditos.json');

export const turnosDe = (dir) => JSON.parse(fs.readFileSync(registroDe(dir), 'utf8')).turnos;

export const dossieFile = (dir) => path.join(folderOf(dir), 'dossie.json');

export const aprovar = (dir) => run('aprovar-roteiro', dir, PROJETO, VIDEO).out;

export const aprovarSozinho = (dir) => run('aprovar-automatico', dir, PROJETO, VIDEO, 'roteiro').out;

export const statusDe = (dir) => /^status: (.*)$/m.exec(documento(dir))[1];

export function staysInRoteiro(dir) {
  assert.equal(statusDe(dir), 'Roteiro');
  assert.equal(JSON.parse(fs.readFileSync(dossieFile(dir), 'utf8')).aprovadoEm, undefined);
  assert.equal(fs.existsSync(path.join(folderOf(dir), 'aprovacoes-automaticas.json')), false);
}

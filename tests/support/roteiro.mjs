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
export const CUSTO = { tokens: 18000, segundos: 42 };

export const turno = (veredito, motivos = [], extra = {}) => JSON.stringify({
  critico: VERIFICADOR, veredito, motivos, custo: CUSTO, ...extra,
});

export const registrarVeredito = (dir, text) => run('registrar-veredito', dir, PROJETO, VIDEO, text).out;

export function verificadorAprova(dir) {
  const out = registrarVeredito(dir, turno('aprovado'));
  assert.equal(out.recorded, true, JSON.stringify(out));
  return dir;
}

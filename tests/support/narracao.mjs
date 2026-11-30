import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { wavBytes } from './fake-voices.mjs';
import { canalAprovado, projetoDir, run } from './narrado.mjs';

export const PROJETO = 'Minutos Finais';
export const VIDEO = 'Pompeia';
export const VOZ = { provedor: 'gemini', voz: 'Charon', estilo: 'calmo' };

export const ROTEIRO = [
  '# Pompeia',
  '',
  'A manhã de 24 de outubro de 79 começou como qualquer outra. O silêncio caiu sobre a baía.',
  'Plínio, o Jovem, viu a nuvem subir sobre o Vesúvio.',
  '',
  '# O fim',
  '',
  'Ninguém soube o que vinha depois.',
].join('\n');

export const NARRATED_WORDS = [
  'A', 'manhã', 'de', '24', 'de', 'outubro', 'de', '79', 'começou', 'como', 'qualquer', 'outra',
  'O', 'silêncio', 'caiu', 'sobre', 'a', 'baía',
  'Plínio', 'o', 'Jovem', 'viu', 'a', 'nuvem', 'subir', 'sobre', 'o', 'Vesúvio',
  'Ninguém', 'soube', 'o', 'que', 'vinha', 'depois',
];

export const pastaDoVideo = (dir) => path.join(projetoDir(dir, PROJETO), 'videos', VIDEO);
export const narracaoFile = (dir, name) => path.join(pastaDoVideo(dir), 'narracao', name);
export const trechoName = (id) => `trecho-${String(id).padStart(3, '0')}.wav`;
export const bytesOf = (dir, name) => fs.readFileSync(narracaoFile(dir, name));

export function videoNarrando({ roteiro = ROTEIRO, voz = VOZ, status = 'Narração', autonomia = null } = {}) {
  const dir = canalAprovado(PROJETO);
  if (voz) assert.equal(run('escolher-voz', dir, PROJETO, JSON.stringify(voz)).out.chosen, true);
  assert.equal(run('novo-video', dir, PROJETO, VIDEO).out.created, true);
  assert.equal(run('registrar-video', dir, PROJETO, VIDEO, JSON.stringify({ status })).out.recorded, true);
  if (roteiro !== null) fs.writeFileSync(path.join(pastaDoVideo(dir), 'roteiro.md'), roteiro);
  if (autonomia) {
    const perfil = path.join(dir, 'perfil.md');
    fs.writeFileSync(perfil, fs.readFileSync(perfil, 'utf8').replace('autonomia: média', `autonomia: ${autonomia}`));
  }
  return dir;
}

export function toneSamples(seconds, hertz, sampleRate = 24000) {
  return Int16Array.from({ length: Math.round(seconds * sampleRate) }, (_, frame) => Math.round(8000 * Math.sin((2 * Math.PI * hertz * frame) / sampleRate)));
}

export function narrar(dir, id, seconds, hertz = 440, sampleRate = 24000) {
  fs.mkdirSync(path.join(pastaDoVideo(dir), 'narracao'), { recursive: true });
  fs.writeFileSync(narracaoFile(dir, trechoName(id)), wavBytes(toneSamples(seconds, hertz, sampleRate), sampleRate));
}

export function narrarTudo(dir, seconds = [2, 3, 1]) {
  seconds.forEach((length, index) => narrar(dir, index + 1, length, 300 + 100 * index));
}

export function heardWords(words = NARRATED_WORDS, secondsPerWord = 0.2) {
  const round = (value) => Math.round(value * 1000) / 1000;
  return words.map((w, index) => ({ w, s: round(index * secondsPerWord), e: round(index * secondsPerWord + 0.15) }));
}

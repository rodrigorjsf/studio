import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { wavBytes } from './fake-voices.mjs';
import {
  canalAprovado, projetoDir, run, runWithEnv,
} from './narrado.mjs';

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

export function longSentence(characters) {
  const clauses = [];
  while (clauses.join(', ').length < characters) clauses.push(`a nuvem ${clauses.length + 1} subiu sobre a baía`);
  return `${clauses.join(', ')}.`;
}

export function unpunctuatedParagraph(characters) {
  const words = [];
  while (words.join(' ').length < characters) words.push(`palavra${words.length + 1}`);
  return words.join(' ');
}

export const LONG_TEXTS = [
  ['a sentence of 4000 characters', longSentence(4000)],
  ['a paragraph of 5000 characters without punctuation', unpunctuatedParagraph(5000)],
];

export function plannedStretches(text) {
  const dir = videoNarrando({ roteiro: `# Capítulo\n\n${text}\n` });
  return { dir, trechos: run('narracao', dir, PROJETO, VIDEO).out.trechos };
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

export const hasShell = fs.existsSync('/bin/sh');

export function speechStandIn() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio narração '));
  const script = (name, body) => {
    const file = path.join(root, name);
    fs.writeFileSync(file, `#!/bin/sh\n${body}\n`);
    fs.chmodSync(file, 0o755);
    return file;
  };
  const python = script('python', `
case "$1" in
  *transcrever.py)
    mkdir -p "$3"
    cp "$ESTUDIO_HEARD" "$3/palavras.json"
    echo '{"palavras": 0}' ;;
  *) exit 1 ;;
esac`);
  const pythonWithoutModel = script('python-without-model', `
case "$1" in
  *transcrever.py) echo "model not prepared" >&2; exit 3 ;;
  *) exit 1 ;;
esac`);
  let heardFiles = 0;
  const hearing = (heard) => {
    const file = path.join(root, `heard-${heardFiles += 1}.json`);
    fs.writeFileSync(file, JSON.stringify(heard));
    return { ESTUDIO_HEARD: file };
  };
  return {
    align(dir, heard, { withPython = python } = {}) {
      return runWithEnv(hearing(heard), 'alinhar-narracao', dir, PROJETO, VIDEO, withPython, path.join(root, 'modelos')).out;
    },
    python,
    modelos: path.join(root, 'modelos'),
    hearing,
    pythonWithoutModel,
    remove: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { wavBytes } from './fake-voices.mjs';
import {
  canalAprovado, cli, projetoDir, run, runWithEnv,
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
export const stageOf = (dir) => run('narracao', dir, PROJETO, VIDEO).out;
export const assemble = (dir) => run('montar-narracao', dir, PROJETO, VIDEO).out;
export const writeRoteiro = (dir, roteiro) => fs.writeFileSync(path.join(pastaDoVideo(dir), 'roteiro.md'), roteiro);
export const trechoName = (id) => `trecho-${String(id).padStart(3, '0')}.wav`;
export const bytesOf = (dir, name) => fs.readFileSync(narracaoFile(dir, name));

export const NOMES_COMUNS = ['Plínio', 'Jovem', 'Vesúvio'];

export function listarNomes(pasta, { nomes = [], comuns = NOMES_COMUNS } = {}) {
  fs.mkdirSync(path.join(pasta, 'narracao'), { recursive: true });
  fs.writeFileSync(path.join(pasta, 'narracao', 'pronuncia.json'), JSON.stringify({ schemaVersion: 1, nomes, comuns }));
}

export function videoNarrando({ roteiro = ROTEIRO, voz = VOZ, status = 'Narração', autonomia = null } = {}) {
  const dir = canalAprovado(PROJETO);
  if (voz) assert.equal(run('escolher-voz', dir, PROJETO, JSON.stringify(voz)).out.chosen, true);
  assert.equal(run('novo-video', dir, PROJETO, VIDEO).out.created, true);
  assert.equal(run('registrar-video', dir, PROJETO, VIDEO, JSON.stringify({ status })).out.recorded, true);
  if (roteiro !== null) writeRoteiro(dir, roteiro);
  if (roteiro === ROTEIRO) listarNomes(pastaDoVideo(dir));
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

export const STRETCH_SECONDS = [3.6, 2, 1.2];
export const STRETCH_WORD_COUNTS = [18, 10, 6];

export function narrarTudo(dir, seconds = STRETCH_SECONDS) {
  seconds.forEach((length, index) => narrar(dir, index + 1, length, 300 + 100 * index));
}

export const roundMs = (value) => Math.round(value * 1000) / 1000;

export function heardWords(words = NARRATED_WORDS, secondsPerWord = 0.2) {
  return words.map((w, index) => ({ w, s: roundMs(index * secondsPerWord), e: roundMs(index * secondsPerWord + 0.15) }));
}

export function heardByStretch(counts = STRETCH_WORD_COUNTS, words = NARRATED_WORDS, secondsPerWord = 0.2) {
  let first = 0;
  return counts.map((count) => {
    const stretch = heardWords(words.slice(first, first + count), secondsPerWord);
    first += count;
    return stretch;
  });
}

function narrationHeard(dir, heard) {
  if (heard.length === 0 || !Array.isArray(heard[0])) return heard;
  const map = JSON.parse(fs.readFileSync(narracaoFile(dir, 'trechos.json'), 'utf8'));
  return heard.flatMap((words, index) => words.map(({ w, s, e }) => ({ w, s: roundMs(s + map.trechos[index].inicio), e: roundMs(e + map.trechos[index].inicio) })));
}

const heardInClip = fileURLToPath(new URL('./heard-in-clip.mjs', import.meta.url));

export const hasShell = fs.existsSync('/bin/sh');

export function speechStandIn() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio narração '));
  const callsFile = path.join(root, 'calls.log');
  const script = (name, body) => {
    const file = path.join(root, name);
    fs.writeFileSync(file, `#!/bin/sh\n${body}\n`);
    fs.chmodSync(file, 0o755);
    return file;
  };
  const python = script('python', `
hear() {
  mkdir -p "$2"
  if [ -f "$ESTUDIO_HEARD/$(basename "$1").json" ]; then
    cp "$ESTUDIO_HEARD/$(basename "$1").json" "$2/palavras.json"
  elif [ -d "$ESTUDIO_HEARD" ]; then
    "${process.execPath}" "${heardInClip}" "$1" "$ESTUDIO_NARRACAO" "$ESTUDIO_HEARD/narracao.wav.json" > "$2/palavras.json"
  else
    cp "$ESTUDIO_HEARD" "$2/palavras.json"
  fi
}
case "$1" in
  *transcrever.py)
    shift
    heard="$(basename "$1")"
    hear "$1" "$2"
    shift 2
    while [ $# -gt 0 ]; do
      if [ "$1" = "--outro-video" ]; then
        heard="$heard $(basename "$2")"
        hear "$2" "$3"
        shift 3
      else
        shift
      fi
    done
    echo "$heard" >> "${callsFile}"
    echo '{"palavras": 0}' ;;
  *) exit 1 ;;
esac`);
  const pythonCutShort = script('python-cut-short', `
"${python}" "$@"
kill -9 $PPID`);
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
  const hearingStretches = (dir, heard) => {
    const folder = path.join(root, `heard-${heardFiles += 1}`);
    fs.mkdirSync(folder);
    if (fs.existsSync(narracaoFile(dir, 'trechos.json'))) fs.writeFileSync(path.join(folder, 'narracao.wav.json'), JSON.stringify(narrationHeard(dir, heard)));
    return { ESTUDIO_HEARD: folder, ESTUDIO_NARRACAO: narracaoFile(dir, 'narracao.wav') };
  };
  const speechCalls = () => (fs.existsSync(callsFile) ? fs.readFileSync(callsFile, 'utf8').split('\n').filter(Boolean) : []);
  return {
    align(dir, heard, { withPython = python } = {}) {
      return runWithEnv(hearingStretches(dir, heard), 'alinhar-narracao', dir, PROJETO, VIDEO, withPython, path.join(root, 'modelos')).out;
    },
    alignCutShort(dir, heard) {
      const scratch = fs.mkdtempSync(path.join(root, 'tmp '));
      return spawnSync(process.execPath, [cli, 'alinhar-narracao', dir, PROJETO, VIDEO, pythonCutShort, path.join(root, 'modelos')], {
        encoding: 'utf8', env: { ...process.env, ...hearingStretches(dir, heard), TMPDIR: scratch, TEMP: scratch, TMP: scratch },
      });
    },
    speechCalls,
    forgetCalls: () => fs.rmSync(callsFile, { force: true }),
    python,
    modelos: path.join(root, 'modelos'),
    hearing,
    pythonWithoutModel,
    remove: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import { PROJETO, planoNarrado, writePlano } from './support/construcao.mjs';
import {
  SHORT, folderOf, longVideo, novoCurto, readJsonFile, stretchOf,
} from './support/curto.mjs';
import { ffmpeg, needsFfmpeg, tools } from './support/tools.mjs';

const ASSET_GRAPHS = {
  a: 'testsrc2=s=1080x1920', b: 'testsrc=s=1080x1920', c: 'testsrc2=s=1080x1920,negate', d: 'smptebars=s=1080x1920',
};
const SHOTS = Object.keys(ASSET_GRAPHS);
const FIRST_WORD = 20;
const LAST_WORD = 130;
const WORDS_PER_SHOT = 28;

let root;
let dir;
let video;
let python;
let words;
let seconds;
let starts;

const shifted = (list, by) => list.map((word) => ({ ...word, s: Math.round((word.s + by) * 1000) / 1000, e: Math.round((word.e + by) * 1000) / 1000 }));
const without = (list, from, to) => list.filter((_, index) => index < from || index > to);
const wordsHeard = (name, byEngine) => {
  const folder = path.join(root, 'heard');
  fs.mkdirSync(folder, { recursive: true });
  for (const [engine, heard] of Object.entries(byEngine)) fs.writeFileSync(path.join(folder, `${engine}-${name}.json`), JSON.stringify(heard));
};

function shotsOf() {
  return SHOTS.map((asset, index) => ({
    tipo: 'arquivo',
    inicio: starts[index],
    fim: starts[index + 1] ?? seconds,
    visual: `fotografia ${asset}`,
    fonte: 'wikimedia-commons',
    busca: `busca ${asset}`,
    ativo: `ativos/${asset}.png`,
    gatilho: { indice: index * WORDS_PER_SHOT, palavra: words[index * WORDS_PER_SHOT].w },
  }));
}

before(() => {
  if (needsFfmpeg.skip) return;
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio prova curto '));
  const long = longVideo({ status: 'Construção' });
  dir = long.dir;
  assert.equal(novoCurto(dir, SHORT, stretchOf(long.palavras, FIRST_WORD, LAST_WORD)).created, true);
  video = folderOf(dir, SHORT);
  words = readJsonFile(path.join(video, 'transcricao', 'palavras.json'));
  seconds = readJsonFile(path.join(video, 'narracao', 'narracao.json')).duracaoSeg;
  starts = SHOTS.map((_, index) => words[index * WORDS_PER_SHOT].s);
  fs.mkdirSync(path.join(video, 'revisao', 'v01'), { recursive: true });
  for (const [asset, graph] of Object.entries(ASSET_GRAPHS)) {
    fs.mkdirSync(path.join(video, 'ativos'), { recursive: true });
    ffmpeg('-f', 'lavfi', '-i', graph, '-frames:v', '1', path.join(video, 'ativos', `${asset}.png`));
  }
  writePlano(video, planoNarrado({ duracao: seconds, palavras: words, cenas: shotsOf() }));
  python = path.join(root, 'python');
  fs.writeFileSync(python, `#!/bin/sh
stem=$(basename "$2" 2>/dev/null)
stem=\${stem%.*}
case "$1" in
  --version) echo "Python 3.12" ;;
  *transcrever-vosk.py)
    mkdir -p "$3"
    cp "${root}/heard/vosk-$stem.json" "$3/palavras.json"
    echo '{"palavras": 0}' ;;
  *transcrever.py)
    mkdir -p "$3"
    cp "${root}/heard/whisper-$stem.json" "$3/palavras.json"
    echo '{"palavras": 0}' ;;
esac
`);
  fs.chmodSync(python, 0o755);
});
after(() => {
  cleanup();
  if (root) fs.rmSync(root, { recursive: true, force: true });
});

function render(name, { timeline = null, audio = [], whisper = words, vosk = shifted(words, 0.04) } = {}) {
  const cuts = timeline ?? SHOTS.map((asset, index) => [asset, (starts[index + 1] ?? seconds) - starts[index]]);
  const relative = `revisao/v01/${name}.mp4`;
  const inputs = cuts.flatMap(([asset, length]) => ['-loop', '1', '-framerate', '30', '-t', String(length), '-i', path.join(video, 'ativos', `${asset}.png`)]);
  const scaled = cuts.map((_, index) => `[${index}:v]scale=1080:1920,setsar=1,format=yuv420p[v${index}]`).join(';');
  const joined = `${cuts.map((_, index) => `[v${index}]`).join('')}concat=n=${cuts.length}:v=1:a=0[v]`;
  ffmpeg(...inputs, '-i', path.join(video, 'narracao', 'narracao.wav'), '-filter_complex', `${scaled};${joined}`, '-map', '[v]', '-map', `${cuts.length}:a`,
    ...audio, '-c:v', 'libx264', '-preset', 'ultrafast', '-r', '30', '-c:a', 'aac', '-t', String(seconds), path.join(video, relative));
  wordsHeard(name, { whisper, vosk });
  return relative;
}

const prova = (relative) => run('prova', dir, PROJETO, SHORT, relative, tools.ffmpeg, tools.ffprobe, python, path.join(root, 'modelos')).out;
const byCheck = (out) => Object.fromEntries(out.checks.map((entry) => [entry.check, entry]));
const failed = (out) => out.checks.filter((entry) => entry.status === 'failed').map((entry) => entry.check);

test('the Prova runs on a Short: a vertical render that follows the Short\'s own words and shots passes every check', needsFfmpeg, () => {
  const out = prova(render('boa'));
  assert.equal(out.veredito, 'aprovado', JSON.stringify(out.problemas));
  assert.deepEqual(out.checks.map((entry) => [entry.check, entry.status]), [
    ['loudness', 'passed'], ['clipping', 'passed'], ['silence', 'passed'], ['frames', 'passed'], ['brightness', 'passed'], ['captions', 'passed'], ['speech', 'passed'], ['sync', 'passed'],
  ]);
  const { speech, sync } = byCheck(out);
  assert.deepEqual([speech.palavrasDoMaster, speech.palavrasDoRender, speech.taxaDeErro], [111, 111, 0]);
  assert.deepEqual(sync.insercoes.map(({ cena, status }) => [cena, status]), [[1, 'no-tempo'], [2, 'no-tempo'], [3, 'no-tempo'], [4, 'no-tempo']]);
  assert.deepEqual([out.medidas.render.largura, out.medidas.render.altura], [1080, 1920]);
});

test('the Pacote de provas of a Short is the Short\'s own, beside its render, and the long Vídeo gets none', needsFfmpeg, () => {
  const out = prova(render('pacote'));
  assert.equal(out.pacote, 'revisao/v01/prova/pacote.mp4/pacote.json');
  const pacote = readJsonFile(path.join(video, ...out.pacote.split('/')));
  assert.equal(pacote.render, 'revisao/v01/pacote.mp4');
  assert.equal(fs.existsSync(path.join(video, ...out.folhaDeContato.split('/'))), true);
  assert.equal(fs.existsSync(path.join(folderOf(dir, 'Pompeia'), 'revisao')), false);
});

test('a render that skips a sentence of the Short fails on speech, with the words and where the Short says them, not the long Narração', needsFfmpeg, () => {
  const from = 28;
  const to = 32;
  const out = prova(render('pulada', {
    audio: ['-af', `volume=enable='between(t,${words[from].s},${words[from].s + 2.4})':volume=0`],
    whisper: without(words, from, to),
    vosk: shifted(without(words, from, to), 0.04),
  }));
  assert.deepEqual(failed(out), ['speech']);
  assert.match(byCheck(out).speech.message, /^skips "palavra48 palavra49 palavra50 palavra51 palavra52" \(5 words, from 14\.05 s of the Narração\)$/);
});

test('a Short whose insert appears late against its word fails on sync, read against the Short\'s clock', needsFfmpeg, () => {
  const late = [['a', starts[1] - starts[0] + 1.2], ['b', starts[2] - starts[1] - 1.2], ['c', starts[3] - starts[2]], ['d', seconds - starts[3]]];
  const out = prova(render('atrasada', { timeline: late }));
  assert.deepEqual(failed(out), ['sync']);
  assert.deepEqual(byCheck(out).sync.insercoes.map(({ cena, status }) => [cena, status]), [[1, 'no-tempo'], [2, 'atrasada'], [3, 'no-tempo'], [4, 'no-tempo']]);
});

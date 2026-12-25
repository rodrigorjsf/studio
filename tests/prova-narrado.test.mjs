import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  PIPER_KIT_VOICE, PIPER_VOICE_REPORTED, cleanup, readKit, run, writeKit,
} from './support/narrado.mjs';
import {
  PROJETO, VIDEO, planoNarrado, videoPlanejando, wordsOf, writePlano,
} from './support/construcao.mjs';
import { toneSamples } from './support/narracao.mjs';
import { loggingFfmpeg } from './support/ffmpeg-log.mjs';
import {
  ffmpeg, needsFfmpeg, tools,
} from './support/tools.mjs';

const SECONDS = 12;
const SHOT_SECONDS = 3;
const SCRIPT = wordsOf(24);
const ASSET_GRAPHS = {
  a: 'testsrc2=s=1280x720', b: 'testsrc=s=1280x720', c: 'testsrc2=s=1280x720,negate', d: 'smptebars=s=1280x720',
};
const SHOTS = Object.keys(ASSET_GRAPHS);
const ON_TIME = SHOTS.map((asset) => [asset, SHOT_SECONDS]);

let root;
let dir;
let video;
let python;

const shotsOf = () => SHOTS.map((asset, index) => ({
  tipo: 'arquivo',
  inicio: index * SHOT_SECONDS,
  fim: (index + 1) * SHOT_SECONDS,
  visual: `fotografia ${asset}`,
  fonte: 'wikimedia-commons',
  busca: `busca ${asset}`,
  ativo: `ativos/${asset}.png`,
  gatilho: { indice: index * 6, palavra: SCRIPT[index * 6].w },
}));

const shifted = (words, seconds) => words.map((word) => ({ ...word, s: Math.round((word.s + seconds) * 1000) / 1000, e: Math.round((word.e + seconds) * 1000) / 1000 }));
const without = (words, from, to) => words.filter((_, index) => index < from || index > to);

function script(file, body) {
  fs.writeFileSync(file, `#!/bin/sh\n${body}\n`);
  fs.chmodSync(file, 0o755);
  return file;
}

function standIn(name, heardByEngine) {
  const folder = path.join(root, 'heard');
  fs.mkdirSync(folder, { recursive: true });
  for (const [engine, words] of Object.entries(heardByEngine)) fs.writeFileSync(path.join(folder, `${engine}-${name}.json`), JSON.stringify(words));
}

before(() => {
  if (needsFfmpeg.skip) return;
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio prova narrado '));
  ({ dir, video } = videoPlanejando({ duracao: SECONDS, palavras: SCRIPT, status: 'Construção' }));
  fs.mkdirSync(path.join(video, 'revisao', 'v01'), { recursive: true });
  for (const [asset, graph] of Object.entries(ASSET_GRAPHS)) {
    fs.mkdirSync(path.join(video, 'ativos'), { recursive: true });
    ffmpeg('-f', 'lavfi', '-i', graph, '-frames:v', '1', path.join(video, 'ativos', `${asset}.png`));
  }
  writePlano(video, planoNarrado({ duracao: SECONDS, palavras: SCRIPT, cenas: shotsOf() }));
  python = script(path.join(root, 'python'), `
stem=$(basename "$2" 2>/dev/null)
stem=\${stem%.*}
case "$1" in
  --version) echo "Python 3.12" ;;
  *transcrever-vosk.py)
    if [ -f "${root}/vosk-missing" ]; then echo "vosk is not installed" >&2; exit 3; fi
    mkdir -p "$3"
    cp "${root}/heard/vosk-$stem.json" "$3/palavras.json"
    echo '{"palavras": 0}' ;;
  *transcrever.py)
    mkdir -p "$3"
    cp "${root}/heard/whisper-$stem.json" "$3/palavras.json"
    echo '{"palavras": 0}' ;;
esac`);
});
after(() => {
  cleanup();
  if (root) fs.rmSync(root, { recursive: true, force: true });
});

function render(name, {
  timeline = ON_TIME, audio = [], picture = null, length = SECONDS, whisper = SCRIPT, vosk = shifted(SCRIPT, 0.04),
} = {}) {
  const relative = `revisao/v01/${name}.mp4`;
  const inputs = timeline.flatMap(([asset, seconds]) => ['-loop', '1', '-framerate', '30', '-t', String(seconds), '-i', path.join(video, 'ativos', `${asset}.png`)]);
  const joined = timeline.map((_, index) => `[${index}:v]scale=1280:720,setsar=1,format=yuv420p[v${index}]`).join(';');
  const joinedShots = `${timeline.map((_, index) => `[v${index}]`).join('')}concat=n=${timeline.length}:v=1:a=0`;
  const concat = picture ? `${joinedShots}[joined];[joined]${picture}[v]` : `${joinedShots}[v]`;
  ffmpeg(...inputs, '-i', path.join(video, 'narracao', 'narracao.wav'), '-filter_complex', `${joined};${concat}`, '-map', '[v]', '-map', `${timeline.length}:a`,
    ...audio, '-c:v', 'libx264', '-r', '30', '-c:a', 'aac', '-t', String(length), path.join(video, relative));
  standIn(name, { whisper, vosk });
  return relative;
}

const modelos = () => path.join(root, 'modelos');
const prova = (relative, { pythonPath = python, folder = dir, ffmpegPath = tools.ffmpeg } = {}) => run(
  'prova', folder, PROJETO, VIDEO, relative, ffmpegPath, tools.ffprobe, pythonPath, modelos()).out;
const byCheck = (out) => Object.fromEntries(out.checks.map((entry) => [entry.check, entry]));
const failed = (out) => out.checks.filter((entry) => entry.status === 'failed').map((entry) => entry.check);
const statusesOf = (out) => Object.fromEntries(out.checks.map((entry) => [entry.check, entry.status]));

test('a render that follows the script, the shot list and the Narração passes every check of the Prova', needsFfmpeg, () => {
  const out = prova(render('boa'));
  assert.equal(out.veredito, 'aprovado', JSON.stringify(out.problemas));
  assert.equal(out.passed, true);
  assert.deepEqual(out.checks.map((entry) => [entry.check, entry.status]), [
    ['loudness', 'passed'], ['clipping', 'passed'], ['silence', 'passed'], ['frames', 'passed'], ['brightness', 'passed'], ['captions', 'passed'], ['speech', 'passed'], ['sync', 'passed'],
  ]);
  assert.deepEqual([out.problemas, out.inconclusivos], [[], []]);
  const { speech, sync } = byCheck(out);
  assert.deepEqual([speech.palavrasDoMaster, speech.palavrasDoRender, speech.taxaDeErro], [24, 24, 0]);
  assert.equal(sync.instrumento, 'vosk');
  assert.deepEqual(sync.insercoes.map(({ cena, status }) => [cena, status]), [[1, 'no-tempo'], [2, 'no-tempo'], [3, 'no-tempo'], [4, 'no-tempo']]);
});

test('a Narração locked with the retired Piper voice leaves estado free of errors and its render is proved exactly as before', needsFfmpeg, () => {
  const relative = render('feita-com-piper');
  const before = prova(relative);
  const lockFile = path.join(video, 'narracao', 'narracao.json');
  const audioFile = path.join(video, 'narracao', 'narracao.wav');
  const audioBefore = fs.readFileSync(audioFile);
  fs.writeFileSync(lockFile, `${JSON.stringify({ ...JSON.parse(fs.readFileSync(lockFile, 'utf8')), voz: PIPER_KIT_VOICE }, null, 2)}\n`);
  const kit = readKit(dir, PROJETO);
  kit.canal.voz = PIPER_KIT_VOICE;
  writeKit(dir, PROJETO, kit);

  const state = run('estado', dir).out;

  assert.deepEqual(state.errors, []);
  assert.deepEqual(state.projetos[0].vozAposentada, PIPER_VOICE_REPORTED);
  assert.deepEqual(state.projetos[0].videos.map((entry) => entry.status), ['Construção']);
  assert.deepEqual(fs.readFileSync(audioFile), audioBefore);
  assert.deepEqual(prova(relative), before);
  assert.equal(before.veredito, 'aprovado', JSON.stringify(before.problemas));
});

test('a byte-identical file under another name in the same folder is proved on its own 16 kHz copy, so its sync verdict is its own', needsFfmpeg, () => {
  const original = render('gemea');
  const twin = 'revisao/v01/gemea-atrasada.mp4';
  fs.copyFileSync(path.join(video, ...original.split('/')), path.join(video, ...twin.split('/')));
  standIn('gemea-atrasada', { whisper: SCRIPT, vosk: shifted(SCRIPT, 1.2) });
  const first = prova(original);
  const second = prova(twin);
  assert.deepEqual(failed(first), []);
  assert.deepEqual(failed(second), ['sync']);
  assert.ok(byCheck(second).sync.insercoes.every(({ status, relogio }) => status === 'relogio-desviado' && relogio === 1.2), JSON.stringify(byCheck(second).sync.insercoes));
  for (const name of ['gemea', 'gemea-atrasada']) {
    assert.equal(fs.existsSync(path.join(video, 'revisao', 'v01', 'medidas', `${name}.mp4`, `${name}.wav`)), true);
  }
});

test('a render that skips a sentence of the approved script fails on speech, naming the words and where the Narração says them', needsFfmpeg, () => {
  const out = prova(render('pulada', {
    audio: ['-af', "volume=enable='between(t,3,5.4)':volume=0"],
    whisper: without(SCRIPT, 6, 10),
    vosk: shifted(without(SCRIPT, 6, 10), 0.04),
  }));
  assert.deepEqual(failed(out), ['speech']);
  const { speech } = byCheck(out);
  assert.match(speech.message, /^skips "palavra6 palavra7 palavra8 palavra9 palavra10" \(5 words, from 3 s of the Narração\)$/);
  assert.deepEqual(speech.omitidas, [{ texto: 'palavra6 palavra7 palavra8 palavra9 palavra10', palavras: 5, inicio: 3 }]);
  assert.equal(speech.palavrasDoMaster, 24);
});

test('a sentence the speech model alone does not hear, which the second instrument hears where the Narração says it, is not a skip', needsFfmpeg, () => {
  const out = prova(render('surda', {
    whisper: without(SCRIPT, 6, 10),
    vosk: shifted(SCRIPT, 0.04),
  }));
  assert.equal(out.veredito, 'aprovado', JSON.stringify(out.problemas));
  const { speech } = byCheck(out);
  assert.equal(speech.status, 'passed');
  assert.deepEqual(speech.omitidas, []);
  assert.deepEqual(speech.ouvidasPeloSegundoInstrumento, [{ texto: 'palavra6 palavra7 palavra8 palavra9 palavra10', palavras: 5, inicio: 3 }]);
});

test('a skipped sentence the second instrument hears somewhere else in the render is still a skip', needsFfmpeg, () => {
  const out = prova(render('fora-do-lugar', {
    audio: ['-af', "volume=enable='between(t,3,5.4)':volume=0"],
    whisper: without(SCRIPT, 6, 10),
    vosk: [...without(SCRIPT, 6, 10), ...shifted(SCRIPT.slice(6, 11), 8)].sort((left, right) => left.s - right.s),
  }));
  assert.ok(failed(out).includes('speech'), JSON.stringify(out.checks));
  assert.deepEqual(byCheck(out).speech.omitidas, [{ texto: 'palavra6 palavra7 palavra8 palavra9 palavra10', palavras: 5, inicio: 3 }]);
});

test('a render that shows the picture of another shot where a shot should be fails on frames, naming the shot and the image it shows', needsFfmpeg, () => {
  const out = prova(render('sem-plano', { timeline: [['a', 3], ['a', 3], ['c', 3], ['d', 3]] }));
  assert.deepEqual(failed(out), ['frames']);
  assert.match(byCheck(out).frames.message, /^scene 2 \(fotografia b, at 4\.5 s\) shows the picture of scene 1 \(ativos\/a\.png\), not its own \(ativos\/b\.png\)$/);
  assert.equal(byCheck(out).sync.status, 'inconclusive');
  assert.match(byCheck(out).sync.message, /scene 2 .* no change of picture/);
});

test('the picture of a collage lies beside others on a table, so its frame is not held against its file', needsFfmpeg, () => {
  const file = path.join(video, 'plano.json');
  const original = fs.readFileSync(file, 'utf8');
  const plano = JSON.parse(original);
  plano.cenas[1] = { ...plano.cenas[1], tratamento: 'colagem' };
  fs.writeFileSync(file, JSON.stringify(plano));
  try {
    assert.ok(!failed(prova(render('colagem', { timeline: [['a', 3], ['a', 3], ['c', 3], ['d', 3]] }))).includes('frames'));
  } finally {
    fs.writeFileSync(file, original);
  }
});

test('a render that loses a shot to black fails on frames, and one that ends before the last shot fails on the shot it never reaches', needsFfmpeg, () => {
  const dark = prova(render('escura', { picture: "drawbox=c=black:t=fill:enable='between(t,6,9)'" }));
  assert.ok(failed(dark).includes('frames'));
  assert.match(byCheck(dark).frames.message, /^scene 3 \(fotografia c, at 7\.5 s\) is a blank frame$/);
  const ended = prova(render('cortada', { length: 8 }));
  assert.ok(failed(ended).includes('frames'));
  assert.match(byCheck(ended).frames.message, /scene 4 \(fotografia d, at 10\.5 s\) is after the render ends/);
});

function dissolved(name, { late = 0 } = {}) {
  const relative = `revisao/v01/${name}.mp4`;
  const fade = 1;
  const lengths = SHOTS.map((_, index) => SHOT_SECONDS + (index < SHOTS.length - 1 ? fade : 0) + (index === 0 ? late : 0));
  const inputs = SHOTS.flatMap((asset, index) => ['-loop', '1', '-framerate', '30', '-t', String(lengths[index]), '-i', path.join(video, 'ativos', `${asset}.png`)]);
  const scaled = SHOTS.map((_, index) => `[${index}:v]scale=1280:720,setsar=1,format=yuv420p[v${index}]`).join(';');
  const fades = SHOTS.slice(1).map((_, index) => {
    const from = index === 0 ? '[v0]' : `[x${index}]`;
    const offset = (index + 1) * SHOT_SECONDS + (index === 0 ? late : 0);
    return `${from}[v${index + 1}]xfade=transition=fade:duration=${fade}:offset=${offset}[x${index + 1}]`;
  }).join(';');
  ffmpeg(...inputs, '-i', path.join(video, 'narracao', 'narracao.wav'), '-filter_complex', `${scaled};${fades}`, '-map', `[x${SHOTS.length - 1}]`, '-map', `${SHOTS.length}:a`,
    '-c:v', 'libx264', '-r', '30', '-c:a', 'aac', '-t', String(SECONDS), path.join(video, relative));
  standIn(name, { whisper: SCRIPT, vosk: shifted(SCRIPT, 0.04) });
  return relative;
}

function withKitTransition(transicao, check, entradaMs = 1000) {
  const kit = path.join(dir, 'projetos', PROJETO, 'kit.json');
  const original = fs.readFileSync(kit, 'utf8');
  const changed = JSON.parse(original);
  changed.movimento = { ...changed.movimento, transicao, entradaMs };
  fs.writeFileSync(kit, JSON.stringify(changed));
  try {
    return check();
  } finally {
    fs.writeFileSync(kit, original);
  }
}

test('a Kit that dissolves its shots is measured on sync where each dissolve starts, and a late dissolve fails', needsFfmpeg, () => {
  const onTime = dissolved('fusao');
  const late = dissolved('fusao-atrasada', { late: 1 });
  withKitTransition('fusão', () => {
    const out = prova(onTime);
    assert.equal(byCheck(out).sync.status, 'passed', JSON.stringify(byCheck(out).sync));
    assert.equal(byCheck(out).frames.status, 'passed', JSON.stringify(byCheck(out).frames));
    const { sync } = byCheck(prova(late));
    assert.deepEqual(sync.insercoes.map(({ cena, status }) => [cena, status]), [[1, 'no-tempo'], [2, 'atrasada'], [3, 'no-tempo'], [4, 'no-tempo']]);
  });
});

// The template's dissolve is eased: the next shot shows little in its first frames and most of it
// at the end, while the shot under it keeps drifting. Each dissolve starts on its word.
function easedDissolves(name) {
  const relative = `revisao/v01/${name}.mp4`;
  const fade = 0.5;
  const lengths = SHOTS.map((_, index) => SHOT_SECONDS + (index < SHOTS.length - 1 ? fade : 0));
  const inputs = SHOTS.flatMap((asset, index) => ['-loop', '1', '-framerate', '30', '-t', String(lengths[index]), '-i', path.join(video, 'ativos', `${asset}.png`)]);
  const scaled = SHOTS.map((_, index) => `[${index}:v]scale=1280:720,setsar=1,format=yuv420p,scroll=h=0.0006${index > 0 ? ',fade=t=in:st=0:d=0.8:color=white' : ''}[v${index}]`).join(';');
  const fades = SHOTS.slice(1).map((_, index) => {
    const from = index === 0 ? '[v0]' : `[x${index}]`;
    const offset = (index + 1) * SHOT_SECONDS;
    return `${from}[v${index + 1}]xfade=transition=custom:expr='A*P*P*(3-2*P)+B*(1-P*P*(3-2*P))':duration=${fade}:offset=${offset}[x${index + 1}]`;
  }).join(';');
  ffmpeg(...inputs, '-i', path.join(video, 'narracao', 'narracao.wav'), '-filter_complex', `${scaled};${fades}`, '-map', `[x${SHOTS.length - 1}]`, '-map', `${SHOTS.length}:a`,
    '-c:v', 'libx264', '-r', '30', '-c:a', 'aac', '-t', String(SECONDS), path.join(video, relative));
  standIn(name, { whisper: SCRIPT, vosk: shifted(SCRIPT, 0.04) });
  return relative;
}

test('an eased dissolve over a drifting shot is measured from its first changed frame, so a dissolve that starts on its word is on time', needsFfmpeg, () => {
  const relative = easedDissolves('fusao-suave');
  withKitTransition('fusão', () => {
    const { sync } = byCheck(prova(relative));
    assert.deepEqual(sync.insercoes.map(({ cena, status }) => [cena, status]), [[1, 'no-tempo'], [2, 'no-tempo'], [3, 'no-tempo'], [4, 'no-tempo']], JSON.stringify(sync.insercoes));
  }, 500);
});

// Shot a fades to black over its last 0.4 s and shot b comes out of black over its first 0.4 s,
// as the template draws a shot whose framing says it arrives out of black.
function outOfBlack(name) {
  const relative = `revisao/v01/${name}.mp4`;
  const fade = 0.4;
  const inputs = SHOTS.flatMap((asset) => ['-loop', '1', '-framerate', '30', '-t', String(SHOT_SECONDS), '-i', path.join(video, 'ativos', `${asset}.png`)]);
  const graded = SHOTS.map((_, index) => {
    const fades = [index > 0 ? `fade=t=in:st=0:d=${fade}` : null, index < SHOTS.length - 1 ? `fade=t=out:st=${SHOT_SECONDS - fade}:d=${fade}` : null].filter(Boolean);
    return `[${index}:v]scale=1280:720,setsar=1,format=yuv420p,${fades.join(',')}[v${index}]`;
  }).join(';');
  const joined = `${SHOTS.map((_, index) => `[v${index}]`).join('')}concat=n=${SHOTS.length}:v=1:a=0[v]`;
  ffmpeg(...inputs, '-i', path.join(video, 'narracao', 'narracao.wav'), '-filter_complex', `${graded};${joined}`, '-map', '[v]', '-map', `${SHOTS.length}:a`,
    '-c:v', 'libx264', '-r', '30', '-c:a', 'aac', '-t', String(SECONDS), path.join(video, relative));
  standIn(name, { whisper: SCRIPT, vosk: shifted(SCRIPT, 0.04) });
  return relative;
}

function withFraming(framing, check) {
  const file = path.join(video, 'construcao', 'enquadramento.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(framing));
  try {
    return check();
  } finally {
    fs.rmSync(file, { force: true });
  }
}

test('a shot the framing file brings out of black is measured on its own arrival, and its fade to black before the word is on time', needsFfmpeg, () => {
  const relative = outOfBlack('saindo-do-preto');
  withKitTransition('corte seco e fusão lenta', () => {
    const asDissolves = byCheck(prova(relative)).sync;
    assert.ok(asDissolves.insercoes.some(({ status }) => status === 'adiantada'), `read as one-second dissolves, the fades to black look early: ${JSON.stringify(asDissolves.insercoes)}`);
    withFraming({ cenas: { 2: { entrada: 'preto' }, 3: { clima: 'tensao' }, 4: { entrada: 'preto' } } }, () => {
      const { sync } = byCheck(prova(relative));
      assert.deepEqual(sync.insercoes.map(({ cena, status }) => [cena, status]), [[1, 'no-tempo'], [2, 'no-tempo'], [3, 'no-tempo'], [4, 'no-tempo']], JSON.stringify(sync.insercoes));
    });
  });
});

test('a shot the framing file shows whole on a dark Kit background is held against its own picture, not a mostly dark one', needsFfmpeg, () => {
  const fundo = '#05080F';
  const dark = videoPlanejando({
    duracao: SECONDS, palavras: SCRIPT, status: 'Construção', kit: { cores: { fundo, primaria: '#E8EEF6', destaque: '#E0522D', texto: '#E8EEF6' } },
  });
  const ativos = path.join(dark.video, 'ativos');
  fs.mkdirSync(ativos, { recursive: true });
  fs.mkdirSync(path.join(dark.video, 'revisao', 'v01'), { recursive: true });
  const graphs = {
    noite: 'color=c=black:s=1280x720,drawbox=x=560:y=280:w=160:h=160:c=0x203040:t=fill',
    figura: 'color=c=0xC8C8C8:s=360x720,drawgrid=w=40:h=40:t=2:c=0x606060',
    marte: 'testsrc2=s=1280x720',
    sonda: 'smptebars=s=1280x720',
  };
  for (const [name, graph] of Object.entries(graphs)) ffmpeg('-f', 'lavfi', '-i', graph, '-frames:v', '1', path.join(ativos, `${name}.png`));
  const names = Object.keys(graphs);
  writePlano(dark.video, planoNarrado({
    duracao: SECONDS,
    palavras: SCRIPT,
    cenas: names.map((name, index) => ({ ...shotsOf()[index], visual: name, ativo: `ativos/${name}.png` })),
  }));
  fs.mkdirSync(path.join(dark.video, 'construcao'), { recursive: true });
  const frameWith = (figura) => fs.writeFileSync(path.join(dark.video, 'construcao', 'enquadramento.json'), JSON.stringify({ cenas: { 2: { modo: 'inteiro', ...figura }, 3: { modo: 'inteiro', escala: 0.5 } } }));
  frameWith({});
  ffmpeg('-f', 'lavfi', '-i', `color=c=0x${fundo.slice(1)}:s=1280x720`, '-i', path.join(ativos, 'figura.png'), '-filter_complex', '[0:v][1:v]overlay=(W-w)/2:0', '-frames:v', '1', path.join(ativos, 'figura-no-quadro.png'));
  ffmpeg('-i', path.join(ativos, 'marte.png'), '-vf', `scale=640:360,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0x${fundo.slice(1)}`, '-frames:v', '1', path.join(ativos, 'marte-no-quadro.png'));
  const relative = 'revisao/v01/inteira.mp4';
  const timeline = ['noite', 'figura-no-quadro', 'marte-no-quadro', 'sonda'];
  const inputs = timeline.flatMap((name) => ['-loop', '1', '-framerate', '30', '-t', String(SHOT_SECONDS), '-i', path.join(ativos, `${name}.png`)]);
  const scaled = timeline.map((_, index) => `[${index}:v]scale=1280:720,setsar=1,format=yuv420p[v${index}]`).join(';');
  ffmpeg(...inputs, '-i', path.join(dark.video, 'narracao', 'narracao.wav'), '-filter_complex', `${scaled};${timeline.map((_, index) => `[v${index}]`).join('')}concat=n=4:v=1:a=0[v]`,
    '-map', '[v]', '-map', '4:a', '-c:v', 'libx264', '-r', '30', '-c:a', 'aac', '-t', String(SECONDS), path.join(dark.video, relative));
  standIn('inteira', { whisper: SCRIPT, vosk: shifted(SCRIPT, 0.04) });
  const { frames, brightness } = byCheck(prova(relative, { folder: dark.dir }));
  assert.equal(frames.status, 'passed', frames.message);
  assert.ok(frames.quadros[1].brilho > 120, `the bars beside the whole picture were measured with it: ${frames.quadros[1].brilho}`);
  assert.deepEqual([brightness.status, brightness.escuras], ['failed', [1]], brightness.message);

  frameWith({ fundo: 'desfocado' });
  const blurred = 'revisao/v01/desfocada.mp4';
  ffmpeg('-i', path.join(dark.video, relative), '-vf', "drawbox=x=0:w=460:h=ih:c=0x404040:t=fill,drawbox=x=820:w=460:h=ih:c=0x404040:t=fill", '-c:v', 'libx264', '-c:a', 'copy', path.join(dark.video, blurred));
  standIn('desfocada', { whisper: SCRIPT, vosk: shifted(SCRIPT, 0.04) });
  const beside = byCheck(prova(blurred, { folder: dark.dir })).frames.quadros[1].brilho;
  assert.ok(Math.abs(beside - frames.quadros[1].brilho) <= 3, `the blurred copy beside the whole picture was measured with it: ${beside} against ${frames.quadros[1].brilho}`);

  frameWith({ area: 'livre' });
  const { tamanho } = readKit(dark.dir, PROJETO).legendas;
  const freeUntil = Math.round(720 * (1 - 0.22 - 0.06) - (tamanho / 1080) * 720 * 2.4);
  const freeFrom = Math.round(720 * 0.06);
  const above = 'revisao/v01/livre.mp4';
  ffmpeg('-i', path.join(dark.video, relative), '-i', path.join(ativos, 'figura.png'), '-filter_complex',
    `[0:v]drawbox=x=0:y=0:w=iw:h=ih:c=0x${fundo.slice(1)}:t=fill:enable='between(t,${SHOT_SECONDS},${2 * SHOT_SECONDS})'[plain];[1:v]scale=-2:${freeUntil - freeFrom}[figure];[plain][figure]overlay=(W-w)/2:${freeFrom}:enable='between(t,${SHOT_SECONDS},${2 * SHOT_SECONDS})'[v]`,
    '-map', '[v]', '-map', '0:a', '-c:v', 'libx264', '-c:a', 'copy', path.join(dark.video, above));
  standIn('livre', { whisper: SCRIPT, vosk: shifted(SCRIPT, 0.04) });
  const free = byCheck(prova(above, { folder: dark.dir })).frames;
  assert.equal(free.status, 'passed', free.message);
  assert.ok(Math.abs(free.quadros[1].brilho - frames.quadros[1].brilho) <= 4, `a picture kept above the captions was measured where it is not: ${free.quadros[1].brilho} against ${frames.quadros[1].brilho}`);
});

test('a render graded with the framing file\'s dark tom is held against references graded the same way, so no shot is mistaken for another', needsFfmpeg, () => {
  const fundo = '#0A0C10';
  const destaque = '#3A5A8C';
  const tom = { brilho: 0.4, saturacao: 0.6, azul: 0.35 };
  const graded = videoPlanejando({
    duracao: SECONDS, palavras: SCRIPT, status: 'Construção', kit: { cores: { fundo, primaria: '#E8EEF6', destaque, texto: '#E8EEF6' } },
  });
  const ativos = path.join(graded.video, 'ativos');
  fs.mkdirSync(ativos, { recursive: true });
  fs.mkdirSync(path.join(graded.video, 'revisao', 'v01'), { recursive: true });
  const graphs = {
    rua: 'gradients=s=1280x720:c0=0xC0C8D0:c1=0x8890A0:x0=0:y0=0:x1=1280:y1=720,drawbox=x=100:y=420:w=1080:h=120:c=0xE0E0E0:t=fill',
    sala: 'color=c=0x5A4A3A:s=1280x720,drawbox=x=780:y=120:w=360:h=480:c=0x202020:t=fill',
    capsula: 'color=c=0x30343A:s=1280x720,drawbox=x=520:y=240:w=240:h=240:c=0xA0A8B0:t=fill',
    noite: 'color=c=0x0C0E14:s=1280x720,drawbox=x=760:y=60:w=360:h=300:c=0x8898B0:t=fill',
  };
  for (const [name, graph] of Object.entries(graphs)) ffmpeg('-f', 'lavfi', '-i', graph, '-frames:v', '1', path.join(ativos, `${name}.png`));
  const names = Object.keys(graphs);
  writePlano(graded.video, planoNarrado({
    duracao: SECONDS,
    palavras: SCRIPT,
    cenas: names.map((name, index) => ({ ...shotsOf()[index], visual: name, ativo: `ativos/${name}.png` })),
  }));
  fs.mkdirSync(path.join(graded.video, 'construcao'), { recursive: true });
  fs.writeFileSync(path.join(graded.video, 'construcao', 'enquadramento.json'), JSON.stringify({ tom }));
  const s = tom.saturacao;
  const b = tom.brilho;
  const matrix = [
    [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s],
    [0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s],
    [0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s],
  ];
  const mixer = ['r', 'g', 'b'].flatMap((out, row) => ['r', 'g', 'b'].map((from, column) => `${out}${from}=${(matrix[row][column] * b).toFixed(4)}`)).join(':');
  const relative = 'revisao/v01/sombria.mp4';
  const inputs = names.flatMap((name) => ['-loop', '1', '-framerate', '30', '-t', String(SHOT_SECONDS), '-i', path.join(ativos, `${name}.png`)]);
  const shots = names.map((_, index) => `[${index}:v]scale=1280:720,setsar=1,format=rgb24,colorchannelmixer=${mixer}[p${index}]`).join(';');
  // The template's grade over the picture: the accent multiplied at `azul`, then a vignette
  // (ellipse at 50% 45%, clear to 55%, 0x99 at the corner) and a bottom scrim (clear to 45%,
  // 0xB3 at the bottom) in the Kit's background colour.
  const farthest = Math.hypot(1, 0.55 / 0.45);
  const vignette = `0.6*clip((hypot((X-0.5*W)/(0.5*W)\\,(Y-0.45*H)/(0.45*H))/${farthest.toFixed(5)}-0.55)/0.45\\,0\\,1)`;
  const scrim = `0.702*clip((Y/H-0.45)/0.55\\,0\\,1)`;
  const shade = `color=c=0x${fundo.slice(1)}:s=1280x720:r=30:d=${SECONDS},format=rgba,geq=r='r(X\\,Y)':g='g(X\\,Y)':b='b(X\\,Y)':a='255*(1-(1-${vignette})*(1-${scrim}))'[shade]`;
  const grade = `color=c=0x${destaque.slice(1)}:s=1280x720:r=30:d=${SECONDS},format=rgb24[tint];[joined][tint]blend=all_mode=multiply:all_opacity=${tom.azul}[tinted];${shade};[tinted][shade]overlay=format=auto,format=yuv420p[v]`;
  ffmpeg(...inputs, '-i', path.join(graded.video, 'narracao', 'narracao.wav'), '-filter_complex', `${shots};${names.map((_, index) => `[p${index}]`).join('')}concat=n=4:v=1:a=0[joined];${grade}`,
    '-map', '[v]', '-map', '4:a', '-c:v', 'libx264', '-r', '30', '-c:a', 'aac', '-t', String(SECONDS), path.join(graded.video, relative));
  standIn('sombria', { whisper: SCRIPT, vosk: shifted(SCRIPT, 0.04) });

  const { frames, brightness, captions } = byCheck(prova(relative, { folder: graded.dir }));

  assert.equal(frames.status, 'passed', frames.message);
  assert.equal(captions.status, 'passed', 'an outline is readable over any picture');
  assert.equal(brightness.status, 'failed');
  assert.ok(brightness.media < 65, `${brightness.media}`);
  assert.match(brightness.message, /^the pictures average a brightness of \d+ of 255, under the 65 a viewer needs \(aim for 90 to 130\); too dark to read, under 40 of 255 and not marked "sombrio": scene /);
  assert.ok(frames.quadros.every(({ brilho }) => brilho > 0 && brilho < 90), JSON.stringify(frames.quadros.map(({ brilho }) => brilho)));

  const kit = readKit(graded.dir, PROJETO);
  kit.canal.visual.tom = 'sombrio';
  writeKit(graded.dir, PROJETO, kit);
  kit.legendas = { ...kit.legendas, contorno: null, destaque: '#B3261E' };
  writeKit(graded.dir, PROJETO, kit);
  const asked = byCheck(prova(relative, { folder: graded.dir }));
  assert.equal(asked.brightness.status, 'passed', 'a channel that asks for the dark look keeps it');
  assert.equal(asked.captions.status, 'inconclusive', 'low contrast is for a person to look at and never refuses the render');
  assert.match(asked.captions.message, /^the captions have less than 3:1 contrast with the picture behind them, and the Kit draws no outline \(legendas\.contorno\): scene 1 \(destaque #B3261E [12](\.\d)?:1\), scene 2 /);
});

test('a render whose insert appears late against its word fails on sync, naming the insert, the word and how late', needsFfmpeg, () => {
  const out = prova(render('atrasada', { timeline: [['a', 4], ['b', 2], ['c', 3], ['d', 3]] }));
  assert.deepEqual(failed(out), ['sync']);
  const { sync } = byCheck(out);
  assert.match(sync.message, /^scene 2 \("palavra6"\) appears at 4(\.0\d*)? s, 1(\.0\d*)? s after the word starts \(3 s\): an insert starts at most 0\.3 s after its word ends \(3\.4 s\)$/);
  assert.deepEqual(sync.insercoes.map(({ cena, status }) => [cena, status]), [[1, 'no-tempo'], [2, 'atrasada'], [3, 'no-tempo'], [4, 'no-tempo']]);
});

test('an insert that appears before its word is said fails on sync too', needsFfmpeg, () => {
  const out = prova(render('adiantada', { timeline: [['a', 2], ['b', 4], ['c', 3], ['d', 3]] }));
  assert.deepEqual(failed(out), ['sync']);
  assert.match(byCheck(out).sync.message, /^scene 2 \("palavra6"\) appears at 2(\.0\d*)? s, 1(\.0\d*)? s before the word is said \(3 s\)$/);
});

test('a render whose voice runs late against the Narração fails on sync with the clock the second instrument heard', needsFfmpeg, () => {
  const out = prova(render('voz-atrasada', { audio: ['-af', 'adelay=1200|1200'], vosk: shifted(SCRIPT, 1.2) }));
  assert.deepEqual(failed(out), ['sync']);
  const { sync } = byCheck(out);
  assert.match(sync.message, /^scene 1 \("palavra0"\): the render's audio says the words around it 1\.2 s later than the Narração's timings \(0\.5 s at most\); scene 2/);
  assert.ok(sync.insercoes.every(({ status, relogio }) => status === 'relogio-desviado' && relogio === 1.2), JSON.stringify(sync.insercoes));
});

test('a voice that the container starts late fails on sync although the decoded audio is on time, as a player would play it', needsFfmpeg, () => {
  const faithful = render('base-do-contêiner');
  const relative = 'revisao/v01/voz-no-contêiner.mp4';
  const source = path.join(video, faithful);
  ffmpeg('-i', source, '-itsoffset', '1.2', '-i', source, '-map', '0:v', '-map', '1:a', '-c', 'copy', path.join(video, relative));
  standIn('voz-no-contêiner', { whisper: SCRIPT, vosk: shifted(SCRIPT, 0.04) });
  const out = prova(relative);
  assert.deepEqual(failed(out), ['sync']);
  const { insercoes } = byCheck(out).sync;
  assert.ok(insercoes.every(({ status, relogio }) => status === 'relogio-desviado' && relogio > 1.1 && relogio < 1.3), JSON.stringify(insercoes));
});

test('a sync check that cannot hear the second instrument or any word around an insert is inconclusive, never passed', needsFfmpeg, () => {
  const heard = render('sem-vosk');
  fs.writeFileSync(path.join(root, 'vosk-missing'), '');
  const noModel = prova(heard);
  fs.rmSync(path.join(root, 'vosk-missing'));
  assert.equal(byCheck(noModel).sync.status, 'inconclusive');
  assert.match(byCheck(noModel).sync.message, /speech-model-missing.*vosk is not installed/);
  assert.equal(noModel.veredito, 'inconclusivo');
  assert.equal(noModel.passed, false);

  const noPython = prova(heard, { pythonPath: '' });
  assert.equal(byCheck(noPython).sync.status, 'inconclusive');
  assert.match(byCheck(noPython).sync.message, /Python/);

  const deaf = prova(render('surda', { vosk: [] }));
  assert.equal(byCheck(deaf).sync.status, 'inconclusive');
  assert.match(byCheck(deaf).sync.message, /scene 1 \("palavra0"\): no word around it was heard by both instruments/);
  assert.deepEqual(failed(deaf), []);
});

test('the sync check is inconclusive in a language the second instrument has no model for, and without ffmpeg', needsFfmpeg, () => {
  const heard = render('outra-lingua');
  const kit = path.join(dir, 'projetos', PROJETO, 'kit.json');
  const original = fs.readFileSync(kit, 'utf8');
  const english = JSON.parse(original);
  english.canal.idioma = 'en-US';
  fs.writeFileSync(kit, JSON.stringify(english));
  const out = prova(heard);
  fs.writeFileSync(kit, original);
  assert.equal(byCheck(out).sync.status, 'inconclusive');
  assert.match(byCheck(out).sync.message, /Portuguese/);
  assert.equal(byCheck(out).speech.status, 'passed');

  const noFfmpeg = prova(heard, { ffmpegPath: '' });
  assert.equal(statusesOf(noFfmpeg).sync, 'inconclusive');
});

const qc = (relative, ffmpegPath = tools.ffmpeg) => run('qc', dir, PROJETO, VIDEO, relative, ffmpegPath, tools.ffprobe).out;
const MIXED_ARRIVALS = { cenas: { 2: { entrada: 'preto' } } };
const renderAlone = (name) => render(name, { audio: ['-metadata', `comment=${name}`] });
const insertStatuses = (out) => byCheck(out).sync.insercoes.map(({ cena, status }) => [cena, status]);

test('qc and then prova read a Narrado render\'s picture once and its audio once, though the sync check needs hard cuts and a gradual arrival', needsFfmpeg, () => {
  const relative = renderAlone('uma-leitura');
  const file = path.join(video, ...relative.split('/'));
  const stand = loggingFfmpeg(root);
  const out = withFraming(MIXED_ARRIVALS, () => {
    qc(relative, stand.program);
    return prova(relative, { ffmpegPath: stand.program });
  });
  assert.deepEqual(stand.decodesOf(file), { picture: 1, audio: 1 });
  assert.deepEqual(insertStatuses(out).filter(([cena]) => cena > 2), [[3, 'no-tempo'], [4, 'no-tempo']], JSON.stringify(byCheck(out).sync.insercoes));
});

test('prova alone on a Narrado render reads its picture once, and the same prova again reads nothing', needsFfmpeg, () => {
  const relative = renderAlone('so-a-prova');
  const file = path.join(video, ...relative.split('/'));
  const stand = loggingFfmpeg(root);
  const first = withFraming(MIXED_ARRIVALS, () => prova(relative, { ffmpegPath: stand.program }));
  assert.deepEqual(stand.decodesOf(file), { picture: 1, audio: 1 });
  stand.forget();
  const second = withFraming(MIXED_ARRIVALS, () => prova(relative, { ffmpegPath: stand.program }));
  assert.deepEqual(stand.decodesOf(file), { picture: 0, audio: 0 });
  assert.deepEqual(insertStatuses(second), insertStatuses(first));
});

test('a byte-identical copy of a proved Narrado render is proved without reading its picture or its audio, and keeps the sync verdict', needsFfmpeg, () => {
  const original = renderAlone('gemea-lida');
  const twin = 'revisao/v01/gemea-copiada.mp4';
  fs.copyFileSync(path.join(video, ...original.split('/')), path.join(video, ...twin.split('/')));
  standIn('gemea-copiada', { whisper: SCRIPT, vosk: shifted(SCRIPT, 0.04) });
  const stand = loggingFfmpeg(root);
  const [first, second] = withFraming(MIXED_ARRIVALS, () => [
    prova(original, { ffmpegPath: stand.program }),
    prova(twin, { ffmpegPath: stand.program }),
  ]);
  assert.deepEqual(stand.decodesOf(path.join(video, ...twin.split('/'))), { picture: 0, audio: 0 });
  assert.deepEqual(insertStatuses(second), insertStatuses(first));
});

test('a Narrado render measured before the changes of picture were kept, or whose kept gray frames were deleted, is measured again by prova', needsFfmpeg, () => {
  const relative = renderAlone('medida-antiga');
  const file = path.join(video, ...relative.split('/'));
  const kept = path.join(path.dirname(file), 'medidas', path.basename(file));
  const stand = loggingFfmpeg(root);
  const first = prova(relative, { ffmpegPath: stand.program });
  assert.deepEqual(stand.decodesOf(file), { picture: 1, audio: 1 });

  const record = JSON.parse(fs.readFileSync(path.join(kept, 'medidas.json'), 'utf8'));
  delete record.picture.cortes;
  fs.writeFileSync(path.join(kept, 'medidas.json'), JSON.stringify(record));
  stand.forget();
  assert.deepEqual(insertStatuses(prova(relative, { ffmpegPath: stand.program })), insertStatuses(first));
  assert.deepEqual(stand.decodesOf(file), { picture: 1, audio: 1 });

  const grayFrames = fs.readdirSync(kept).filter((name) => name.endsWith('.gz'));
  assert.equal(grayFrames.length, 1, fs.readdirSync(kept).join(', '));
  fs.rmSync(path.join(kept, grayFrames[0]));
  stand.forget();
  assert.deepEqual(insertStatuses(prova(relative, { ffmpegPath: stand.program })), insertStatuses(first));
  assert.deepEqual(stand.decodesOf(file), { picture: 1, audio: 1 });
});

test('a Narrado Vídeo whose Plano has no insert on a word leaves the sync check inconclusive', needsFfmpeg, () => {
  const bare = videoPlanejando({ duracao: SECONDS, palavras: SCRIPT, status: 'Construção' });
  fs.mkdirSync(path.join(bare.video, 'revisao', 'v01'), { recursive: true });
  const relative = 'revisao/v01/sem-plano.mp4';
  ffmpeg('-f', 'lavfi', '-i', `testsrc2=s=1280x720:r=30:d=${SECONDS}`, '-i', path.join(bare.video, 'narracao', 'narracao.wav'), '-c:v', 'libx264', '-c:a', 'aac', '-shortest', path.join(bare.video, relative));
  standIn('sem-plano', { whisper: SCRIPT, vosk: shifted(SCRIPT, 0.04) });
  const out = prova(relative, { folder: bare.dir });
  assert.deepEqual(statusesOf(out), {
    loudness: 'passed', clipping: 'passed', silence: 'passed', frames: 'inconclusive', brightness: 'inconclusive', captions: 'passed', speech: 'passed', sync: 'inconclusive',
  });
  assert.match(byCheck(out).sync.message, /no insert/);
});

test('the Narração’s own long pause is not a fault of the render, and a silence over her voice is', needsFfmpeg, () => {
  const rate = 8000;
  const tone = toneSamples(SECONDS, 440, rate);
  tone.fill(0, 1 * rate, 5 * rate);
  const paused = videoPlanejando({ duracao: SECONDS, palavras: SCRIPT, status: 'Construção', samples: tone, sampleRate: rate });
  fs.mkdirSync(path.join(paused.video, 'revisao', 'v01'), { recursive: true });
  const draw = (name, ...audio) => {
    const relative = `revisao/v01/${name}.mp4`;
    ffmpeg('-f', 'lavfi', '-i', `testsrc2=s=1280x720:r=30:d=${SECONDS}`, '-i', path.join(paused.video, 'narracao', 'narracao.wav'), ...audio, '-c:v', 'libx264', '-c:a', 'aac', '-shortest', path.join(paused.video, relative));
    standIn(name, { whisper: SCRIPT, vosk: shifted(SCRIPT, 0.04) });
    return relative;
  };
  const faithful = prova(draw('com-pausa'), { folder: paused.dir });
  assert.equal(byCheck(faithful).silence.status, 'passed', JSON.stringify(byCheck(faithful).silence));
  const muted = prova(draw('calada', '-af', "volume=enable='between(t,8,12)':volume=0"), { folder: paused.dir });
  assert.equal(byCheck(muted).silence.status, 'failed');
  assert.match(byCheck(muted).silence.message, /^is silent at 8(\.\d+)?–12(\.\d+)? s \(3 s or more\), where the Narração is not$/);
});

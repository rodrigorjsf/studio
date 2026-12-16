import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanup, runWithEnv } from './support/narrado.mjs';
import {
  PROJETO, VIDEO, planoNarrado, videoPlanejando, wordsOf, writePlano,
} from './support/construcao.mjs';
import {
  intervalsOf, mostAtOnce, namedIn, overlap, timedStepProgram, timedStepScript,
} from './support/step-log.mjs';
import { ffmpeg, needsFfmpeg, tools } from './support/tools.mjs';

const SECONDS = 12;
const SHOT_SECONDS = 3;
const SCRIPT = wordsOf(24);
const ASSET_GRAPHS = {
  a: 'testsrc2=s=1280x720', b: 'testsrc=s=1280x720', c: 'testsrc2=s=1280x720,negate', d: 'smptebars=s=1280x720',
};
const SHOTS = Object.keys(ASSET_GRAPHS);
const FFMPEG_HOLD_MS = 150;
const SPEECH_HOLD_MS = 2000;
const VOSK_HOLD_MS = 300;

const TARGET = { ESTUDIO_PROCESSADORES: '16', ESTUDIO_FREE_RAM_MB: '12000', ESTUDIO_FREE_VRAM_MB: '8000' };
const FLOOR = { ESTUDIO_PROCESSADORES: '8', ESTUDIO_FREE_RAM_MB: '3500', ESTUDIO_FREE_VRAM_MB: 'none' };

let root;
let dir;
let video;
let python;
let ffmpegStandIn;
let log;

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

function script(file, body) {
  fs.writeFileSync(file, body);
  fs.chmodSync(file, 0o755);
  return file;
}

function standInProgram(name, holdMs, words) {
  const copyWords = path.join(root, 'copy-words.sh');
  return `exec "${process.execPath}" "${timedStepProgram}" "${log}" ${name} ${holdMs} -- /bin/sh "${copyWords}" "$3" "${root}/heard/${words}-$stem.json"`;
}

before(() => {
  if (needsFfmpeg.skip) return;
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio prova agendada '));
  log = path.join(root, 'passos.log');
  ({ dir, video } = videoPlanejando({ duracao: SECONDS, palavras: SCRIPT, status: 'Construção' }));
  fs.mkdirSync(path.join(video, 'revisao', 'v01'), { recursive: true });
  for (const [asset, graph] of Object.entries(ASSET_GRAPHS)) {
    fs.mkdirSync(path.join(video, 'ativos'), { recursive: true });
    ffmpeg('-f', 'lavfi', '-i', graph, '-frames:v', '1', path.join(video, 'ativos', `${asset}.png`));
  }
  writePlano(video, planoNarrado({ duracao: SECONDS, palavras: SCRIPT, cenas: shotsOf() }));
  script(path.join(root, 'copy-words.sh'), '#!/bin/sh\nmkdir -p "$1"\ncp "$2" "$1/palavras.json"\necho \'{"palavras": 0}\'\n');
  python = script(path.join(root, 'python'), `#!/bin/sh
stem=$(basename "$2" 2>/dev/null)
stem=\${stem%.*}
case "$1" in
  --version) echo "Python 3.12" ;;
  *transcrever-vosk.py)
    if [ -f "${root}/vosk-missing" ]; then echo "vosk is not installed" >&2; exit 3; fi
    ${standInProgram('vosk', VOSK_HOLD_MS, 'vosk')} ;;
  *transcrever.py)
    ${standInProgram('speech', SPEECH_HOLD_MS, 'whisper')} ;;
esac
`);
  ffmpegStandIn = script(path.join(root, 'ffmpeg'), timedStepScript({
    log, name: 'ffmpeg', holdMs: FFMPEG_HOLD_MS, program: [tools.ffmpeg],
  }));
});
after(() => {
  cleanup();
  if (root) fs.rmSync(root, { recursive: true, force: true });
});

function render(name) {
  const relative = `revisao/v01/${name}.mp4`;
  const inputs = SHOTS.flatMap((asset) => ['-loop', '1', '-framerate', '30', '-t', String(SHOT_SECONDS), '-i', path.join(video, 'ativos', `${asset}.png`)]);
  const joined = SHOTS.map((_, index) => `[${index}:v]scale=1280:720,setsar=1,format=yuv420p[v${index}]`).join(';');
  const concat = `${SHOTS.map((_, index) => `[v${index}]`).join('')}concat=n=${SHOTS.length}:v=1:a=0[v]`;
  ffmpeg(...inputs, '-i', path.join(video, 'narracao', 'narracao.wav'), '-filter_complex', `${joined};${concat}`, '-map', '[v]', '-map', `${SHOTS.length}:a`,
    '-metadata', `comment=${name}`, '-c:v', 'libx264', '-r', '30', '-c:a', 'aac', '-t', String(SECONDS), path.join(video, relative));
  const folder = path.join(root, 'heard');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, `whisper-${name}.json`), JSON.stringify(SCRIPT));
  fs.writeFileSync(path.join(folder, `vosk-${name}.json`), JSON.stringify(shifted(SCRIPT, 0.04)));
  return relative;
}

function prova(relative, profile, pythonPath = python) {
  fs.rmSync(log, { force: true });
  const { out } = runWithEnv(profile, 'prova', dir, PROJETO, VIDEO, relative, ffmpegStandIn, tools.ffprobe, pythonPath, path.join(root, 'modelos'));
  return { out, steps: intervalsOf(log) };
}

const heavy = (steps) => namedIn(steps, 'ffmpeg', 'speech', 'vosk');
const measuringPasses = (steps) => namedIn(steps, 'ffmpeg').filter(({ args }) => args.includes('-hide_banner'));
const statusesOf = (out) => Object.fromEntries(out.checks.map((entry) => [entry.check, entry.status]));

test('on a target profile the speech model on the card runs beside the measuring passes and the second listener', needsFfmpeg, () => {
  const { out, steps } = prova(render('alvo'), TARGET);

  assert.equal(out.veredito, 'aprovado', JSON.stringify(out.problemas));
  const [speech] = namedIn(steps, 'speech');
  const [vosk] = namedIn(steps, 'vosk');
  const passes = measuringPasses(steps);
  assert.equal(passes.length, 3);
  assert.deepEqual(passes.map((pass) => overlap(speech, pass)), [true, true, true]);
  assert.equal(overlap(speech, vosk), true);
  assert.ok(mostAtOnce(heavy(steps)) >= 3, JSON.stringify(steps.map(({ name, start, end }) => [name, start, end])));
});

test('on a floor profile the speech model and the measuring steps never run more at once than the cap of two', needsFfmpeg, () => {
  const { out, steps } = prova(render('piso'), FLOOR);

  assert.equal(out.veredito, 'aprovado', JSON.stringify(out.problemas));
  assert.equal(namedIn(steps, 'speech').length, 1);
  assert.equal(namedIn(steps, 'vosk').length, 1);
  assert.equal(mostAtOnce(heavy(steps)), 2, JSON.stringify(steps.map(({ name, start, end }) => [name, start, end])));
});

test('the profile changes when the steps run and never what the Prova answers', needsFfmpeg, () => {
  const relative = render('mesma-resposta');
  const target = prova(relative, TARGET).out;
  const floor = prova(relative, FLOOR).out;
  const unscheduled = prova(relative, { ESTUDIO_PROCESSADORES: '2', ESTUDIO_FREE_RAM_MB: '500', ESTUDIO_FREE_VRAM_MB: 'none' }).out;

  assert.deepEqual(floor, target);
  assert.deepEqual(unscheduled, target);
});

test('a check that cannot run stays inconclusive when the others run beside it', needsFfmpeg, () => {
  const relative = render('sem-vosk');
  fs.writeFileSync(path.join(root, 'vosk-missing'), '');
  try {
    for (const profile of [TARGET, FLOOR]) {
      const { out } = prova(relative, profile);
      assert.deepEqual(statusesOf(out), {
        loudness: 'passed', clipping: 'passed', silence: 'passed', frames: 'passed', speech: 'passed', sync: 'inconclusive',
      });
      assert.equal(out.veredito, 'inconclusivo');
    }
  } finally {
    fs.rmSync(path.join(root, 'vosk-missing'), { force: true });
  }
});

test('a speech model that the system cannot run clears the computer check cache and leaves the speech check inconclusive', needsFfmpeg, () => {
  const relative = render('modelo-quebrado');
  const cache = path.join(root, 'cache', 'computer-check.txt');
  fs.mkdirSync(path.dirname(cache), { recursive: true });
  fs.writeFileSync(cache, 'cached\n');
  const broken = script(path.join(root, 'python-broken'), '#!/bin/sh\n[ "$1" = "--version" ] && { echo "Python 3.12"; exit 0; }\necho "error while loading shared libraries" >&2\nexit 127\n');

  const { out } = prova(relative, TARGET, broken);

  assert.equal(statusesOf(out).speech, 'inconclusive');
  assert.equal(fs.existsSync(cache), false);
});

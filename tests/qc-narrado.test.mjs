import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import { PROJETO, VIDEO, videoPlanejando } from './support/construcao.mjs';
import { embalar } from './support/folha.mjs';
import {
  ffmpeg, loudnessOf, needsFfmpeg, tools,
} from './support/tools.mjs';

after(cleanup);

const SECONDS = 6;
const TARGET_LUFS = -16;
let root;
let dir;
let video;
let tone;

before(() => {
  if (needsFfmpeg.skip) return;
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio qc narrado '));
  tone = path.join(root, 'tom.wav');
  const raw = path.join(root, 'tom-bruto.wav');
  ffmpeg('-f', 'lavfi', '-i', `sine=frequency=440:duration=${SECONDS}`, '-ac', '2', '-ar', '48000', raw);
  ffmpeg('-i', raw, '-af', `volume=${TARGET_LUFS - loudnessOf(raw).integrated}dB`, tone);
  ({ dir, video } = videoPlanejando({ duracao: SECONDS, sampleRate: 24000, status: 'Construção' }));
  fs.mkdirSync(path.join(video, 'revisao', 'v01'), { recursive: true });
});
after(() => root && fs.rmSync(root, { recursive: true, force: true }));

function render(name, { picture = [], audio = [], folder = 'revisao/v01' } = {}) {
  const relative = `${folder}/${name}`;
  fs.mkdirSync(path.join(video, folder), { recursive: true });
  ffmpeg('-f', 'lavfi', '-i', `testsrc2=s=1920x1080:r=30:d=${SECONDS}`, '-i', tone, ...picture, ...audio, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', path.join(video, relative));
  return relative;
}

const qc = (relative) => run('qc', dir, PROJETO, VIDEO, relative, tools.ffmpeg, tools.ffprobe).out;
const checks = (out) => out.problemas.map((problem) => problem.check);

test('a render that follows the Narração and the Kit target loudness passes the QC técnico, as a Gravado render passes against its Master', needsFfmpeg, () => {
  const out = qc(render('boa.mp4'));
  assert.equal(out.passed, true, JSON.stringify(out.problemas));
  assert.equal(out.master, 'narracao/narracao.wav');
  assert.equal(out.medidas.master.duracao, SECONDS);
  assert.equal(out.medidas.master.loudnessIntegrado, TARGET_LUFS);
  assert.ok(Math.abs(out.medidas.render.loudnessIntegrado - TARGET_LUFS) <= 1.5, JSON.stringify(out.medidas.render));
});

test('a render shorter than the Narração, in the wrong canvas or at another frame rate fails, naming the check', needsFfmpeg, () => {
  const short = qc(render('curta.mp4', { picture: ['-t', '5.8'], audio: ['-t', '5.8'] }));
  assert.deepEqual(checks(short), ['duration']);
  assert.match(short.problemas[0].message, /^lasts 5\.8 s, the Narração 6 s/);
  assert.deepEqual(checks(qc(render('pequena.mp4', { picture: ['-vf', 'scale=1280:720'] }))), ['resolution']);
  assert.deepEqual(checks(qc(render('25fps.mp4', { picture: ['-vf', 'fps=25'] }))), ['frame-rate']);
});

test('a render without the Narração, or louder than the Kit target, fails in the words of the Narrado Vídeo', needsFfmpeg, () => {
  const silent = qc(render('muda.mp4', { audio: ['-an'] }));
  assert.deepEqual(silent.problemas, [{ check: 'audio-tracks', message: 'has 0 audio tracks; the Narração must play exactly once' }]);
  const loud = qc(render('alta.mp4', { audio: ['-af', 'volume=6dB'] }));
  assert.deepEqual(checks(loud), ['loudness']);
  assert.match(loud.problemas[0].message, /LUFS, the Kit target -16 LUFS \(more than 1\.5 LU apart\)/);
});

test('a black stretch in a Narrado render is a fault: no shot may leave the frame empty', needsFfmpeg, () => {
  const out = qc(render('preta.mp4', { picture: ['-vf', "drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill:enable='between(t,2,3)'"] }));
  assert.deepEqual(checks(out), ['black-frames']);
  assert.match(out.problemas[0].message, /^turns black at 2–3(\.\d+)? s$/);
});

function withCards(cenas, framing, check) {
  const plano = path.join(video, 'plano.json');
  const framingFile = path.join(video, 'construcao', 'enquadramento.json');
  const original = fs.existsSync(plano) ? fs.readFileSync(plano) : null;
  fs.writeFileSync(plano, JSON.stringify({ schemaVersion: 1, cenas }));
  if (framing) {
    fs.mkdirSync(path.dirname(framingFile), { recursive: true });
    fs.writeFileSync(framingFile, JSON.stringify(framing));
  }
  try {
    return check();
  } finally {
    if (original) fs.writeFileSync(plano, original);
    else fs.rmSync(plano, { force: true });
    fs.rmSync(framingFile, { force: true });
  }
}

const blackBetween = (from, to) => ['-vf', `drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill:enable='between(t,${from},${to})'`];

test('a dark card that reads as black is the planned picture, but black outside the cards is still a fault', needsFfmpeg, () => {
  const cenas = [
    { tipo: 'arquivo', inicio: 0, fim: 2, ativo: 'ativos/a.png' },
    { tipo: 'cartao', inicio: 2, fim: 3.5, texto: 'Goiânia, 1987' },
    { tipo: 'arquivo', inicio: 3.5, fim: 6, ativo: 'ativos/b.png' },
  ];
  withCards(cenas, null, () => {
    assert.deepEqual(checks(qc(render('cartao-escuro.mp4', { picture: blackBetween(2, 3.5) }))), []);
    const out = qc(render('preto-na-foto.mp4', { picture: blackBetween(4, 5) }));
    assert.deepEqual(checks(out), ['black-frames']);
    assert.deepEqual(checks(qc(render('cartao-e-foto-pretos.mp4', { picture: blackBetween(2.5, 4.5) }))), ['black-frames']);
  });
  withCards(cenas, { cenas: { 3: { entrada: 'fusao' } } }, () => {
    assert.deepEqual(checks(qc(render('cartao-sob-a-fusao.mp4', { picture: blackBetween(2, 3.55) }))), []);
  });
  withCards(cenas, { cenas: { 2: { entrada: 'preto' }, 3: { clima: 'tensao' } } }, () => {
    assert.deepEqual(checks(qc(render('cartao-do-preto.mp4', { picture: blackBetween(1.65, 3.85) }))), []);
  });
});

test('the last shot\'s fade to black closes the Vídeo: black in its last second is planned, black before it is still a fault', needsFfmpeg, () => {
  assert.deepEqual(checks(qc(render('fecho-escuro.mp4', { picture: blackBetween(SECONDS - 0.9, SECONDS) }))), []);
  assert.deepEqual(checks(qc(render('fecho-cedo.mp4', { picture: blackBetween(SECONDS - 2, SECONDS) }))), ['black-frames']);
});

test('the QC técnico refuses a Narrado Vídeo whose Narração is not locked, instead of judging against nothing', needsFfmpeg, () => {
  const planning = videoPlanejando({ duracao: SECONDS, sampleRate: 24000, status: 'Construção' });
  fs.rmSync(path.join(planning.video, 'narracao', 'narracao.json'));
  fs.mkdirSync(path.join(planning.video, 'revisao', 'v01'), { recursive: true });
  fs.copyFileSync(path.join(video, 'revisao', 'v01', 'boa.mp4'), path.join(planning.video, 'revisao', 'v01', 'boa.mp4'));
  const out = run('qc', planning.dir, PROJETO, VIDEO, 'revisao/v01/boa.mp4', tools.ffmpeg, tools.ffprobe).out;
  assert.equal(out.passed, false);
  assert.equal(out.reason, 'narracao-not-locked');
});

test('the Entrega of a Narrado Vídeo holds every file to the same checks, and a proved, passing render is delivered', needsFfmpeg, () => {
  assert.equal(run('registrar-video', dir, PROJETO, VIDEO, JSON.stringify({ status: 'Aprovado' })).out.recorded, true);
  const loud = render('Pompeia 16x9.mp4', { audio: ['-af', 'volume=6dB'], folder: 'entrega' });
  run('prova', dir, PROJETO, VIDEO, loud, tools.ffmpeg, tools.ffprobe, '', '');
  const refused = run('entregar', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe).out;
  assert.equal(refused.delivered, false);
  assert.equal(refused.reason, 'not-ready');
  assert.match(refused.problemas[0], /^Pompeia 16x9\.mp4: measures .* LUFS, the Kit target -16 LUFS/);

  fs.rmSync(path.join(video, 'entrega', 'Pompeia 16x9.mp4'));
  const good = render('Pompeia 16x9.mp4', { folder: 'entrega' });
  run('prova', dir, PROJETO, VIDEO, good, tools.ffmpeg, tools.ffprobe, '', '');
  assert.equal(embalar(dir, video).generated, true);
  const delivered = run('entregar', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe).out;
  assert.equal(delivered.delivered, true, JSON.stringify(delivered));
  assert.deepEqual(delivered.arquivos, ['Pompeia 16x9.mp4']);
});

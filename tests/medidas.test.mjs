import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  cleanup as cleanupNarrado, estudio, gravadoAprovado, projetoDir, run,
} from './support/narrado.mjs';
import { VIDEO as NARRADO_VIDEO, videoPlanejando } from './support/construcao.mjs';
import { toneSamples } from './support/narracao.mjs';
import { loggingFfmpeg as loggingFfmpegIn } from './support/ffmpeg-log.mjs';
import {
  ffmpeg, needsFfmpeg, streamsOf, tools,
} from './support/tools.mjs';

const PROJETO = 'Minha Empresa';
const VIDEO = 'Dica rápida';
const SECONDS = 2;
const SCENES = [
  { tipo: 'camera', inicio: 0, fim: 1, visual: 'Ela fala para a câmera' },
  { tipo: 'broll', inicio: 1, fim: 2, visual: 'A vitrine da loja' },
];

let root;
let gravacao;

before(() => {
  if (needsFfmpeg.skip) return;
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio medidas '));
  gravacao = path.join(root, 'gravação.mp4');
  ffmpeg('-f', 'lavfi', '-i', `testsrc2=s=1080x1920:r=30:d=${SECONDS}`, '-f', 'lavfi', '-i', `sine=frequency=440:duration=${SECONDS}`,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', gravacao);
});
after(() => {
  cleanupNarrado();
  if (root) fs.rmSync(root, { recursive: true, force: true });
});

const loggingFfmpeg = () => loggingFfmpegIn(root);

function videoAprovado() {
  const dir = estudio();
  gravadoAprovado(dir, PROJETO);
  assert.equal(run('novo-video', dir, PROJETO, VIDEO, gravacao).out.created, true);
  const video = path.join(projetoDir(dir, PROJETO), 'videos', VIDEO);
  const document = path.join(video, 'video.md');
  fs.writeFileSync(document, fs.readFileSync(document, 'utf8').replaceAll('_A preencher na entrevista._', 'Respondido.'));
  assert.equal(run('registrar-video', dir, PROJETO, VIDEO, JSON.stringify({ nivel: 1, status: 'Aprovado' })).out.recorded, true);
  fs.writeFileSync(path.join(video, 'plano.json'), JSON.stringify({ schemaVersion: 1, cenas: SCENES }));
  fs.mkdirSync(path.join(video, 'entrega'));
  const master = path.join(video, 'original', fs.readdirSync(path.join(video, 'original'))[0]);
  return { dir, video, master };
}

const render = (file, ...extra) => ffmpeg('-i', gravacao, ...extra, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file);

function judge(dir, relative, program) {
  const qc = run('qc', dir, PROJETO, VIDEO, relative, program, tools.ffprobe).out;
  const prova = run('prova', dir, PROJETO, VIDEO, relative, program, tools.ffprobe, '', '').out;
  const entrega = run('entregar', dir, PROJETO, VIDEO, program, tools.ffprobe).out;
  return { qc, prova, entrega };
}

const sha256Of = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

test('qc, then prova, then entregar on one render decode its picture once and its audio once', needsFfmpeg, () => {
  const { dir, video } = videoAprovado();
  const file = path.join(video, 'entrega', 'Dica rápida 9x16.mp4');
  render(file);
  const stand = loggingFfmpeg();
  const { qc, prova, entrega } = judge(dir, 'entrega/Dica rápida 9x16.mp4', stand.program);
  assert.equal(qc.passed, true, JSON.stringify(qc.problemas));
  assert.notEqual(prova.veredito, 'reprovado', JSON.stringify(prova.problemas));
  assert.equal(entrega.delivered, true, JSON.stringify(entrega));
  assert.deepEqual(stand.decodesOf(file), { picture: 1, audio: 1 });
});

test('the same three commands again on the unchanged file decode nothing, and a file changed by one byte is measured again', needsFfmpeg, () => {
  const { dir, video, master } = videoAprovado();
  const file = path.join(video, 'entrega', 'Dica rápida 9x16.mp4');
  render(file);
  const stand = loggingFfmpeg();
  judge(dir, 'entrega/Dica rápida 9x16.mp4', stand.program);
  stand.forget();
  const again = judge(dir, 'entrega/Dica rápida 9x16.mp4', stand.program);
  assert.equal(again.entrega.delivered, false);
  assert.equal(again.entrega.reason, 'not-approved');
  assert.deepEqual([stand.decodesOf(file), stand.decodesOf(master)], [{ picture: 0, audio: 0 }, { picture: 0, audio: 0 }]);

  fs.appendFileSync(file, Buffer.from([0]));
  const changed = run('qc', dir, PROJETO, VIDEO, 'entrega/Dica rápida 9x16.mp4', stand.program, tools.ffprobe).out;
  assert.equal(changed.passed, true, JSON.stringify(changed.problemas));
  assert.deepEqual([stand.decodesOf(file), stand.decodesOf(master)], [{ picture: 1, audio: 1 }, { picture: 0, audio: 0 }]);
});

test('a Gravado Master is measured once across repeated qc runs on different renders', needsFfmpeg, () => {
  const { dir, video, master } = videoAprovado();
  fs.mkdirSync(path.join(video, 'revisao', 'v01'), { recursive: true });
  const stand = loggingFfmpeg();
  const runs = ['primeira.mp4', 'segunda.mp4', 'terceira.mp4'].map((name, index) => {
    render(path.join(video, 'revisao', 'v01', name), '-af', `volume=${-0.3 * index}dB`);
    return run('qc', dir, PROJETO, VIDEO, `revisao/v01/${name}`, stand.program, tools.ffprobe).out;
  });
  assert.deepEqual(runs.map(({ passed }) => passed), [true, true, true]);
  assert.deepEqual(stand.decodesOf(master), { picture: 1, audio: 1 });
});

test('the measures are kept next to the file for its sha256, with the 16 kHz copy the speech models hear', needsFfmpeg, () => {
  const { dir, video } = videoAprovado();
  const file = path.join(video, 'entrega', 'Dica rápida 9x16.mp4');
  render(file);
  run('qc', dir, PROJETO, VIDEO, 'entrega/Dica rápida 9x16.mp4', tools.ffmpeg, tools.ffprobe);
  const kept = path.join(video, 'entrega', 'medidas', 'Dica rápida 9x16.mp4');
  const record = JSON.parse(fs.readFileSync(path.join(kept, 'medidas.json'), 'utf8'));
  assert.equal(record.sha256, sha256Of(file));
  const copy = path.join(kept, 'Dica rápida 9x16.wav');
  const [audio] = streamsOf(copy, 'codec_name,sample_rate,channels,duration');
  assert.deepEqual([audio.codec_name, audio.sample_rate, audio.channels], ['pcm_s16le', '16000', 1]);
  assert.ok(Math.abs(Number(audio.duration) - SECONDS) < 0.1, audio.duration);
});

test('a measure whose 16 kHz copy was deleted is measured again', needsFfmpeg, () => {
  const { dir, video } = videoAprovado();
  const file = path.join(video, 'entrega', 'Dica rápida 9x16.mp4');
  render(file);
  const stand = loggingFfmpeg();
  const qc = () => run('qc', dir, PROJETO, VIDEO, 'entrega/Dica rápida 9x16.mp4', stand.program, tools.ffprobe).out;
  qc();
  fs.rmSync(path.join(video, 'entrega', 'medidas', 'Dica rápida 9x16.mp4', 'Dica rápida 9x16.wav'));
  stand.forget();
  assert.equal(qc().passed, true);
  assert.deepEqual(stand.decodesOf(file), { picture: 1, audio: 1 });
  assert.equal(fs.existsSync(path.join(video, 'entrega', 'medidas', 'Dica rápida 9x16.mp4', 'Dica rápida 9x16.wav')), true);
});

test('the mixed audio is measured once: mixing the same Narração again reads its measures', needsFfmpeg, () => {
  const rate = 24000;
  const samples = new Int16Array(6 * rate);
  samples.set(toneSamples(3, 440, rate), 3 * rate);
  const { dir, video } = videoPlanejando({
    duracao: 6, samples, sampleRate: rate, status: 'Construção', kit: { canal: { template: { planosPorMinuto: 9, loudnessLufs: -16 } } },
  });
  const stand = loggingFfmpeg();
  const mix = () => run('mixar-audio', dir, 'Minutos Finais', NARRADO_VIDEO, stand.program, tools.ffprobe).out;
  const [mixed, beingMade] = ['audio.wav', 'audio-novo.wav'].map((name) => path.join(video, 'construcao', name));
  const decodes = () => stand.decodesOf(mixed).audio + stand.decodesOf(beingMade).audio;
  assert.equal(mix().mixed, true);
  assert.equal(decodes(), 1);
  const kept = () => fs.readdirSync(path.join(video, 'construcao', 'medidas'));
  assert.deepEqual(kept(), ['audio.wav']);
  stand.forget();
  assert.equal(mix().mixed, true);
  assert.equal(decodes(), 0);
  assert.deepEqual(kept(), ['audio.wav']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(video, 'construcao', 'medidas', 'audio.wav', 'medidas.json'), 'utf8')).sha256, sha256Of(mixed));
});

const APPROVED_RELATIVE = 'revisao/v01/Dica rápida 9x16.mp4';
const COPY_RELATIVE = 'entrega/Dica rápida 9x16.mp4';

const qcOf = (dir, relative, program) => run('qc', dir, PROJETO, VIDEO, relative, program, tools.ffprobe).out;

function approvedRender() {
  const prepared = videoAprovado();
  const approved = path.join(prepared.video, ...APPROVED_RELATIVE.split('/'));
  fs.mkdirSync(path.dirname(approved), { recursive: true });
  render(approved);
  return { ...prepared, approved, copy: path.join(prepared.video, ...COPY_RELATIVE.split('/')) };
}

test('a byte-for-byte copy of a measured render in another folder of the Vídeo is not decoded again by qc, and its answer is the original\'s', needsFfmpeg, () => {
  const { dir, approved, copy } = approvedRender();
  const stand = loggingFfmpeg();
  const original = qcOf(dir, APPROVED_RELATIVE, stand.program);
  assert.deepEqual(stand.decodesOf(approved), { picture: 1, audio: 1 });
  fs.copyFileSync(approved, copy);
  const copied = qcOf(dir, COPY_RELATIVE, stand.program);
  assert.deepEqual(stand.callsOn(copy), []);
  assert.equal(copied.passed, true, JSON.stringify(copied.problemas));
  assert.deepEqual([copied.passed, copied.problemas, copied.medidas], [original.passed, original.problemas, original.medidas]);
});

test('a copy that differs from the measured render by one byte is measured again, in one picture pass and one audio pass', needsFfmpeg, () => {
  const { dir, approved, copy } = approvedRender();
  const stand = loggingFfmpeg();
  qcOf(dir, APPROVED_RELATIVE, stand.program);
  fs.copyFileSync(approved, copy);
  fs.appendFileSync(copy, Buffer.from([0]));
  const changed = qcOf(dir, COPY_RELATIVE, stand.program);
  assert.equal(changed.passed, true, JSON.stringify(changed.problemas));
  assert.deepEqual(stand.decodesOf(copy), { picture: 1, audio: 1 });
});

test('two byte-identical files with different names in one folder each keep their own 16 kHz copy, and the second is not decoded', needsFfmpeg, () => {
  const { dir, video, approved } = approvedRender();
  const twin = path.join(path.dirname(approved), 'Gêmea 9x16.mp4');
  fs.copyFileSync(approved, twin);
  const stand = loggingFfmpeg();
  qcOf(dir, APPROVED_RELATIVE, stand.program);
  qcOf(dir, 'revisao/v01/Gêmea 9x16.mp4', stand.program);
  assert.deepEqual(stand.decodesOf(twin), { picture: 0, audio: 0 });
  for (const name of ['Dica rápida 9x16', 'Gêmea 9x16']) {
    const copy = path.join(video, 'revisao', 'v01', 'medidas', `${name}.mp4`, `${name}.wav`);
    const [audio] = streamsOf(copy, 'codec_name,sample_rate,channels,duration');
    assert.deepEqual([audio.codec_name, audio.sample_rate, audio.channels], ['pcm_s16le', '16000', 1]);
    assert.ok(Math.abs(Number(audio.duration) - SECONDS) < 0.1, audio.duration);
  }
});

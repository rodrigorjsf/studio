import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanup, keepForCleanup, run } from './support/narrado.mjs';
import { askRenderCommands, runAnswered, runBatch } from './support/comandos.mjs';
import { batchOf } from './support/render-batch.mjs';
import { filesUnder } from './support/files-under.mjs';
import { lateAudioFfmpeg } from './support/late-audio-ffmpeg.mjs';
import { loggingFfmpeg } from './support/ffmpeg-log.mjs';
import {
  PROJETO, VIDEO, recordAsset, videoComRender,
} from './support/construcao.mjs';
import { toneSamples } from './support/narracao.mjs';
import {
  failingFfmpegScript, ffmpeg, needsFfmpeg, needsRender, pictureColors, streamsOf, tools,
} from './support/tools.mjs';

export const resourceClasses = ['render'];

after(cleanup);

// Three seconds of Narração and the second the picture takes to close.
const NARRATION_SECONDS = 3;
const SECONDS = NARRATION_SECONDS + 1;
const SAMPLE_RATE = 24000;
const FRAME_RATE = 30;
const PART_FRAMES = 60;
const BOUNDARY_FRAME = PART_FRAMES;
const BOUNDARY_SECONDS = BOUNDARY_FRAME / FRAME_RATE;
const DESTINO = 'revisao/v01/Pompeia 16x9.mp4';
const SHOTS = [
  { tipo: 'arquivo', inicio: 0, fim: 2, visual: 'foto verde', fonte: 'wikimedia-commons', busca: 'verde', ativo: 'ativos/verde.png', gatilho: { indice: 0, palavra: 'palavra0' } },
  { tipo: 'arquivo', inicio: 2, fim: NARRATION_SECONDS, visual: 'foto azul', fonte: 'wikimedia-commons', busca: 'azul', ativo: 'ativos/azul.png', gatilho: { indice: 4, palavra: 'palavra4' } },
];
const QUIET_KIT = { legendas: { ativas: false }, canal: { template: { planosPorMinuto: 40, loudnessLufs: -16 } } };

function silenceThenTone() {
  const samples = new Int16Array(NARRATION_SECONDS * SAMPLE_RATE);
  samples.set(toneSamples(NARRATION_SECONDS - BOUNDARY_SECONDS, 440, SAMPLE_RATE), BOUNDARY_SECONDS * SAMPLE_RATE);
  return samples;
}

function fixture(options = {}) {
  return videoComRender({
    duracao: NARRATION_SECONDS, cenas: SHOTS, kit: QUIET_KIT, samples: silenceThenTone(), sampleRate: SAMPLE_RATE, ...options,
  });
}

const mix = (dir) => run('mixar-audio', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe).out;
const plan = (dir, quadrosPorParte = PART_FRAMES) => run('partes-do-render', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe, JSON.stringify({ quadrosPorParte })).out;
const joinWith = (ffmpegProgram, dir, destino = DESTINO) => run('juntar-render', dir, PROJETO, VIDEO, destino, ffmpegProgram, tools.ffprobe).out;
const join = (dir, destino = DESTINO) => joinWith(tools.ffmpeg, dir, destino);
const inVideo = (video, relative) => path.join(video, ...relative.split('/'));

const standInFolder = () => keepForCleanup(fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio ffmpeg ')));

function joinLoggingFfmpeg() {
  const stand = loggingFfmpeg(standInFolder());
  return { program: stand.program, joinCalls: () => stand.calls().filter((call) => !call.includes('-version')) };
}

function failingFfmpeg(message) {
  const program = path.join(standInFolder(), 'ffmpeg');
  fs.writeFileSync(program, failingFfmpegScript(message), { mode: 0o755 });
  return program;
}

const partFilesOf = (prepared) => prepared.planned.partes.map(({ arquivo }) => arquivo);
const filesAfterJoin = (prepared, filesBefore) => [...filesBefore.filter((name) => !partFilesOf(prepared).includes(name)), DESTINO].sort();

function readyToRender(options) {
  const prepared = fixture(options);
  assert.equal(mix(prepared.dir).mixed, true);
  const planned = plan(prepared.dir);
  assert.equal(planned.planned, true, JSON.stringify(planned));
  return { ...prepared, planned };
}

function fakePart(file, { frames = PART_FRAMES, rate = FRAME_RATE, withSound = false, profile = 'high' } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const sound = withSound ? ['-f', 'lavfi', '-i', 'sine=frequency=300:duration=5', '-shortest'] : [];
  ffmpeg('-f', 'lavfi', '-i', `testsrc2=s=1920x1080:r=${rate}`, ...sound, '-frames:v', String(frames), '-c:v', 'libx264', '-profile:v', profile, '-pix_fmt', 'yuv420p', '-g', String(PART_FRAMES), file);
}

function fakeParts(prepared, options) {
  prepared.planned.partes.forEach((part) => fakePart(inVideo(prepared.video, part.arquivo), options));
}

function audioOnsetSeconds(file) {
  const [{ start_time: startTime }] = streamsOf(file, 'codec_type,start_time').filter((stream) => stream.codec_type === 'audio');
  const r = spawnSync(tools.ffmpeg, ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-f', 's16le', '-ar', '48000', '-'], { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
  assert.equal(r.status, 0, String(r.stderr));
  const samples = new Int16Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length / 2);
  return Number(startTime) + samples.findIndex((sample) => Math.abs(sample) > 1000) / 48000;
}

function videoPackets(file) {
  const r = spawnSync(tools.ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_data_hash', 'CRC32', '-show_entries', 'packet=size,flags,data_hash', '-of', 'csv=p=0', file], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.split('\n').filter(Boolean).map((line) => {
    const [size, flags, hash] = line.split(',');
    return { size: Number(size), key: flags.startsWith('K'), hash };
  });
}

let rendered;

before(async () => {
  if (needsRender.skip) return;
  const prepared = readyToRender();
  await runAnswered(askRenderCommands(prepared.dir, PROJETO, VIDEO, { partes: true }));
  const chunkPackets = partFilesOf(prepared).flatMap((arquivo) => videoPackets(inVideo(prepared.video, arquivo)));
  rendered = {
    ...prepared, chunkPackets, joined: join(prepared.dir), file: inVideo(prepared.video, DESTINO),
  };
});

test('muted chunks joined with the pre-mixed audio keep the picture and the sound on one clock at the chunk boundary', needsRender, () => {
  assert.equal(rendered.joined.joined, true, JSON.stringify(rendered.joined));
  assert.equal(rendered.joined.partes, 2);
  assert.equal(rendered.joined.quadros, SECONDS * FRAME_RATE);

  const colors = pictureColors(rendered.file);
  assert.equal(colors.length, SECONDS * FRAME_RATE);
  const firstBlue = colors.findIndex(([, green, blue]) => blue > green);
  assert.equal(firstBlue, BOUNDARY_FRAME, `the picture changes at frame ${firstBlue}, the chunk boundary is frame ${BOUNDARY_FRAME}`);
  const onset = audioOnsetSeconds(rendered.file);
  assert.ok(Math.abs(onset - firstBlue / FRAME_RATE) <= 1 / FRAME_RATE, `the voice starts at ${onset} s, the picture changes at ${firstBlue / FRAME_RATE} s`);
});

const CLOSING_FRAME = NARRATION_SECONDS * FRAME_RATE;
const brightness = ([red, green, blue]) => red + green + blue;

function assertClosesToBlack(colors, closingFrame) {
  const lit = brightness(colors[closingFrame - 1]);
  assert.ok(lit > 60, `the last frame of the Narração is ${colors[closingFrame - 1]}`);
  for (const frame of [closingFrame - 15, closingFrame - 5]) assert.ok(Math.abs(brightness(colors[frame]) - lit) <= 12, `frame ${frame} is ${colors[frame]}: the picture darkens while the voice still speaks`);
  const middle = brightness(colors[closingFrame + 15]);
  assert.ok(middle > 12 && middle < lit - 12, `half way through the closing the picture is ${colors[closingFrame + 15]}`);
  assert.ok(brightness(colors.at(-1)) <= 6, `the last frame is ${colors.at(-1)}`);
}

test('a long Vídeo stays lit until its Narração ends, then closes to black in the second after it', needsRender, () => {
  assertClosesToBlack(pictureColors(rendered.file), CLOSING_FRAME);
});

test('a last shot whose clip ends with the Narração holds its last frame while the picture closes', needsRender, async () => {
  const { dir, video } = withClip('1920x1080', NARRATION_SECONDS - BOUNDARY_SECONDS);
  const [, last] = plan(dir).partes;
  const { videos, codificacao } = batchOf(askRenderCommands(dir, PROJETO, VIDEO, { partes: true }).comando);

  await runBatch(dir, { videos: [videos[1]], codificacao });

  assertClosesToBlack(pictureColors(inVideo(video, last.arquivo)), CLOSING_FRAME - BOUNDARY_FRAME);
});

test('the picture is never re-encoded: the joined file holds the packets of the chunks, one after the other', needsRender, () => {
  const joinedPackets = videoPackets(rendered.file);
  assert.equal(joinedPackets.length, rendered.chunkPackets.length);
  rendered.chunkPackets.forEach((chunkPacket, index) => {
    const packet = joinedPackets[index];
    assert.equal(packet.key, chunkPacket.key, `frame ${index}`);
    if (!chunkPacket.key) assert.equal(packet.hash, chunkPacket.hash, `frame ${index} was re-encoded`);
    else assert.ok(packet.size >= chunkPacket.size && packet.size - chunkPacket.size <= 64, `key frame ${index}: ${chunkPacket.size} bytes became ${packet.size}`);
  });
});

test('the joined file carries one AAC track and ends with the picture, within one frame', needsRender, () => {
  const streams = streamsOf(rendered.file);
  const audio = streams.filter((stream) => stream.codec_type === 'audio');
  const picture = streams.find((stream) => stream.codec_type === 'video');
  assert.deepEqual(audio.map((stream) => [stream.codec_name, Number(stream.sample_rate)]), [['aac', 48000]]);
  assert.ok(Math.abs(Number(audio[0].duration) - Number(picture.duration)) <= 1 / FRAME_RATE, `audio ${audio[0].duration} s, picture ${picture.duration} s`);
  assert.deepEqual(rendered.joined.deriva.juncoes, [{ quadro: BOUNDARY_FRAME, esperado: BOUNDARY_SECONDS, medido: BOUNDARY_SECONDS }]);
  const { maximaDoQuadroSeg, inicioDoAudioSeg, fimDoAudioSeg } = rendered.joined.deriva;
  assert.ok(maximaDoQuadroSeg <= 0.001, `a frame sits ${maximaDoQuadroSeg} s off the 30 fps clock`);
  assert.ok(Math.abs(inicioDoAudioSeg) <= 1 / FRAME_RATE && Math.abs(fimDoAudioSeg) <= 1 / FRAME_RATE, `the audio is ${inicioDoAudioSeg} s from the picture at the start and ${fimDoAudioSeg} s at the end`);
});

test('the chunks and the mixed audio are joined by one ffmpeg command that writes the joined file and no picture-only file', needsFfmpeg, () => {
  const prepared = readyToRender();
  fakeParts(prepared);
  const filesBefore = filesUnder(prepared.video);
  const stand = joinLoggingFfmpeg();
  const out = joinWith(stand.program, prepared.dir);
  assert.equal(out.joined, true, JSON.stringify(out));
  const file = inVideo(prepared.video, DESTINO);
  const calls = stand.joinCalls();
  assert.equal(calls.length, 1);
  assert.ok(calls[0].endsWith(` ${file}`), calls[0]);
  assert.deepEqual(filesUnder(prepared.video), filesAfterJoin(prepared, filesBefore));
  assert.deepEqual(streamsOf(file, 'codec_type,codec_name').map((stream) => stream.codec_type).sort(), ['audio', 'video']);
});

test('a chunk with sound or in another format is refused before ffmpeg is asked to join anything', needsFfmpeg, () => {
  const loud = readyToRender();
  fakeParts(loud, { withSound: true });
  const loudStand = joinLoggingFfmpeg();
  assert.equal(joinWith(loudStand.program, loud.dir).reason, 'part-has-audio');
  assert.deepEqual(loudStand.joinCalls(), []);

  const slow = readyToRender();
  fakeParts(slow);
  fakePart(inVideo(slow.video, slow.planned.partes[1].arquivo), { rate: 24 });
  const slowStand = joinLoggingFfmpeg();
  assert.equal(joinWith(slowStand.program, slow.dir).reason, 'part-format-differs');
  assert.deepEqual(slowStand.joinCalls(), []);
  assert.equal(fs.existsSync(inVideo(slow.video, DESTINO)), false);
});

test('an ffmpeg that fails while joining leaves no joined file and no scratch file, and says what ffmpeg said', needsFfmpeg, () => {
  const prepared = readyToRender();
  fakeParts(prepared);
  const filesBefore = filesUnder(prepared.video);
  const out = joinWith(failingFfmpeg('no space left'), prepared.dir);
  assert.deepEqual([out.joined, out.reason, out.message], [false, 'join-failed', 'no space left']);
  assert.deepEqual(filesUnder(prepared.video), filesBefore);
});

test('the chunks are deleted once the join is verified, and nothing else of the Vídeo changes', needsFfmpeg, () => {
  const prepared = readyToRender();
  fakeParts(prepared);
  const filesBefore = filesUnder(prepared.video);
  const out = join(prepared.dir);
  assert.equal(out.joined, true, JSON.stringify(out));
  assert.equal(out.partesApagadas, 2);
  assert.deepEqual(filesUnder(prepared.video), filesAfterJoin(prepared, filesBefore));
});

test('with the chunks deleted the plan still stands: they are rendered again and joined to another file', needsFfmpeg, () => {
  const prepared = readyToRender();
  fakeParts(prepared);
  assert.equal(join(prepared.dir).joined, true);
  const another = 'revisao/v02/Pompeia 16x9.mp4';
  const refused = join(prepared.dir, another);
  assert.deepEqual([refused.joined, refused.reason, refused.partes], [false, 'missing-parts', [1, 2]]);
  fakeParts(prepared);
  assert.equal(join(prepared.dir, another).joined, true);
});

test('a join whose audio is off the picture is refused and deleted, and every chunk stays for the next try', needsFfmpeg, () => {
  const prepared = readyToRender();
  fakeParts(prepared);
  const filesBefore = filesUnder(prepared.video);
  const out = joinWith(lateAudioFfmpeg(standInFolder(), 0.5), prepared.dir);
  assert.equal(out.reason, 'drift', JSON.stringify(out));
  assert.equal(out.joined, false);
  assert.equal('partesApagadas' in out, false);
  assert.deepEqual(filesUnder(prepared.video), filesBefore);
});

test('a chunk missing, short, with sound or in another format stops the join and says which', needsFfmpeg, () => {
  const missing = readyToRender();
  assert.deepEqual([join(missing.dir).reason, join(missing.dir).partes], ['missing-parts', [1, 2]]);

  const short = readyToRender();
  fakeParts(short);
  fakePart(inVideo(short.video, short.planned.partes[1].arquivo), { frames: PART_FRAMES - 3 });
  const shortOut = join(short.dir);
  assert.equal(shortOut.reason, 'part-frames-mismatch');
  assert.deepEqual(shortOut.partes, [{ n: 2, esperados: PART_FRAMES, encontrados: PART_FRAMES - 3 }]);

  const loud = readyToRender();
  fakeParts(loud, { withSound: true });
  assert.deepEqual([join(loud.dir).reason, join(loud.dir).partes], ['part-has-audio', [1, 2]]);

  const slow = readyToRender();
  fakeParts(slow);
  fakePart(inVideo(slow.video, slow.planned.partes[1].arquivo), { rate: 24 });
  assert.equal(join(slow.dir).reason, 'part-format-differs');
  assert.equal(fs.existsSync(inVideo(slow.video, DESTINO)), false);

  // A part encoded by another encoder (an earlier run with NVENC, this one without) has another profile.
  const mixed = readyToRender();
  fakeParts(mixed);
  fakePart(inVideo(mixed.video, mixed.planned.partes[1].arquivo), { profile: 'main' });
  assert.equal(join(mixed.dir).reason, 'part-format-differs');
  assert.equal(fs.existsSync(inVideo(mixed.video, DESTINO)), false);
});

test('chunks of a Plano or an audio that changed since the plan are stale, and a file already there is never overwritten', needsFfmpeg, () => {
  const stale = readyToRender();
  fakeParts(stale);
  const planoFile = inVideo(stale.video, 'plano.json');
  fs.writeFileSync(planoFile, `${fs.readFileSync(planoFile, 'utf8')}\n`);
  assert.equal(join(stale.dir).reason, 'stale-partes');

  const beforeTheClosing = readyToRender();
  fakeParts(beforeTheClosing);
  const partsFile = inVideo(beforeTheClosing.video, 'construcao/partes.json');
  const { fechamento, ...older } = JSON.parse(fs.readFileSync(partsFile, 'utf8'));
  assert.equal(fechamento, 30);
  fs.writeFileSync(partsFile, JSON.stringify(older));
  assert.equal(join(beforeTheClosing.dir).reason, 'stale-partes');

  const reframed = readyToRender();
  fakeParts(reframed);
  fs.mkdirSync(inVideo(reframed.video, 'construcao'), { recursive: true });
  fs.writeFileSync(inVideo(reframed.video, 'construcao/enquadramento.json'), '{"cenas": {"1": {"modo": "inteiro"}}}\n');
  assert.equal(join(reframed.dir).reason, 'stale-partes');

  const taken = readyToRender();
  fakeParts(taken);
  fs.mkdirSync(path.dirname(inVideo(taken.video, DESTINO)), { recursive: true });
  fs.writeFileSync(inVideo(taken.video, DESTINO), 'dela');
  assert.equal(join(taken.dir).reason, 'destino-exists');
  assert.equal(fs.readFileSync(inVideo(taken.video, DESTINO), 'utf8'), 'dela');

  const outside = readyToRender();
  assert.equal(join(outside.dir, '../fora.mp4').reason, 'invalid-destino');
});

test('the plan of the chunks needs the shots to have their files, recorded in the Registro de licenças, and the audio mixed', needsFfmpeg, () => {
  const noFile = fixture({ assets: { 'verde.png': '#20A060' } });
  mix(noFile.dir);
  const missing = plan(noFile.dir);
  assert.equal(missing.reason, 'missing-assets');
  assert.deepEqual(missing.cenas, [{ cena: 2, tipo: 'arquivo', ativo: 'ativos/azul.png' }]);

  const loose = fixture({ recorded: false });
  mix(loose.dir);
  const unrecorded = plan(loose.dir);
  assert.equal(unrecorded.reason, 'unrecorded-assets');
  assert.deepEqual(unrecorded.cenas.map(({ cena }) => cena), [1, 2]);

  const silent = fixture();
  assert.equal(plan(silent.dir).reason, 'not-mixed');
});

const FOOTAGE = { ...SHOTS[1], midia: 'video', registro: 'acontecimento', gravadoEm: '2015', ativo: 'ativos/azul.mp4' };

function withClip(size, seconds, framing, clip = FOOTAGE) {
  const prepared = fixture({ cenas: [SHOTS[0], clip], assets: { 'verde.png': '#20A060' }, recorded: false });
  ffmpeg('-f', 'lavfi', '-i', `color=c=blue:s=${size}:r=30:d=${seconds}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', inVideo(prepared.video, clip.ativo));
  recordAsset(prepared.dir, SHOTS[0].ativo, 1);
  recordAsset(prepared.dir, clip.ativo, 2);
  fs.mkdirSync(inVideo(prepared.video, 'construcao'), { recursive: true });
  if (framing) fs.writeFileSync(inVideo(prepared.video, 'construcao/enquadramento.json'), JSON.stringify({ cenas: { 2: framing } }));
  mix(prepared.dir);
  return prepared;
}

test('the plan of the chunks refuses an archive clip that would freeze before its shot ends or blur stretched over the frame', needsFfmpeg, () => {
  const short = plan(withClip('1920x1080', 0.5).dir);
  assert.equal(short.reason, 'clips-not-ready');
  assert.deepEqual(short.cenas.map(({ cena, ativo, problema }) => [cena, ativo, problema]), [[2, 'ativos/azul.mp4', 'clip-too-short']]);

  const small = plan(withClip('640x360', 2.5).dir);
  assert.deepEqual(small.cenas.map(({ problema, escalaMaxima }) => [problema, escalaMaxima]), [['clip-too-enlarged', 0.66]]);

  assert.equal(plan(withClip('640x360', 2.5, { modo: 'inteiro', escala: 0.6 }).dir).planned, true);
  assert.equal(plan(withClip('1920x1080', 2.5).dir).planned, true);
});

test('a 3D clip a Short shows for longer than it lasts is refused like an archive one', needsFfmpeg, () => {
  const {
    inicio, fim, visual, gatilho,
  } = SHOTS[1];
  const drawn = {
    tipo: 'animacao', nivel: 'explicativa', modelo: 'barco', entende: 'o barco vira', medidas: ['24 m (laudo, p. 3)'], inicio, fim, visual, gatilho, ativo: 'ativos/azul.mp4',
  };

  const short = plan(withClip('1920x1080', 0.5, undefined, drawn).dir);

  assert.deepEqual([short.reason, short.cenas.map(({ cena, problema }) => [cena, problema])], ['clips-not-ready', [[2, 'clip-too-short']]]);
  assert.equal(plan(withClip('1920x1080', 2.5, undefined, drawn).dir).planned, true);
});

test('the plan splits the Narração into chunks of equal frames, the last one shorter, and clears the chunks of an earlier plan', needsFfmpeg, () => {
  const prepared = fixture();
  mix(prepared.dir);
  const old = inVideo(prepared.video, 'construcao/partes/parte-01.mp4');
  fs.mkdirSync(path.dirname(old), { recursive: true });
  fs.writeFileSync(old, 'de um plano antigo');
  const out = plan(prepared.dir, 50);
  assert.deepEqual(out.partes.map(({ n, quadros, total }) => [n, quadros, total]), [[1, '0-49', 50], [2, '50-99', 50], [3, '100-119', 20]]);
  assert.equal(out.composicao, 'NarradoLongo');
  assert.equal(out.quadros, 120);
  assert.equal(fs.existsSync(old), false);
});

test('a whole Narrado build, cards and photos rendered in one chunk, passes the QC técnico as the Narrado Vídeo it is', needsRender, async () => {
  const cenas = [
    { tipo: 'cartao', inicio: 0, fim: 4, visual: 'cartão da data', texto: 'Dia 1', gatilho: { indice: 0, palavra: 'palavra0' } },
    { tipo: 'arquivo', inicio: 4, fim: 8, visual: 'fotografia', fonte: 'wikimedia-commons', busca: 'x', ativo: 'ativos/foto.png', gatilho: { indice: 8, palavra: 'palavra8' } },
  ];
  const { dir } = videoComRender({
    duracao: 8, cenas, assets: { 'foto.png': 'textured' }, kit: { ...QUIET_KIT, canal: { template: { planosPorMinuto: 15, loudnessLufs: -16 } } },
  });
  assert.equal(mix(dir).mixed, true);
  const planned = run('partes-do-render', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe).out;
  assert.equal(planned.planned, true, JSON.stringify(planned));
  assert.equal(planned.partes.length, 1);
  await runAnswered(askRenderCommands(dir, PROJETO, VIDEO, { partes: true }));
  assert.equal(join(dir).joined, true);
  const judged = run('qc', dir, PROJETO, VIDEO, DESTINO, tools.ffmpeg, tools.ffprobe).out;
  assert.equal(judged.passed, true, JSON.stringify(judged.problemas));
  assert.equal(judged.medidas.render.largura, 1920);
  assert.equal(judged.medidas.render.fps, 30);
});

test('a chunk size that is not a whole number above 0, or another input, is refused before anything is planned', needsFfmpeg, () => {
  const prepared = fixture();
  mix(prepared.dir);
  const refused = (input) => run('partes-do-render', prepared.dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe, input).out;
  assert.deepEqual([refused('{"quadrosPorParte": 0}').reason, refused('{"quadrosPorParte": 0}').message], ['invalid-request', 'quadrosPorParte must be a whole number above 0']);
  assert.equal(refused('{"quadrosPorParte": 1.5}').reason, 'invalid-request');
  assert.equal(refused('{"partes": 2}').message, 'partes is not an input of the plan (quadrosPorParte)');
  assert.equal(fs.existsSync(inVideo(prepared.video, 'construcao/partes.json')), false);
});

// `montar-esboco`: the whole story in time from drawings, recorded lines and music, before anything is paid
// for, and the same story with the shots already accepted in place.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { canalAprovado, cleanup, projetoDir, run } from './support/narrado.mjs';
import { PROJETO, VIDEO, ok, videoDir } from './support/ficcao.mjs';
import {
  aprovar, aprovarGasto, arquivo, avaliar, gastar, gravar, ler, parecer, prontoParaGerar, roteiroAprovado, situacaoDe,
} from './support/producao.mjs';
import { ffmpeg, meanVolumeOf, needsFfmpeg, pixelsNear, streamsOf, tools } from './support/tools.mjs';

after(cleanup);

const montar = (dir, ...mode) => run('montar-esboco', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe, ...mode).out;
const image = (file, color) => ffmpeg('-f', 'lavfi', '-i', `color=c=${color}:s=320x180`, '-frames:v', '1', file);
const tone = (file, seconds) => ffmpeg('-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`, '-af', 'volume=12dB', file);

test('a story without its shots, or of another kind of Projeto, has no sketch to build', () => {
  const dir = roteiroAprovado();
  assert.equal(run('montar-esboco', dir, PROJETO, VIDEO, 'ffmpeg', 'ffprobe').out.reason, 'no-shots');
  assert.equal(run('montar-esboco', dir, PROJETO, VIDEO, 'ffmpeg', 'ffprobe', 'outra').out.reason, 'invalid-input');
  assert.equal(run('montar-esboco', canalAprovado(), 'Canal', 'x', 'ffmpeg', 'ffprobe').out.built, false);
});

test('the sketch holds every shot for its time, with lines and music in place, and she approves that file', needsFfmpeg, () => {
  const dir = prontoParaGerar();
  const video = videoDir(dir);
  const projeto = projetoDir(dir, PROJETO);
  arquivo(video, 'esboco/leia.txt');
  image(path.join(video, 'esboco', 'P001.png'), 'red');
  image(path.join(projeto, 'personagens', 'Garoa', 'imagens', 'rosto.png'), 'blue');
  tone(path.join(video, 'falas', 'F01.mp3'), 1.9);
  tone(path.join(video, 'falas', 'F02.mp3'), 1.8);
  tone(path.join(projeto, 'trilha', 'farol-calmo.wav'), 6);

  const esboco = montar(dir);
  assert.equal(esboco.built, true, JSON.stringify(esboco));
  assert.equal(esboco.arquivo, 'esboco/esboco-01.mp4');
  assert.deepEqual([esboco.comVozes, esboco.comTrilha, esboco.registrado], [true, true, true]);
  assert.deepEqual([esboco.semDesenho, esboco.semVoz, esboco.semMusica, esboco.gerados], [['P003'], [], [], []]);
  const file = path.join(video, esboco.arquivo);
  const [picture] = streamsOf(file).filter(({ codec_type: type }) => type === 'video');
  assert.deepEqual([picture.width, picture.height, Number(picture.nb_frames)], [1280, 720, 288]);
  const still = (at) => {
    const name = path.join(video, 'esboco', `quadro-${at}.png`);
    ffmpeg('-ss', String(at), '-i', file, '-frames:v', '1', '-s', '160x90', name);
    return name;
  };
  const all = 160 * 90;
  assert.ok(pixelsNear(still(2), '#ff0000') > all * 0.9, 'P001 shows its own drawing');
  assert.ok(pixelsNear(still(7), '#0000ff') > all * 0.9, 'P002 shows the reference it names');
  assert.ok(meanVolumeOf(file, 7, 9) < -60 && meanVolumeOf(file, 3, 5) > -45, 'the music plays while its file lasts');

  // Real pictures and sounds took the place of the ones she had approved, so each is asked again.
  assert.equal(ler(dir, 'esboco', VIDEO).conteudo.arquivo, esboco.arquivo);
  assert.equal(situacaoDe(dir, 'esboco'), 'desatualizado');
  ok(run('aprovar-ficha', dir, PROJETO, 'Garoa'), 'approved');
  ok(aprovar(dir, 'trilha', ['farol/calmo']), 'approved');
  for (const registro of ['falas', 'esboco', 'decupagem']) ok(aprovar(dir, registro, 'todos', VIDEO), 'approved');
  ok(parecer(dir, { olhar: 'prontidao', alvo: 'tudo' }, VIDEO), 'registered');
  const { aprovacao } = aprovarGasto(dir, { alvos: ['plano:P002'], estimado: 25 }, VIDEO);
  const take = gastar(dir, { aprovacao, alvo: 'plano:P002', arquivo: `videos/${VIDEO}/gerados/P002_1.mp4`, valor: 25 });
  assert.equal(take.authorized, true, JSON.stringify(take));
  ffmpeg('-f', 'lavfi', '-i', 'color=c=lime:s=640x360:d=3:r=30', '-pix_fmt', 'yuv420p', take.destino);
  ok(parecer(dir, { olhar: 'tomada', alvo: take.tomada }), 'registered');
  assert.equal(avaliar(dir, { tomada: take.tomada, veredito: 'aceita', cobrado: 25 }).judged, true);
  // A look at how far the episode is never touches the sketch she approved.
  const previa = montar(dir, 'previa');
  assert.deepEqual([previa.built, previa.arquivo, previa.gerados], [true, 'esboco/previa-01.mp4', ['P002']]);
  assert.equal(situacaoDe(dir, 'esboco'), 'pronto');
  assert.equal(ler(dir, 'esboco', VIDEO).conteudo.arquivo, esboco.arquivo);
});

test('without recorded lines or music the sketch is built and says what is still silent', needsFfmpeg, () => {
  const dir = roteiroAprovado();
  ok(gravar(dir, 'decupagem', { planos: { P001: { cena: 'C01', inicio: 0, fim: 5 }, P002: { cena: 'C02', inicio: 5, fim: 10 } } }, VIDEO), 'saved');
  const esboco = montar(dir);
  assert.equal(esboco.built, true, JSON.stringify(esboco));
  assert.deepEqual([esboco.duracaoSeg, esboco.comVozes, esboco.comTrilha, esboco.semVoz], [10, false, false, ['F01', 'F02']]);
  assert.deepEqual(esboco.semDesenho, ['P001', 'P002']);
});

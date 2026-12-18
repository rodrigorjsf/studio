import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, gravadoAprovado, run } from './support/narrado.mjs';
import {
  PROJETO, VIDEO, recordAsset, videoPlanejando,
} from './support/construcao.mjs';
import {
  needsFfmpeg, solidImage, streamsOf, texturedImage, tools,
} from './support/tools.mjs';

after(cleanup);

const miniatura = (dir, request, programs = [tools.ffmpeg, tools.ffprobe], video = VIDEO) => run('miniatura', dir, PROJETO, video, JSON.stringify(request), ...programs);

function fixture() {
  const prepared = videoPlanejando({ duracao: 6 });
  texturedImage(path.join(prepared.video, 'gerados', 'miniatura-1.jpg'), '1376x768');
  solidImage(path.join(prepared.video, 'ativos', 'retrato.png'), '#7A5C3A', '800x600');
  return prepared;
}

const cornerLuma = (file) => {
  const r = spawnSync(tools.ffmpeg, ['-v', 'error', '-i', file, '-vf', 'crop=16:16:0:0,format=gray,scale=1:1', '-f', 'rawvideo', '-'], { encoding: 'buffer' });
  assert.equal(r.status, 0, String(r.stderr));
  return r.stdout[0];
};

const sizeOf = (file) => {
  const [stream] = streamsOf(file, 'width,height');
  return { width: stream.width, height: stream.height };
};

test('a generated image becomes thumbnail 2 of the Entrega, fitted to 1280 by 720', needsFfmpeg, () => {
  const { dir, video } = fixture();
  const { code, out } = miniatura(dir, { numero: 2, origem: 'gerada', arquivo: 'gerados/miniatura-1.jpg' });

  assert.equal(code, 0);
  assert.equal(out.made, true, JSON.stringify(out));
  assert.equal(out.arquivo, 'entrega/miniatura-2.jpg');
  assert.deepEqual(sizeOf(path.join(video, 'entrega', 'miniatura-2.jpg')), { width: 1280, height: 720 });
  assert.equal(out.bytes, fs.statSync(path.join(video, 'entrega', 'miniatura-2.jpg')).size);
  assert.ok(out.bytes < 2 * 1024 * 1024);
  assert.equal(fs.existsSync(path.join(video, 'gerados', 'miniatura-1.jpg')), true);
});

test('a Kit with no thumbnail style gives the same file as the command gave before styles existed', needsFfmpeg, () => {
  const { dir, video } = fixture();
  const { out } = miniatura(dir, { numero: 2, origem: 'gerada', arquivo: 'gerados/miniatura-1.jpg' });
  const reference = path.join(path.dirname(dir), 'referencia.jpg');
  const drawn = spawnSync(tools.ffmpeg, [
    '-v', 'error', '-y', '-i', path.join(video, 'gerados', 'miniatura-1.jpg'),
    '-vf', 'scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720',
    '-pix_fmt', 'yuvj420p', '-frames:v', '1', '-c:v', 'mjpeg', '-q:v', '3', '-f', 'image2', reference,
  ], { encoding: 'utf8' });

  assert.equal(drawn.status, 0, drawn.stderr);
  assert.equal(out.made, true, JSON.stringify(out));
  assert.equal('layout' in out || 'frase' in out, false);
  assert.deepEqual(fs.readFileSync(path.join(video, 'entrega', 'miniatura-2.jpg')), fs.readFileSync(reference));
});

test('an archive photo of a 4:3 frame is cropped to 16:9 and treated: its corners are darker than the plain fit of the same image', needsFfmpeg, () => {
  const { dir, video } = fixture();
  recordAsset(dir, 'ativos/retrato.png', 1);
  solidImage(path.join(video, 'gerados', 'retrato-plano.png'), '#7A5C3A', '800x600');
  const fitted = miniatura(dir, { numero: 3, origem: 'gerada', arquivo: 'gerados/retrato-plano.png' });
  const treated = miniatura(dir, { numero: 2, origem: 'arquivo', arquivo: `videos/${VIDEO}/ativos/retrato.png` });

  assert.equal(fitted.out.made, true, JSON.stringify(fitted.out));
  assert.equal(treated.out.made, true, JSON.stringify(treated.out));
  assert.deepEqual(sizeOf(path.join(video, 'entrega', 'miniatura-2.jpg')), { width: 1280, height: 720 });
  assert.deepEqual(sizeOf(path.join(video, 'entrega', 'miniatura-3.jpg')), { width: 1280, height: 720 });
  assert.ok(cornerLuma(path.join(video, 'entrega', 'miniatura-2.jpg')) < cornerLuma(path.join(video, 'entrega', 'miniatura-3.jpg')) - 10);
});

test('the archive photo used as a thumbnail gets a placement, so its credit line reaches the description', needsFfmpeg, () => {
  const { dir } = fixture();
  recordAsset(dir, 'ativos/retrato.png', 1);
  const { out } = miniatura(dir, { numero: 1, origem: 'arquivo', arquivo: `videos/${VIDEO}/ativos/retrato.png` });

  assert.equal(out.registro, 'L001');
  const credits = run('bloco-de-creditos', dir, PROJETO, VIDEO).out;
  assert.deepEqual(credits.linhas, ['Imagem 1, domínio público']);
  const registro = JSON.parse(fs.readFileSync(path.join(dir, 'projetos', PROJETO, 'licencas.json'), 'utf8'));
  assert.deepEqual(registro.entradas[0].colocacoes.map(({ onde }) => onde), ['cena 1', 'miniatura 1']);
});

test('an archive photo that is not in the Registro de licenças is refused and nothing is written', needsFfmpeg, () => {
  const { dir, video } = fixture();
  const out = miniatura(dir, { numero: 1, origem: 'arquivo', arquivo: `videos/${VIDEO}/ativos/retrato.png` }).out;

  assert.equal(out.made, false);
  assert.equal(out.reason, 'unrecorded-asset');
  assert.equal(fs.existsSync(path.join(video, 'entrega')), false);
});

test('an archive photo changed after it was recorded is refused like an unrecorded one', needsFfmpeg, () => {
  const { dir, video } = fixture();
  recordAsset(dir, 'ativos/retrato.png', 1);
  solidImage(path.join(video, 'ativos', 'retrato.png'), '#101010', '800x600');

  assert.equal(miniatura(dir, { numero: 1, origem: 'arquivo', arquivo: `videos/${VIDEO}/ativos/retrato.png` }).out.reason, 'unrecorded-asset');
});

test('making a slot again replaces its thumbnail', needsFfmpeg, () => {
  const { dir, video } = fixture();
  solidImage(path.join(video, 'gerados', 'verde.png'), '#20A060');
  miniatura(dir, { numero: 1, origem: 'gerada', arquivo: 'gerados/miniatura-1.jpg' });
  const before = fs.readFileSync(path.join(video, 'entrega', 'miniatura-1.jpg'));
  const again = miniatura(dir, { numero: 1, origem: 'gerada', arquivo: 'gerados/verde.png' }).out;

  assert.equal(again.made, true);
  assert.notDeepEqual(fs.readFileSync(path.join(video, 'entrega', 'miniatura-1.jpg')), before);
  assert.deepEqual(fs.readdirSync(path.join(video, 'entrega')), ['miniatura-1.jpg']);
});

test('a source that is not there, not in gerados, or not an image is refused naming the file', needsFfmpeg, () => {
  const { dir, video } = fixture();
  fs.writeFileSync(path.join(video, 'gerados', 'texto.png'), 'isto não é uma imagem');

  assert.equal(miniatura(dir, { numero: 1, origem: 'gerada', arquivo: 'gerados/nao-existe.png' }).out.reason, 'asset-not-found');
  assert.equal(miniatura(dir, { numero: 1, origem: 'gerada', arquivo: 'ativos/retrato.png' }).out.reason, 'invalid-input');
  assert.equal(miniatura(dir, { numero: 1, origem: 'gerada', arquivo: '../fora.png' }).out.reason, 'invalid-input');
  const notImage = miniatura(dir, { numero: 1, origem: 'gerada', arquivo: 'gerados/texto.png' }).out;
  assert.equal(notImage.reason, 'not-an-image');
  assert.equal(notImage.arquivo, 'gerados/texto.png');
  assert.equal(fs.existsSync(path.join(video, 'entrega', 'miniatura-1.jpg')), false);
});

for (const [name, request] of [
  ['a slot above 3', { numero: 4, origem: 'gerada', arquivo: 'gerados/miniatura-1.jpg' }],
  ['slot 0', { numero: 0, origem: 'gerada', arquivo: 'gerados/miniatura-1.jpg' }],
  ['a slot that is text', { numero: '1', origem: 'gerada', arquivo: 'gerados/miniatura-1.jpg' }],
  ['an unknown origin', { numero: 1, origem: 'ia', arquivo: 'gerados/miniatura-1.jpg' }],
  ['no file', { numero: 1, origem: 'gerada' }],
  ['a field it does not take', { numero: 1, origem: 'gerada', arquivo: 'gerados/miniatura-1.jpg', tratar: false }],
]) {
  test(`the request is refused as invalid-input with ${name}`, needsFfmpeg, () => {
    const { dir } = fixture();
    const out = miniatura(dir, request).out;
    assert.equal(out.made, false);
    assert.equal(out.reason, 'invalid-input');
  });
}

test('without ffmpeg the command says so and writes nothing', () => {
  const { dir, video } = videoPlanejando({ duracao: 6 });
  fs.mkdirSync(path.join(video, 'gerados'), { recursive: true });
  fs.writeFileSync(path.join(video, 'gerados', 'miniatura-1.jpg'), 'imagem gerada');

  assert.equal(miniatura(dir, { numero: 1, origem: 'gerada', arquivo: 'gerados/miniatura-1.jpg' }, ['', '']).out.reason, 'no-ffmpeg');
  assert.equal(fs.existsSync(path.join(video, 'entrega')), false);
});

test('a Vídeo of a Gravado Projeto has no thumbnail command', needsFfmpeg, () => {
  const { dir } = fixture();
  gravadoAprovado(dir, 'Minha Empresa');
  const gravacao = path.join(path.dirname(dir), 'gravação.mp4');
  fs.writeFileSync(gravacao, 'vídeo gravado pela Criadora');
  assert.equal(run('novo-video', dir, 'Minha Empresa', 'Dica', gravacao).out.created, true);
  const out = run('miniatura', dir, 'Minha Empresa', 'Dica', JSON.stringify({ numero: 1, origem: 'gerada', arquivo: 'gerados/a.png' }), tools.ffmpeg, tools.ffprobe).out;

  assert.equal(out.reason, 'not-narrado');
});

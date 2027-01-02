import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanup, projetoDir, run } from './support/narrado.mjs';
import {
  MINIATURAS, PROJETO, VIDEO, claimsOf, folha, manySources, videoParaEmbalar, writeDossie,
} from './support/folha.mjs';
import { PLAIN_PACKAGING, approveCost, register } from './support/embalagem.mjs';
import { loggingFfmpeg } from './support/ffmpeg-log.mjs';
import { giveKitStyle, recordThumbnails } from './support/miniatura.mjs';
import {
  ffmpeg, loudnessOf, needsFfmpeg, tools,
} from './support/tools.mjs';

after(cleanup);

// The Narração of the fixture, 6 s, and the second of closing after it, which a Short does not have.
const SECONDS = 7;
const TARGET_LUFS = -16;
const ONE_BEAT = [{ titulo: 'Abertura', palavras: 12 }];
let root;
let tone;

before(() => {
  if (needsFfmpeg.skip) return;
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio entrega narrado '));
  tone = path.join(root, 'tom.wav');
  const raw = path.join(root, 'tom-bruto.wav');
  ffmpeg('-f', 'lavfi', '-i', `sine=frequency=440:duration=${SECONDS}`, '-ac', '2', '-ar', '48000', raw);
  ffmpeg('-i', raw, '-af', `volume=${TARGET_LUFS - loudnessOf(raw).integrated}dB`, tone);
});
after(() => root && fs.rmSync(root, { recursive: true, force: true }));

function aprovadoComRender() {
  const prepared = videoParaEmbalar({ beats: ONE_BEAT });
  const { video, dir } = prepared;
  fs.mkdirSync(path.join(video, 'entrega'), { recursive: true });
  ffmpeg('-f', 'lavfi', '-i', `testsrc2=s=1920x1080:r=30:d=${SECONDS}`, '-i', tone, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', path.join(video, 'entrega', 'Pompeia 16x9.mp4'));
  run('prova', dir, PROJETO, VIDEO, 'entrega/Pompeia 16x9.mp4', tools.ffmpeg, tools.ffprobe, '', '');
  return prepared;
}

const entregar = (dir) => run('entregar', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe).out;

const APPROVED_RENDER = 'revisao/v01/Pompeia 16x9.mp4';
const DELIVERED_RENDER = 'entrega/Pompeia 16x9.mp4';

function renderOfApprovedVersion() {
  const prepared = videoParaEmbalar({ beats: ONE_BEAT });
  const { video, dir } = prepared;
  const approved = path.join(video, ...APPROVED_RENDER.split('/'));
  fs.mkdirSync(path.dirname(approved), { recursive: true });
  ffmpeg('-f', 'lavfi', '-i', `testsrc2=s=1920x1080:r=30:d=${SECONDS}`, '-i', tone, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', approved);
  run('prova', dir, PROJETO, VIDEO, APPROVED_RENDER, tools.ffmpeg, tools.ffprobe, '', '');
  return { ...prepared, approved };
}

function copyToEntrega({ video, approved }) {
  const copy = path.join(video, ...DELIVERED_RENDER.split('/'));
  fs.mkdirSync(path.dirname(copy), { recursive: true });
  fs.copyFileSync(approved, copy);
  return copy;
}

function changeOneByte(file) {
  const bytes = fs.readFileSync(file);
  const at = bytes.indexOf('Lavf') + 'Lavf'.length;
  bytes[at] = bytes[at] === 0x39 ? 0x38 : bytes[at] + 1;
  fs.writeFileSync(file, bytes);
}

function addShort(dir, name, { status = 'Entregue', longo = VIDEO, mp4 = true, texto = null } = {}) {
  const folder = path.join(projetoDir(dir, PROJETO), 'videos', name);
  fs.mkdirSync(path.join(folder, 'entrega'), { recursive: true });
  fs.writeFileSync(path.join(folder, 'video.md'), `---\nstatus: ${status}\nrodada: 0\nnivel: 1\nvideoLongo: ${longo}\n---\n# ${name}\n`);
  if (mp4) fs.writeFileSync(path.join(folder, 'entrega', `${name} 9x16.mp4`), 'um short');
  if (texto) fs.writeFileSync(path.join(folder, 'entrega', 'texto-do-post.md'), texto);
  return folder;
}

const TEXTO_PRONTO = '# Texto do post\n\n## Shorts\n**Título:** O dia em que Pompeia parou\nUma cidade, um dia, uma nuvem. #história #pompeia\n';

test('a Narrado Vídeo with no packaging sheet is not delivered, and the refusal says to make it', needsFfmpeg, () => {
  const { dir } = aprovadoComRender();
  const out = entregar(dir);

  assert.equal(out.delivered, false);
  assert.equal(out.reason, 'no-folha');
  assert.equal(run('estado', dir).out.projetos[0].videos.find((video) => video.id === VIDEO).status, 'Aprovado');
});

test('with its sheet and thumbnails the Narrado Vídeo is delivered, and the answer carries the sheet and the thumbnails with the file', needsFfmpeg, () => {
  const { dir } = aprovadoComRender();
  assert.equal(folha(dir).out.generated, true);
  const out = entregar(dir);

  assert.equal(out.delivered, true, JSON.stringify(out));
  assert.deepEqual(out.arquivos, ['Pompeia 16x9.mp4']);
  assert.equal(out.folha, 'entrega/folha-de-publicacao.md');
  assert.deepEqual(out.miniaturas, MINIATURAS);
  assert.deepEqual(out.curtos, []);
});

test('a Narrado Entrega copied byte for byte from a proved render is delivered with that render\'s Pacote, and no Prova runs for the copy', needsFfmpeg, () => {
  const prepared = renderOfApprovedVersion();
  const { dir, video } = prepared;
  copyToEntrega(prepared);
  assert.equal(folha(dir).out.generated, true);
  const out = entregar(dir);

  assert.equal(out.delivered, true, JSON.stringify(out));
  assert.deepEqual(out.arquivos, ['Pompeia 16x9.mp4']);
  assert.deepEqual(out.pacotesHerdados, [{
    arquivo: 'Pompeia 16x9.mp4', de: APPROVED_RENDER, pacote: 'revisao/v01/prova/Pompeia 16x9.mp4/pacote.json',
  }]);
  assert.equal(fs.existsSync(path.join(video, 'entrega', 'prova')), false);
});

test('a Narrado Entrega copied byte for byte from a proved render is not decoded again by entregar', needsFfmpeg, () => {
  const prepared = renderOfApprovedVersion();
  const { dir } = prepared;
  const copy = copyToEntrega(prepared);
  assert.equal(folha(dir).out.generated, true);
  const stand = loggingFfmpeg(root);
  const out = run('entregar', dir, PROJETO, VIDEO, stand.program, tools.ffprobe).out;

  assert.equal(out.delivered, true, JSON.stringify(out));
  assert.deepEqual(out.pacotesHerdados, [{
    arquivo: 'Pompeia 16x9.mp4', de: APPROVED_RENDER, pacote: 'revisao/v01/prova/Pompeia 16x9.mp4/pacote.json',
  }]);
  assert.equal(out.problemas, undefined);
  assert.deepEqual(stand.callsOn(copy), []);
});

test('a copy that differs by one byte from the proved render is proved again before it is delivered', needsFfmpeg, () => {
  const prepared = renderOfApprovedVersion();
  const { dir, video } = prepared;
  changeOneByte(copyToEntrega(prepared));
  assert.equal(folha(dir).out.generated, true);

  const refused = entregar(dir);
  assert.deepEqual([refused.delivered, refused.reason, refused.renders], [false, 'no-prova', ['Pompeia 16x9.mp4']]);

  run('prova', dir, PROJETO, VIDEO, DELIVERED_RENDER, tools.ffmpeg, tools.ffprobe, '', '');
  const out = entregar(dir);
  assert.equal(out.delivered, true, JSON.stringify(out));
  assert.deepEqual(out.pacotesHerdados, []);
  assert.equal(fs.existsSync(path.join(video, 'entrega', 'prova', 'Pompeia 16x9.mp4', 'pacote.json')), true);
});

const sheetFromTheRecord = (dir) => run('folha-de-publicacao', dir, PROJETO, VIDEO).out;

test('a Narrado Vídeo whose sheet was made from the packaging recorded during the build is delivered as one with a sheet from a request', needsFfmpeg, () => {
  const prepared = aprovadoComRender();
  approveCost(prepared);
  assert.equal(register(prepared.dir, PLAIN_PACKAGING).registered, true);
  assert.equal(sheetFromTheRecord(prepared.dir).generated, true);
  const out = entregar(prepared.dir);

  assert.equal(out.delivered, true, JSON.stringify(out));
  assert.deepEqual(out.miniaturas, MINIATURAS);
});

test('a title the Estrategista changes at the Entrega makes the sheet stale until it is made again from the packaging, and then the Vídeo is delivered', needsFfmpeg, () => {
  const prepared = aprovadoComRender();
  const { dir } = prepared;
  approveCost(prepared);
  register(dir, PLAIN_PACKAGING);
  assert.equal(sheetFromTheRecord(dir).generated, true);
  const titulos = ['Pompeia: o que Plínio viu', ...PLAIN_PACKAGING.titulos.slice(1)];
  assert.equal(register(dir, { ...PLAIN_PACKAGING, titulos }).registered, true);
  const stale = entregar(dir);

  assert.deepEqual([stale.delivered, stale.reason, stale.motivo], [false, 'stale-folha', 'packaging-changed']);
  assert.equal(sheetFromTheRecord(dir).generated, true);
  const out = entregar(dir);
  assert.equal(out.delivered, true, JSON.stringify(out));
});

test('a Vídeo with no packaging recorded is held and delivered by the sheet of the request, as before the packaging was recorded', needsFfmpeg, () => {
  const { dir } = aprovadoComRender();
  assert.equal(folha(dir).out.generated, true);
  assert.equal(entregar(dir).delivered, true);
});

test('a source added to the Dossiê after the sheet was made makes the sheet stale, and nothing is delivered', needsFfmpeg, () => {
  const { dir, video } = aprovadoComRender();
  folha(dir);
  const document = JSON.parse(fs.readFileSync(path.join(video, 'dossie.json'), 'utf8'));
  document.afirmacoes[0].fontes.push({
    url: 'https://museu.example.org/pompeia', titulo: 'Pompeia', editora: 'Museu', data: '2001', tipo: 'primaria',
  });
  writeDossie(video, document.afirmacoes);
  const out = entregar(dir);

  assert.equal(out.delivered, false);
  assert.equal(out.reason, 'stale-folha');
  assert.equal(out.motivo, 'changed');
});

test('a Vídeo whose sources do not fit the description is delivered, and the answer names the ones with no address there', needsFfmpeg, () => {
  const { dir, video } = aprovadoComRender();
  writeDossie(video, claimsOf(manySources(41)));
  const sheet = folha(dir).out;
  assert.equal(sheet.generated, true, JSON.stringify(sheet));
  const out = entregar(dir);

  assert.equal(out.delivered, true, JSON.stringify(out));
  assert.deepEqual(out.fontesSemEndereco, sheet.fontesSemEndereco);
  assert.ok(out.fontesSemEndereco.length > 0);
});

test('a thumbnail removed after the sheet was made makes the sheet stale, naming why', needsFfmpeg, () => {
  const { dir, video } = aprovadoComRender();
  folha(dir);
  fs.rmSync(path.join(video, 'entrega', 'miniatura-2.jpg'));
  const out = entregar(dir);

  assert.equal(out.reason, 'stale-folha');
  assert.equal(out.motivo, 'thumbnails-missing');
});

test('a Short of the Vídeo that is not delivered yet holds its Entrega, even an approved one, each named with its Status', needsFfmpeg, () => {
  const { dir } = aprovadoComRender();
  folha(dir);
  addShort(dir, 'Short 1', { status: 'Entregue' });
  addShort(dir, 'Short 2', { status: 'Aprovado' });
  addShort(dir, 'Short 3', { status: 'Construção' });
  const out = entregar(dir);

  assert.equal(out.delivered, false);
  assert.equal(out.reason, 'shorts-not-ready');
  assert.deepEqual(out.pendentes, [{ video: 'Short 2', status: 'Aprovado' }, { video: 'Short 3', status: 'Construção' }]);
});

test('when its three Shorts are delivered the long Vídeo is delivered with them: their files and whether their Texto do post is ready', needsFfmpeg, () => {
  const { dir } = aprovadoComRender();
  folha(dir);
  addShort(dir, 'Short 1', { status: 'Entregue', texto: TEXTO_PRONTO });
  addShort(dir, 'Short 2', { status: 'Publicado' });
  addShort(dir, 'Short 3', { status: 'Entregue', texto: '# Texto do post\n\n## Shorts\nsem título\n' });
  const out = entregar(dir);

  assert.equal(out.delivered, true, JSON.stringify(out));
  assert.deepEqual(out.curtos, [
    { video: 'Short 1', status: 'Entregue', arquivos: ['Short 1 9x16.mp4'], textoDoPost: 'pronto' },
    { video: 'Short 2', status: 'Publicado', arquivos: ['Short 2 9x16.mp4'], textoDoPost: 'no-texto' },
    { video: 'Short 3', status: 'Entregue', arquivos: ['Short 3 9x16.mp4'], textoDoPost: 'com-problemas' },
  ]);
});

test('an archived Short and the Short of another long Vídeo do not hold the Entrega', needsFfmpeg, () => {
  const { dir } = aprovadoComRender();
  folha(dir);
  addShort(dir, 'Short velho', { status: 'Arquivado' });
  addShort(dir, 'Short de outro', { status: 'Construção', longo: 'Outro episódio' });
  const out = entregar(dir);

  assert.equal(out.delivered, true, JSON.stringify(out));
  assert.deepEqual(out.curtos, []);
});

const COLLAGE_AND_TWO = ['colagem', 'objeto-gigante', 'mapa'];

const VERTICAL_ONLY = { formato: '9:16', entregaveis: { formatos: ['9:16'] }, plataformas: ['reels'] };

function verticalAprovado({ kit = VERTICAL_ONLY, seconds = SECONDS } = {}) {
  const prepared = videoParaEmbalar({ beats: ONE_BEAT, thumbnails: [], kit });
  const { video, dir } = prepared;
  const render = 'entrega/Pompeia 9x16.mp4';
  fs.mkdirSync(path.join(video, 'entrega'), { recursive: true });
  ffmpeg('-f', 'lavfi', '-i', `testsrc2=s=1080x1920:r=30:d=${SECONDS}`, '-i', tone, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-t', String(seconds), path.join(video, ...render.split('/')));
  run('prova', dir, PROJETO, VIDEO, render, tools.ffmpeg, tools.ffprobe, '', '');
  return prepared;
}

const videoEntryOf = (dir) => run('estado', dir).out.projetos[0].videos.find((video) => video.id === VIDEO);

test('a standalone vertical Vídeo, whose Kit delivers only 9:16, is delivered with no packaging sheet and no thumbnails, and can then be published', needsFfmpeg, () => {
  const { dir, video } = verticalAprovado();
  const out = entregar(dir);

  assert.equal(out.delivered, true, JSON.stringify(out));
  assert.deepEqual(out.arquivos, ['Pompeia 9x16.mp4']);
  assert.deepEqual(['folha', 'miniaturas', 'curtos'].filter((key) => key in out), []);
  assert.deepEqual(fs.readdirSync(path.join(video, 'entrega')).filter((name) => /folha|miniatura/.test(name)), []);
  assert.equal(videoEntryOf(dir).status, 'Entregue');

  const published = run('publicar', dir, PROJETO, VIDEO, JSON.stringify({ url: 'https://www.instagram.com/reel/abc123/' })).out;
  assert.equal(published.published, true, JSON.stringify(published));
  assert.equal(videoEntryOf(dir).status, 'Publicado');
});

test('a standalone vertical Vídeo with a thumbnail style in its Kit is not asked for the thumbnails either', needsFfmpeg, () => {
  const { dir } = verticalAprovado();
  giveKitStyle(dir, COLLAGE_AND_TWO);
  const out = entregar(dir);

  assert.equal(out.delivered, true, JSON.stringify(out));
});

test('a Short, which names its long Vídeo, is delivered with no sheet and no thumbnails under a Kit that also delivers 16:9', needsFfmpeg, () => {
  const { dir, video } = verticalAprovado({ seconds: SECONDS - 1, kit: {} });
  const document = path.join(video, 'video.md');
  fs.writeFileSync(document, fs.readFileSync(document, 'utf8').replace(/^status: .*$/m, (status) => `${status}\nvideoLongo: O dia de Pompeia`));
  const out = entregar(dir);

  assert.equal(out.delivered, true, JSON.stringify(out));
  assert.deepEqual(['folha', 'miniaturas', 'curtos'].filter((key) => key in out), []);
});

test('the Kit that decides is the one the Vídeo follows: its own kit.json, and the Projeto\'s only when it has none', needsFfmpeg, () => {
  const long = verticalAprovado({ kit: {} });
  const frozen = run('editar-kit', long.dir, PROJETO, JSON.stringify(VERTICAL_ONLY)).out;
  assert.deepEqual(frozen.videosKeepingTheirKit, [VIDEO]);
  const refused = entregar(long.dir);
  assert.deepEqual([refused.delivered, refused.reason], [false, 'no-folha']);

  const vertical = verticalAprovado();
  const both = run('editar-kit', vertical.dir, PROJETO, JSON.stringify({ entregaveis: { formatos: ['16:9', '9:16'] } })).out;
  assert.deepEqual(both.videosKeepingTheirKit, [VIDEO]);
  const out = entregar(vertical.dir);
  assert.equal(out.delivered, true, JSON.stringify(out));
});

test('the Entrega of a Vídeo whose Kit has the collage and two other layouts is refused when the collage is missing, and the refusal says so', needsFfmpeg, () => {
  const { dir, video } = aprovadoComRender();
  giveKitStyle(dir, COLLAGE_AND_TWO);
  recordThumbnails(video, { 1: 'colagem', 2: 'mapa', 3: 'objeto-gigante' });
  assert.equal(folha(dir).out.generated, true);
  recordThumbnails(video, { 1: 'objeto-gigante', 2: 'mapa' });
  const out = entregar(dir);

  assert.equal(out.delivered, false);
  assert.equal(out.reason, 'collage-missing');
  assert.match(out.message, /colagem/);
  assert.equal(run('estado', dir).out.projetos[0].videos.find((candidate) => candidate.id === VIDEO).status, 'Aprovado');
});

test('with the collage among three different layouts the Entrega goes through, and the answer names the layout of each thumbnail', needsFfmpeg, () => {
  const { dir, video } = aprovadoComRender();
  giveKitStyle(dir, COLLAGE_AND_TWO);
  recordThumbnails(video, { 1: 'mapa', 2: 'colagem', 3: 'objeto-gigante' });
  assert.equal(folha(dir).out.generated, true);
  const out = entregar(dir);

  assert.equal(out.delivered, true, JSON.stringify(out));
  assert.deepEqual(out.miniaturas, MINIATURAS);
  assert.deepEqual(out.layouts.map(({ layout }) => layout), ['mapa', 'colagem', 'objeto-gigante']);
  assert.equal('layoutsFaltando' in out, false);
});

test('a Kit with fewer than three approved layouts still delivers, with a thumbnail for each of them, and the answer says which layouts are missing', needsFfmpeg, () => {
  const { dir, video } = aprovadoComRender();
  giveKitStyle(dir, ['colagem', 'mapa']);
  recordThumbnails(video, { 1: 'colagem', 2: 'mapa' });
  assert.equal(folha(dir).out.generated, true);
  const out = entregar(dir);

  assert.equal(out.delivered, true, JSON.stringify(out));
  assert.deepEqual(out.miniaturas, MINIATURAS.slice(0, 2));
  assert.deepEqual(out.layoutsFaltando, ['objeto-gigante', 'antes-e-depois', 'documento']);
});

test('a thumbnail redrawn with another layout after the sheet was made makes the sheet stale', needsFfmpeg, () => {
  const { dir, video } = aprovadoComRender();
  giveKitStyle(dir, COLLAGE_AND_TWO);
  recordThumbnails(video, { 1: 'mapa', 2: 'colagem', 3: 'objeto-gigante' });
  folha(dir);
  recordThumbnails(video, { 1: 'objeto-gigante', 2: 'colagem', 3: 'mapa' });
  const out = entregar(dir);

  assert.equal(out.delivered, false);
  assert.equal(out.reason, 'stale-folha');
  assert.equal(out.motivo, 'changed');
});

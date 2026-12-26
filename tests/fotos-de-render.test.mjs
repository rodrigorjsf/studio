import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { askRenderCommands, runAnswered } from './support/comandos.mjs';
import { batchOf } from './support/render-batch.mjs';
import { cleanup, run } from './support/narrado.mjs';
import { PROJETO, VIDEO } from './support/construcao.mjs';
import { needsShebangScripts } from './support/remotion-stand-in.mjs';
import {
  SHOT_SECONDS, photoShot, planParts, shortWithPhoto, videoWithPhotos,
} from './support/fotos.mjs';
import { SHORT } from './support/curto.mjs';
import {
  failingFfmpegScript, needsFfmpeg, needsRender, pixelsNear, solidImage, streamsOf, tools,
} from './support/tools.mjs';
import { repoRoot } from './support/narrado.mjs';

export const resourceClasses = ['render'];

after(cleanup);

const COPY_NAME = /^construcao\/fotos\/[0-9a-f]{16}-(\d+)x(\d+)\.(jpg|png)$/;
const needsStandIn = needsShebangScripts.skip ? needsShebangScripts : needsFfmpeg;
const SHOT_FRAMES = SHOT_SECONDS * 30;
const inVideo = (video, relative) => path.join(video, ...relative.split('/'));
const sizeOf = (file) => {
  const [stream] = streamsOf(file, 'width,height');
  return { largura: stream.width, altura: stream.height };
};
const copiesOf = (video) => {
  const folder = inVideo(video, 'construcao/fotos');
  return fs.existsSync(folder) ? fs.readdirSync(folder).sort() : [];
};

test('a 24 MP photo is drawn from a derived copy twice the frame wide, and its original and licence entry stay as they were', needsFfmpeg, () => {
  const { dir, video } = videoWithPhotos([{ name: 'grande.jpg', size: '6000x4000' }, { name: 'pequena.jpg', size: '1600x1066' }]);
  const original = fs.readFileSync(inVideo(video, 'ativos/grande.jpg'));
  const register = path.join(dir, 'projetos', PROJETO, 'licencas.json');
  const registerBefore = fs.readFileSync(register);

  const planned = planParts(dir);

  assert.equal(planned.planned, true, JSON.stringify(planned));
  assert.equal(planned.fotos.length, 1);
  const [photo] = planned.fotos;
  assert.equal(photo.ativo, 'ativos/grande.jpg');
  assert.match(photo.arquivo, COPY_NAME);
  assert.deepEqual([photo.largura, photo.altura, photo.original], [3840, 2560, { largura: 6000, altura: 4000 }]);
  assert.deepEqual(sizeOf(inVideo(video, photo.arquivo)), { largura: 3840, altura: 2560 });
  assert.ok(fs.readFileSync(inVideo(video, 'ativos/grande.jpg')).equals(original));
  assert.ok(fs.readFileSync(register).equals(registerBefore));
  assert.deepEqual(copiesOf(video), [path.basename(photo.arquivo)]);
});

test('a photo cut out on a collage is drawn from its own pixels, since a part of it fills the place of a whole one', needsFfmpeg, () => {
  const laid = (extra) => ({ ...photoShot('grande.jpg', 0), funcao: 'explicar', tratamento: 'colagem', ...extra });
  const copiesWith = (framing) => {
    const { dir, video } = videoWithPhotos([{ name: 'grande.jpg', size: '6000x4000' }], { cenas: [laid(), { ...photoShot('grande.jpg', 1), funcao: 'mostrar' }] });
    fs.writeFileSync(inVideo(video, 'construcao/enquadramento.json'), JSON.stringify({ cenas: { 1: framing } }));
    const planned = planParts(dir);
    assert.equal(planned.planned, true, JSON.stringify(planned));
    return planned.fotos.map(({ largura }) => largura);
  };
  assert.deepEqual(copiesWith({ nome: 'o prédio' }), [3840]);
  assert.deepEqual(copiesWith({ recorte: [[30, 30], [50, 30], [50, 60], [30, 60]] }), []);
});

test('the plan of a Vídeo with no photo above the size says so and makes no copy', needsFfmpeg, () => {
  const { dir, video } = videoWithPhotos([
    { name: 'exata.jpg', size: '3840x2560' }, { name: 'celular.jpg', size: '4000x3000' }, { name: 'pequena.jpg', size: '1600x1066' },
  ]);
  const planned = planParts(dir);
  assert.equal(planned.planned, true, JSON.stringify(planned));
  assert.deepEqual(planned.fotos, []);
  assert.deepEqual(copiesOf(video), []);
});

test('a photo is copied once per file: a second plan keeps the copy it made, and a photo two shots draw has one copy', needsFfmpeg, () => {
  const shots = [photoShot('grande.jpg', 0), photoShot('grande.jpg', 1)];
  const { dir, video } = videoWithPhotos([{ name: 'grande.jpg', size: '6000x4000' }], { cenas: shots });
  const [copy] = planParts(dir).fotos;
  const copyFile = inVideo(video, copy.arquivo);
  const made = fs.statSync(copyFile);

  const again = planParts(dir);

  const kept = fs.statSync(copyFile);
  assert.deepEqual(again.fotos.map(({ arquivo }) => arquivo), [copy.arquivo]);
  assert.deepEqual([kept.ino, kept.mtimeMs], [made.ino, made.mtimeMs]);
  assert.deepEqual(copiesOf(video), [path.basename(copy.arquivo)]);
});

const ask = (dir, request) => run('comandos-de-render', dir, PROJETO, VIDEO, JSON.stringify(request)).out;
const carriedProps = (item) => (item.propsArquivo ? JSON.parse(fs.readFileSync(item.propsArquivo, 'utf8')) : item.props ?? {});
const partPropsOf = (answer) => carriedProps(batchOf(answer.comando).videos[0]);
const stillPropsOf = (answer) => carriedProps(batchOf(answer.comando).quadros[0]);
const STILL = { arquivo: 'quadros/A.png', quadro: 30 };

function twoPhotoVideo() {
  return videoWithPhotos([{ name: 'grande.jpg', size: '6000x4000' }, { name: 'pequena.jpg', size: '1600x1066' }]);
}

test('the parts of a plan with a copy are rendered from a props file that draws the copy in the photo\'s shot and the Plano as it is elsewhere', needsFfmpeg, () => {
  const { dir, video } = twoPhotoVideo();
  const [copy] = planParts(dir).fotos;
  const answer = ask(dir, { partes: true });
  assert.equal(answer.answered, true, JSON.stringify(answer));
  const props = partPropsOf(answer);
  const plano = JSON.parse(fs.readFileSync(inVideo(video, 'plano.json'), 'utf8'));
  assert.deepEqual([props.projeto, props.video, props.formato], [PROJETO, VIDEO, null]);
  // `original` names the photo the copy was made from, whose depth a living photo is drawn with.
  assert.deepEqual(props.cenas, [{ ...plano.cenas[0], ativo: copy.arquivo, original: plano.cenas[0].ativo }, plano.cenas[1]]);
});

test('a still is drawn from the copy once the plan made one, and from the original before and when it asks for props of its own', needsFfmpeg, () => {
  const { dir, video } = twoPhotoVideo();
  const plano = JSON.parse(fs.readFileSync(inVideo(video, 'plano.json'), 'utf8'));
  const drawnBefore = stillPropsOf(ask(dir, { quadros: [STILL] }));
  assert.deepEqual(drawnBefore, { projeto: PROJETO, video: VIDEO, formato: null });

  const [copy] = planParts(dir).fotos;
  const drawnAfter = stillPropsOf(ask(dir, { quadros: [STILL] }));
  assert.deepEqual(drawnAfter.cenas.map(({ ativo }) => ativo), [copy.arquivo, plano.cenas[1].ativo]);

  const own = stillPropsOf(ask(dir, { quadros: [{ ...STILL, props: { legenda: [] } }] }));
  assert.deepEqual(own, { projeto: PROJETO, video: VIDEO, formato: null, legenda: [] });
});

test('a photo replaced after the plan makes the plan stale and its still is drawn from the new original', needsFfmpeg, () => {
  const { dir, video } = twoPhotoVideo();
  planParts(dir);
  fs.appendFileSync(inVideo(video, 'ativos/grande.jpg'), 'outra foto');
  const parts = ask(dir, { partes: true });
  assert.deepEqual([parts.answered, parts.reason], [false, 'stale-partes']);
  assert.deepEqual(stillPropsOf(ask(dir, { quadros: [STILL] })), { projeto: PROJETO, video: VIDEO, formato: null });
});

test('a copy the new plan no longer needs is discarded with it', needsFfmpeg, () => {
  const { dir, video } = twoPhotoVideo();
  const [first] = planParts(dir).fotos;
  assert.deepEqual(copiesOf(video), [path.basename(first.arquivo)]);
  fs.writeFileSync(inVideo(video, 'ativos/grande.jpg'), fs.readFileSync(inVideo(video, 'ativos/pequena.jpg')));
  run('registrar-licenca', dir, PROJETO, JSON.stringify({
    arquivo: `videos/${VIDEO}/ativos/grande.jpg`, tipo: 'imagem', fonte: 'wikimedia-commons', urls: { pagina: 'https://commons.wikimedia.org/wiki/File:Teste.png' }, licenca: 'CC0-1.0', textoDaLicenca: 'Public domain dedication', credito: 'Imagem 1, domínio público', usoComercial: true, somenteHotlink: false, modificado: false, colocacoes: [{ video: VIDEO, onde: 'cena 1' }],
  }));
  const replanned = planParts(dir);
  assert.equal(replanned.planned, true, JSON.stringify(replanned));
  assert.deepEqual(replanned.fotos, []);
  assert.deepEqual(copiesOf(video), []);
  assert.deepEqual(partPropsOf(ask(dir, { partes: true })), { projeto: PROJETO, video: VIDEO, formato: null });
});

for (const [label, photo, framing, expected] of [
  ['a wide photo is copied at the long side along its width', { size: '9000x3000' }, null, [3840, 1280]],
  ['a portrait photo is copied at the long side along its height', { size: '4000x6000' }, null, [2560, 3840]],
  ['a photo turned by its EXIF orientation is copied as it is shown', { size: '6000x4000', orientation: 6 }, null, [2560, 3840]],
  ['a panorama whose short side would be too small at that long side is copied larger, so the deepest zoom stays sharp', { size: '12000x3000' }, null, [4752, 1188]],
  ['a shot framed with a deeper zoom than the template\'s asks for a larger copy', { size: '6000x4000' }, { cenas: { 1: { zoom: 1 } } }, [3878, 2586]],
]) {
  test(label, needsFfmpeg, () => {
    const { dir, video } = videoWithPhotos([{ name: 'foto.jpg', ...photo }, { name: 'pequena.jpg', size: '1600x1066' }], { framing });
    const planned = planParts(dir);
    assert.equal(planned.planned, true, JSON.stringify(planned));
    const [copy] = planned.fotos;
    assert.deepEqual([copy.largura, copy.altura], expected);
    assert.deepEqual(sizeOf(inVideo(video, copy.arquivo)), { largura: expected[0], altura: expected[1] });
  });
}

test('a PNG photo is copied as a PNG', needsFfmpeg, () => {
  const { dir, video } = videoWithPhotos([{ name: 'foto.png', size: '6000x4000' }, { name: 'pequena.jpg', size: '1600x1066' }]);
  const [copy] = planParts(dir).fotos;
  assert.match(copy.arquivo, /\.png$/);
  assert.deepEqual(sizeOf(inVideo(video, copy.arquivo)), { largura: 3840, altura: 2560 });
});

test('a photo no one approved in the Registro de licenças stops the plan before any copy is made', needsFfmpeg, () => {
  const { dir, video } = videoWithPhotos([{ name: 'grande.jpg', size: '6000x4000' }, { name: 'pequena.jpg', size: '1600x1066' }]);
  fs.appendFileSync(inVideo(video, 'ativos/grande.jpg'), 'sem registro');
  const refused = planParts(dir);
  assert.deepEqual([refused.planned, refused.reason], [false, 'unrecorded-assets']);
  assert.deepEqual(refused.cenas.map(({ ativo }) => ativo), ['ativos/grande.jpg']);
  assert.deepEqual(copiesOf(video), []);
});

test('a Short sizes its copies for its own vertical frame', needsFfmpeg, () => {
  const { dir, video } = shortWithPhoto('9000x3000');
  const planned = planParts(dir, SHORT);
  assert.equal(planned.planned, true, JSON.stringify(planned));
  const [copy] = planned.fotos;
  assert.deepEqual([copy.largura, copy.altura], [6336, 2112]);
  assert.deepEqual(sizeOf(inVideo(video, copy.arquivo)), { largura: 6336, altura: 2112 });
});

const readTemplate = (...parts) => fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'template', 'src', '_shared', ...parts), 'utf8').replaceAll('\r\n', '\n');
const constantOf = (source, name) => Number(new RegExp(`const ${name} = ([\\d.]+);`).exec(source)[1]);

test('a copy keeps the detail the template\'s deepest zoom can show, for a photo shaped like the frame turned on its side', needsFfmpeg, () => {
  const narrado = readTemplate('narrado.tsx');
  const deepest = 1 + constantOf(narrado, 'KEN_BURNS_DRIFT') + constantOf(narrado, 'KEN_BURNS_ZOOM');
  const dimensions = readTemplate('kit.ts');
  const frame = /'16:9': \{width: (\d+), height: (\d+)\}/.exec(dimensions).slice(1).map(Number);
  const { dir } = videoWithPhotos([{ name: 'foto.jpg', size: `${frame[1] * 4}x${frame[0] * 4}` }, { name: 'pequena.jpg', size: '1600x1066' }]);
  const [copy] = planParts(dir).fotos;
  assert.ok(copy.largura >= frame[0] * deepest, `${copy.largura} px wide, the deepest zoom draws it ${frame[0] * deepest} px wide`);
});

const LAST_FRAME_OF_FIRST_SHOT = SHOT_FRAMES - 1;
const MIN_PSNR_DB = 38;
const RED = '#E63946';

function psnrBetween(first, second) {
  const compared = spawnSync(tools.ffmpeg, ['-hide_banner', '-i', first, '-i', second, '-lavfi', 'psnr', '-f', 'null', '-'], { encoding: 'utf8' });
  assert.equal(compared.status, 0, compared.stderr);
  return Number(/average:([\d.]+)/.exec(compared.stderr)[1]);
}

async function stillAt(dir, video, label) {
  const arquivo = `quadros/${label}.png`;
  await runAnswered(askRenderCommands(dir, PROJETO, VIDEO, { quadros: [{ arquivo, quadro: LAST_FRAME_OF_FIRST_SHOT }] }));
  return inVideo(video, arquivo);
}

test('a still at the deepest zoom drawn from the copy matches the one drawn from the original within 38 dB PSNR, and is drawn from the copy', needsRender, async () => {
  const { dir, video } = videoWithPhotos([{ name: 'grande.jpg', size: '6000x4000' }, { name: 'pequena.jpg', size: '1600x1066' }]);
  const fromOriginal = await stillAt(dir, video, 'original');
  const [copy] = planParts(dir).fotos;
  const fromCopy = await stillAt(dir, video, 'copia');
  const similarity = psnrBetween(fromOriginal, fromCopy);
  assert.ok(similarity >= MIN_PSNR_DB, `PSNR ${similarity} dB, the least accepted is ${MIN_PSNR_DB} dB`);

  solidImage(inVideo(video, copy.arquivo), RED, `${copy.largura}x${copy.altura}`);
  const fromRedCopy = await stillAt(dir, video, 'copia-vermelha');
  assert.equal(pixelsNear(fromRedCopy, RED, { region: { x: 560, y: 200, width: 800, height: 400 } }), 800 * 400);
});

test('the parts of a plan with a copy are rendered from the copy and joined into the Vídeo', needsRender, async () => {
  const { dir, video } = videoWithPhotos([{ name: 'grande.jpg', size: '6000x4000' }, { name: 'pequena.jpg', size: '1600x1066' }]);
  const [copy] = planParts(dir).fotos;
  solidImage(inVideo(video, copy.arquivo), RED, `${copy.largura}x${copy.altura}`);
  await runAnswered(askRenderCommands(dir, PROJETO, VIDEO, { partes: true }));
  const joined = run('juntar-render', dir, PROJETO, VIDEO, 'revisao/v01/Pompeia 16x9.mp4', tools.ffmpeg, tools.ffprobe).out;
  assert.equal(joined.joined, true, JSON.stringify(joined));
  const picture = inVideo(video, 'revisao/v01/Pompeia 16x9.mp4');
  assert.ok(pixelsNear(picture, RED, { region: { x: 560, y: 200, width: 800, height: 400 } }) >= (SHOT_FRAMES - 1) * 800 * 400);
});

test('a plan with no working ffmpeg is refused before anything is written', needsFfmpeg, () => {
  const { dir, video } = twoPhotoVideo();
  const refused = run('partes-do-render', dir, PROJETO, VIDEO, path.join(dir, 'nao-existe'), tools.ffprobe).out;
  assert.deepEqual([refused.planned, refused.reason], [false, 'no-ffmpeg']);
  assert.equal(fs.existsSync(inVideo(video, 'construcao/partes.json')), false);
});

test('a copy ffmpeg cannot draw stops the plan, names the photo and leaves no half-made copy', needsStandIn, () => {
  const { dir, video } = twoPhotoVideo();
  const failing = path.join(path.dirname(dir), 'ffmpeg-que-falha');
  fs.writeFileSync(failing, failingFfmpegScript('no space left'), { mode: 0o755 });
  const refused = run('partes-do-render', dir, PROJETO, VIDEO, failing, tools.ffprobe).out;
  assert.deepEqual([refused.planned, refused.reason, refused.ativo, refused.message], [false, 'render-copy-failed', 'ativos/grande.jpg', 'no space left']);
  assert.deepEqual(copiesOf(video), []);
  assert.equal(fs.existsSync(inVideo(video, 'construcao/partes.json')), false);
});

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  addVideo, canalAprovado, cleanup, estudio, gravadoAprovado, keepForCleanup, projetoDir, run,
} from './support/narrado.mjs';
import { sha256Of } from '../plugin/estudio/mcp/file-hash.mjs';
import { askRenderCommands, runAnswered } from './support/comandos.mjs';
import { batchOf } from './support/render-batch.mjs';
import { writeFile } from './support/folha.mjs';
import { installRemotionStandIn, needsShebangScripts } from './support/remotion-stand-in.mjs';
import { ffmpeg, needsFfmpeg, tools } from './support/tools.mjs';

after(cleanup);

const PROJETO = 'Minha Empresa';
const VIDEO = 'Dica rápida';
const CANAL = 'Minutos Finais';
const COMPOSICAO = 'minha-empresa-dica-rapida';
const OUTRA_COMPOSICAO = 'outro-video';
const VERSION_RENDER = `revisao/v01/${VIDEO} 9x16.mp4`;
const ENTREGA_RENDER = `entrega/${VIDEO} 9x16.mp4`;
const withMedia = { ...needsShebangScripts, ...needsFfmpeg };

const bytesOf = (name) => Buffer.from(`bytes of ${name}`);

const registration = (id, props) => `    <Composition id="${id}" component={Edicao} durationInFrames={60} defaultProps={${JSON.stringify(props)}} calculateMetadata={calculate} />\n`;
const editProps = { projeto: PROJETO, video: VIDEO, master: 'original/gravação.mp4', duracao: 2, formato: null, legenda: [{ texto: 'a />b', inicio: 0.2 }] };
const otherProps = { video: 'Outro vídeo', duracao: 5 };
const rootFile = (props = editProps, other = otherProps) => `import {Composition} from 'remotion';\nexport const RemotionRoot = () => (\n  <>\n${registration(OUTRA_COMPOSICAO, other)}${registration(COMPOSICAO, props)}  </>\n);\n`;

function writeEstudioSources(dir) {
  writeFile(dir, 'package.json', '{"name": "meu-estudio"}\n');
  writeFile(dir, 'remotion.config.ts', 'export {};\n');
  writeFile(dir, 'src/Root.tsx', rootFile());
  writeFile(dir, 'src/_shared/edicao.tsx', 'export const shared = 1;\n');
  writeFile(dir, `src/videos/${COMPOSICAO}/index.tsx`, 'export const Edicao = () => null;\n');
  writeFile(dir, `src/videos/${OUTRA_COMPOSICAO}/index.tsx`, 'export const Outro = () => null;\n');
}

function writeKitAssets(dir) {
  const projeto = projetoDir(dir, PROJETO);
  writeFile(projeto, 'kit/fontes/titulo.ttf', bytesOf('title font'));
  writeFile(projeto, 'kit/logo.png', bytesOf('logo'));
  const edit = { tipografia: { titulo: { arquivo: 'kit/fontes/titulo.ttf' } }, ativos: { logos: ['kit/logo.png'], fontes: ['kit/fontes/titulo.ttf'] } };
  assert.equal(run('editar-kit', dir, PROJETO, JSON.stringify(edit)).out.edited, true);
}

function recordingOf(root, { realMedia }) {
  const recording = path.join(root, 'gravação.mp4');
  if (realMedia) {
    ffmpeg('-f', 'lavfi', '-i', 'color=c=0x20a060:s=1080x1920:r=30:d=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', recording);
  } else {
    fs.writeFileSync(recording, bytesOf('her recording'));
  }
  return recording;
}

function renderOfVersion(video, recording, { realMedia }) {
  const target = path.join(video, ...VERSION_RENDER.split('/'));
  if (realMedia) ffmpeg('-i', recording, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', target);
  else fs.writeFileSync(target, bytesOf('render of v01'));
}

const APPROVED = { veredito: 'aprovado', motivos: [] };
const unanimously = { vereditos: { 'qc-tecnico': APPROVED, 'guardiao-da-marca': APPROVED, 'revisor-de-plataforma': APPROVED }, custo: { tokens: 0, segundos: 0 } };

function gravadoComVersao({ decisao = { decisao: 'aprovar' }, realMedia = false, decide = true, record = true } = {}) {
  const dir = estudio();
  installRemotionStandIn(dir, { renders: true });
  gravadoAprovado(dir, PROJETO);
  writeEstudioSources(dir);
  writeKitAssets(dir);
  const root = keepForCleanup(fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio gravado ')));
  const recording = recordingOf(root, { realMedia });
  assert.equal(run('novo-video', dir, PROJETO, VIDEO, recording).out.created, true);
  const video = path.join(projetoDir(dir, PROJETO), 'videos', VIDEO);
  const doc = path.join(video, 'video.md');
  fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replaceAll('_A preencher na entrevista._', 'Respondido.'));
  writeFile(video, 'prints/ref.png', bytesOf('print'));
  writeFile(video, 'gerados/b-roll.png', bytesOf('generated'));
  assert.equal(run('registrar-video', dir, PROJETO, VIDEO, '{"nivel": 1, "status": "Construção"}').out.recorded, true);
  const version = run('nova-versao', dir, PROJETO, VIDEO).out;
  assert.equal(version.versao, 'v01');
  renderOfVersion(video, recording, { realMedia });
  writeFile(video, 'revisao/v01/01-abertura.png', bytesOf('still'));
  if (record) assert.equal(registrarRender(dir).registered, true);
  const proof = realMedia ? [tools.ffmpeg, tools.ffprobe, '', ''] : ['', '', '', ''];
  assert.ok(run('prova', dir, PROJETO, VIDEO, VERSION_RENDER, ...proof).out.veredito);
  assert.equal(run('qc-interno', dir, PROJETO, VIDEO, JSON.stringify(unanimously)).out.recorded, true);
  assert.equal(run('abrir-revisao', dir, PROJETO, VIDEO).out.opened, true);
  if (decide) assert.equal(run('decidir-revisao', dir, PROJETO, VIDEO, JSON.stringify(decisao)).out.decided, true);
  return { dir, video, projeto: projetoDir(dir, PROJETO), recording };
}

function registrarRender(dir, versao = 'v01', composicao = COMPOSICAO) {
  return run('registrar-render', dir, PROJETO, VIDEO, versao, composicao).out;
}

const askEntrega = (dir, entrega = true) => askRenderCommands(dir, PROJETO, VIDEO, { composicao: COMPOSICAO, entrega });
const kitFormatEntry = (dir, entrega = true) => askEntrega(dir, entrega).entrega[0];
const renderedFiles = (answer) => batchOf(answer.comando).videos.map(({ arquivo }) => arquivo);

const isCopy = (entry) => 'copia' in entry;

test('a version she approved as it was is answered as a copy: the Entrega holds the same bytes and carries the version\'s Pacote', withMedia, async () => {
  const { dir, video } = gravadoComVersao({ realMedia: true });
  const answer = askEntrega(dir);
  const [entry] = answer.entrega;
  assert.deepEqual(entry.copia, { de: VERSION_RENDER, versao: 'v01' });
  assert.equal(entry.arquivo, ENTREGA_RENDER);
  assert.deepEqual(batchOf(answer.comando).copias, [{ arquivo: ENTREGA_RENDER, de: path.join(video, ...VERSION_RENDER.split('/')), destino: path.join(video, ...ENTREGA_RENDER.split('/')) }]);
  assert.equal('videos' in batchOf(answer.comando), false);
  await runAnswered(answer);
  assert.equal(sha256Of(path.join(video, ...ENTREGA_RENDER.split('/'))), sha256Of(path.join(video, ...VERSION_RENDER.split('/'))));
  const delivered = run('entregar', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe).out;
  assert.equal(delivered.delivered, true, JSON.stringify(delivered));
  assert.deepEqual(delivered.arquivos, [`${VIDEO} 9x16.mp4`]);
  assert.deepEqual(delivered.pacotesHerdados, [{
    arquivo: `${VIDEO} 9x16.mp4`,
    de: VERSION_RENDER,
    pacote: `revisao/v01/prova/${VIDEO} 9x16.mp4/pacote.json`,
  }]);
  assert.equal(fs.existsSync(path.join(video, 'entrega', 'prova')), false);
});

test('a copy that differs by one byte from the version is not delivered until it is proved', withMedia, async () => {
  const { dir, video } = gravadoComVersao({ realMedia: true });
  await runAnswered(askEntrega(dir));
  const delivered = path.join(video, ...ENTREGA_RENDER.split('/'));
  const bytes = fs.readFileSync(delivered);
  bytes[bytes.indexOf(Buffer.from('Lavf')) + 4] += 1;
  fs.writeFileSync(delivered, bytes);
  const refused = run('entregar', dir, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe).out;
  assert.deepEqual([refused.delivered, refused.reason], [false, 'no-prova']);
});

test('approving with small changes renders the Entrega again, and says why', needsShebangScripts, () => {
  const { dir } = gravadoComVersao({ decisao: { decisao: 'aprovar-com-ajustes', notas: ['Trocar "vc" por "você" na legenda'] } });
  const answer = askEntrega(dir);
  const [entry] = answer.entrega;
  assert.equal(isCopy(entry), false);
  assert.equal(entry.motivo, 'approved-with-adjustments');
  assert.deepEqual(renderedFiles(answer), [ENTREGA_RENDER]);
});

test('a version she has not decided on yet, or sent back for changes, is answered as a render with no reason', needsShebangScripts, () => {
  const pending = gravadoComVersao({ decide: false });
  assert.deepEqual(Object.keys(kitFormatEntry(pending.dir)), ['formato', 'arquivo']);
  const sentBack = gravadoComVersao({ decisao: { decisao: 'pedir-mudancas', notas: ['Legenda maior'] } });
  assert.deepEqual(Object.keys(kitFormatEntry(sentBack.dir)), ['formato', 'arquivo']);
});

test('a Vídeo with no approved version is answered with the render it always had', needsShebangScripts, () => {
  const dir = estudio();
  installRemotionStandIn(dir);
  gravadoAprovado(dir, PROJETO);
  writeEstudioSources(dir);
  const root = keepForCleanup(fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio gravado ')));
  assert.equal(run('novo-video', dir, PROJETO, VIDEO, recordingOf(root, { realMedia: false })).out.created, true);
  assert.deepEqual(Object.keys(kitFormatEntry(dir)), ['formato', 'arquivo']);
});

const SECOND_FORMAT_AND_OVERLAY = { entregaveis: { formatos: ['9:16', '16:9'], overlays: true } };

test('the other Formatos and the overlay are rendered as today beside the copy', needsShebangScripts, () => {
  const { dir } = gravadoComVersao();
  assert.equal(run('editar-kit', dir, PROJETO, JSON.stringify(SECOND_FORMAT_AND_OVERLAY)).out.edited, true);
  assert.equal(run('atualizar-kit-video', dir, PROJETO, VIDEO).out.updated, true);
  const answer = askRenderCommands(dir, PROJETO, VIDEO, { composicao: COMPOSICAO, entrega: true });
  assert.equal(answer.entrega[0].motivo, 'edit-changed');
  assert.equal(isCopy(answer.entrega[1]), false);
  assert.deepEqual(batchOf(answer.comando).videos.map(({ arquivo, codec }) => [arquivo, codec]), [[ENTREGA_RENDER, 'h264'], [`entrega/${VIDEO} 16x9.mp4`, 'h264'], [`entrega/${VIDEO} sobreposição.mov`, 'prores']]);
});

test('a Kit change her Vídeo does not follow leaves the copy; the Vídeo following the new Kit renders again', needsShebangScripts, () => {
  const { dir } = gravadoComVersao();
  assert.equal(run('editar-kit', dir, PROJETO, JSON.stringify({ cores: { destaque: '#FF0000' } })).out.edited, true);
  assert.equal(isCopy(kitFormatEntry(dir)), true);
  assert.equal(run('atualizar-kit-video', dir, PROJETO, VIDEO).out.updated, true);
  const entry = kitFormatEntry(dir);
  assert.equal(isCopy(entry), false);
  assert.deepEqual([entry.motivo, entry.mudou], ['edit-changed', ['kit']]);
});

test('a changed font file renders again', needsShebangScripts, () => {
  const { dir, projeto } = gravadoComVersao();
  fs.writeFileSync(path.join(projeto, 'kit', 'fontes', 'titulo.ttf'), bytesOf('another title font'));
  const entry = kitFormatEntry(dir);
  assert.equal(isCopy(entry), false);
  assert.deepEqual([entry.motivo, entry.mudou], ['edit-changed', ['fontes']]);
});

for (const [label, change] of [
  ['a replaced Print', ({ video }) => fs.writeFileSync(path.join(video, 'prints', 'ref.png'), bytesOf('another print'))],
  ['a replaced generated image', ({ video }) => fs.writeFileSync(path.join(video, 'gerados', 'b-roll.png'), bytesOf('another generated image'))],
  ['a replaced logo of the Kit', ({ projeto }) => fs.writeFileSync(path.join(projeto, 'kit', 'logo.png'), bytesOf('another logo'))],
  ['a replaced Master', ({ video }) => fs.writeFileSync(path.join(video, 'original', 'gravação.mp4'), bytesOf('another recording'))],
  ['a new Print', ({ video }) => writeFile(video, 'prints/novo.png', bytesOf('new print'))],
  ['a removed Print', ({ video }) => fs.rmSync(path.join(video, 'prints', 'ref.png'))],
]) {
  test(`${label} renders again`, needsShebangScripts, () => {
    const built = gravadoComVersao();
    change(built);
    const entry = kitFormatEntry(built.dir);
    assert.equal(isCopy(entry), false);
    assert.deepEqual([entry.motivo, entry.mudou], ['edit-changed', ['ativos']]);
  });
}

test('a changed composition renders again, and so does a changed template file it is built on', needsShebangScripts, () => {
  const { dir } = gravadoComVersao();
  writeFile(dir, `src/videos/${COMPOSICAO}/index.tsx`, 'export const Edicao = () => 1;\n');
  const edited = kitFormatEntry(dir);
  assert.deepEqual([edited.motivo, edited.mudou], ['edit-changed', ['composicao']]);
  writeFile(dir, `src/videos/${COMPOSICAO}/index.tsx`, 'export const Edicao = () => null;\n');
  assert.equal(isCopy(kitFormatEntry(dir)), true);
  writeFile(dir, 'src/_shared/edicao.tsx', 'export const shared = 2;\n');
  assert.deepEqual(kitFormatEntry(dir).mudou, ['composicao']);
});

test('changed props of the composition render again', needsShebangScripts, () => {
  const { dir } = gravadoComVersao();
  writeFile(dir, 'src/Root.tsx', rootFile({ ...editProps, legenda: [{ texto: 'Olá!', inicio: 0.2 }] }));
  const entry = kitFormatEntry(dir);
  assert.deepEqual([entry.motivo, entry.mudou], ['edit-changed', ['props']]);
});

test('another Vídeo of the Estúdio being registered or edited does not stop the copy', needsShebangScripts, () => {
  const { dir } = gravadoComVersao();
  writeFile(dir, 'src/Root.tsx', rootFile(editProps, { video: 'Outro vídeo', duracao: 99 }));
  writeFile(dir, `src/videos/${OUTRA_COMPOSICAO}/index.tsx`, 'export const Outro = () => 2;\n');
  writeFile(dir, 'src/videos/terceiro/index.tsx', 'export const Terceiro = () => null;\n');
  assert.equal(isCopy(kitFormatEntry(dir)), true);
});

test('a version render that is not the file the fingerprint was taken for is rendered again', needsShebangScripts, () => {
  const { dir, video } = gravadoComVersao();
  fs.writeFileSync(path.join(video, ...VERSION_RENDER.split('/')), bytesOf('a later render'));
  const entry = kitFormatEntry(dir);
  assert.equal(isCopy(entry), false);
  assert.equal(entry.motivo, 'render-changed');
});

test('a version render that is gone, or never recorded, is rendered again', needsShebangScripts, () => {
  const gone = gravadoComVersao();
  fs.rmSync(path.join(gone.video, ...VERSION_RENDER.split('/')));
  assert.equal(kitFormatEntry(gone.dir).motivo, 'no-version-render');
  const unrecorded = gravadoComVersao({ record: false });
  assert.equal(kitFormatEntry(unrecorded.dir).motivo, 'no-fingerprint');
});

test('the fingerprint is kept in the version folder with the render it was taken for', needsShebangScripts, () => {
  const { dir, video } = gravadoComVersao();
  const again = registrarRender(dir);
  assert.deepEqual([again.registered, again.versao, again.arquivo], [true, 'v01', VERSION_RENDER]);
  assert.deepEqual(Object.keys(again.fingerprint), ['composicao', 'props', 'kit', 'fontes', 'ativos']);
  const kept = JSON.parse(fs.readFileSync(path.join(video, 'revisao', 'v01', 'impressao-da-edicao.json'), 'utf8'));
  assert.deepEqual(kept.render, { arquivo: VERSION_RENDER, sha256: sha256Of(path.join(video, ...VERSION_RENDER.split('/'))) });
  assert.deepEqual(kept.partes, again.fingerprint);
});

const eventsOf = ({ stdout }) => stdout.trim().split('\n').map((line) => JSON.parse(line));

test('the answered version command renders the version and then records its edit fingerprint, in one command', needsShebangScripts, async () => {
  const { dir, video } = gravadoComVersao({ record: false });
  const answer = askRenderCommands(dir, PROJETO, VIDEO, { composicao: COMPOSICAO, versao: 'v01' });

  const events = eventsOf(await runAnswered(answer));

  assert.deepEqual(events.map(({ evento }) => evento), ['lote', 'bundle', 'render', 'registro', 'fim']);
  const rendered = path.join(video, ...VERSION_RENDER.split('/'));
  assert.equal(fs.readFileSync(rendered, 'utf8'), `render of ${COMPOSICAO} frames null`);
  const [recorded] = events.filter(({ evento }) => evento === 'registro');
  assert.deepEqual([recorded.registered, recorded.versao, recorded.arquivo], [true, 'v01', VERSION_RENDER]);
  const kept = JSON.parse(fs.readFileSync(path.join(video, 'revisao', 'v01', 'impressao-da-edicao.json'), 'utf8'));
  assert.equal(kept.render.sha256, sha256Of(rendered));
});

test('one command copies the version she approved as it was and renders the other Formato and the overlay beside the copy', needsShebangScripts, async () => {
  const { dir, video } = gravadoComVersao();
  const answer = askEntrega(dir, { formatos: ['16:9'], sobreposicao: true });
  assert.equal(isCopy(answer.entrega[0]), true);

  const events = eventsOf(await runAnswered(answer));

  assert.deepEqual(events.map(({ evento }) => evento), ['lote', 'copia', 'bundle', 'render', 'render', 'fim']);
  const delivered = (name) => path.join(video, 'entrega', name);
  assert.equal(sha256Of(delivered(`${VIDEO} 9x16.mp4`)), sha256Of(path.join(video, ...VERSION_RENDER.split('/'))));
  assert.equal(fs.readFileSync(delivered(`${VIDEO} 16x9.mp4`), 'utf8'), `render of ${COMPOSICAO} frames null`);
  assert.ok(fs.existsSync(delivered(`${VIDEO} sobreposição.mov`)));
});

for (const [label, args, reason] of [
  ['a version folder that does not exist', ['v09', COMPOSICAO], 'no-version'],
  ['a composition id that would end the shell command', ['v01', 'x; rm -rf ~'], 'invalid-request'],
  ['a version name that is not one', ['../v01', COMPOSICAO], 'invalid-request'],
  ['a composition that Root.tsx does not register', ['v01', 'nao-registrada'], 'composition-not-registered'],
]) {
  test(`recording the fingerprint of ${label} is refused as ${reason} and writes nothing`, needsShebangScripts, () => {
    const { dir, video } = gravadoComVersao({ record: false });
    const answer = run('registrar-render', dir, PROJETO, VIDEO, ...args).out;
    assert.deepEqual([answer.registered, answer.reason], [false, reason]);
    assert.equal(fs.existsSync(path.join(video, 'revisao', 'v01', 'impressao-da-edicao.json')), false);
  });
}

test('recording the fingerprint of a version whose render is missing is refused as no-render', needsShebangScripts, () => {
  const { dir, video } = gravadoComVersao({ record: false });
  fs.rmSync(path.join(video, ...VERSION_RENDER.split('/')));
  const answer = registrarRender(dir);
  assert.deepEqual([answer.registered, answer.reason], [false, 'no-render']);
});

test('a Vídeo the Projeto does not have has no fingerprint to record', needsShebangScripts, () => {
  const { dir } = gravadoComVersao({ record: false });
  const unknown = run('registrar-render', dir, PROJETO, 'Outro vídeo', 'v01', COMPOSICAO).out;
  assert.deepEqual([unknown.registered, unknown.reason], [false, 'unknown-video']);
});

test('a Narrado Vídeo is rendered in parts and has no composition whose fingerprint could be recorded', needsShebangScripts, () => {
  const dir = canalAprovado();
  addVideo(dir, CANAL, 'Tragédia', 'Construção');
  const answer = run('registrar-render', dir, CANAL, 'Tragédia', 'v01', 'NarradoLongo').out;
  assert.deepEqual([answer.registered, answer.reason], [false, 'narrado-has-no-composition']);
});

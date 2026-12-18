import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { askRenderCommands, runAnswered, runBatch } from './support/comandos.mjs';
import { PROJETO as CANAL, VIDEO as LONGO, videoFolderOf } from './support/construcao.mjs';
import { ART, ESTILO, editKit, installKitFont } from './support/miniatura.mjs';
import { SHORT, curtoEmConstrucao } from './support/curto.mjs';
import { batchOf, remotionCliRenderCommand, remotionCliStillCommand } from './support/render-batch.mjs';
import {
  cleanup, gravadoAprovado, repoRoot, run,
} from './support/narrado.mjs';
import {
  ffmpeg, needsRender, solidImage, texturedImage, tools,
} from './support/tools.mjs';

export const resourceClasses = ['render'];

after(cleanup);

const EMPRESA = 'Minha Empresa';
const DICA = 'Dica rápida';
const MASTER_SECONDS = 2;
const BUNDLER_FLAG = '--rspack';
const KIT_FONT = 'kit/fontes/Quadrada.ttf';
const KIT_LOGO = 'kit/logo.png';
const FONT_FIXTURE = path.join(repoRoot, 'tests', 'fixtures', 'fontes', 'Quadrada.ttf');
const ROOT_FILE = path.join(repoRoot, 'plugin', 'estudio', 'template', 'src', 'Root.tsx');

let fixture = null;

function gravadoWithKitFontAndLogo(dir) {
  gravadoAprovado(dir, EMPRESA);
  const projeto = path.join(dir, 'projetos', EMPRESA);
  fs.mkdirSync(path.join(projeto, 'kit', 'fontes'), { recursive: true });
  fs.copyFileSync(FONT_FIXTURE, path.join(projeto, ...KIT_FONT.split('/')));
  solidImage(path.join(projeto, ...KIT_LOGO.split('/')), '#E63946', '256x256');
  const font = { familia: 'Quadrada', arquivo: KIT_FONT };
  const edited = run('editar-kit', dir, EMPRESA, JSON.stringify({
    tipografia: { titulo: font, texto: font },
    ativos: { logos: [KIT_LOGO], fontes: [KIT_FONT] },
  })).out;
  assert.equal(edited.edited, true, JSON.stringify(edited));
  const recording = path.join(path.dirname(dir), 'gravação.mp4');
  ffmpeg('-f', 'lavfi', '-i', `color=c=0x20a060:s=1080x1920:r=30:d=${MASTER_SECONDS}`, '-f', 'lavfi', '-i', `sine=frequency=440:duration=${MASTER_SECONDS}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', recording);
  const created = run('novo-video', dir, EMPRESA, DICA, recording).out;
  assert.equal(created.created, true, JSON.stringify(created));
  return created.original;
}

function stillsOfEveryComposition(master) {
  const gravado = { projeto: EMPRESA, video: DICA, quadro: 20 };
  const edit = { projeto: EMPRESA, video: DICA, formato: null, master, duracao: MASTER_SECONDS };
  return {
    PreviaDoKit: { ...gravado, props: { projeto: EMPRESA } },
    EdicaoComLegendas: { ...gravado, props: { ...edit, legenda: [{ texto: 'Olá!', inicio: 0.2 }] } },
    QuadroDeEstilo: { ...gravado, props: { ...edit, titulo: 'Quadro de estilo' } },
    MinimalSuico: gravado,
    TerminalTecnico: gravado,
    VerticalLegendas: gravado,
    VerticalPrint: gravado,
    VerticalDados: gravado,
    Miniatura: {
      projeto: CANAL, video: LONGO, quadro: 0, props: { arte: ART, layout: 'colagem', linhas: ['Ela viu', 'tudo'] },
    },
    NarradoLongo: { projeto: CANAL, video: LONGO, quadro: 60 },
    NarradoCurto: { projeto: CANAL, video: SHORT, quadro: 30 },
  };
}

function withThumbnailStyle(dir) {
  installKitFont(dir);
  editKit(dir, { canal: { miniatura: ESTILO } });
  assert.equal(run('atualizar-kit-video', dir, CANAL, LONGO).out.updated, true);
  texturedImage(path.join(videoFolderOf(dir), ...ART.split('/')), '1280x720');
}

before(() => {
  if (needsRender.skip) return;
  const narrado = curtoEmConstrucao();
  withThumbnailStyle(narrado.dir);
  const master = gravadoWithKitFontAndLogo(narrado.dir);
  fixture = { dir: narrado.dir, cases: stillsOfEveryComposition(master) };
});

function rawPixelsOf(file) {
  const decoded = spawnSync(tools.ffmpeg, ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { encoding: 'buffer', maxBuffer: 256 * 1024 * 1024 });
  assert.equal(decoded.status, 0, String(decoded.stderr));
  return decoded.stdout;
}

function askedStill({ dir, cases }, composition, label = 'driver') {
  const { projeto, video, quadro, props } = cases[composition];
  const arquivo = `quadros/${composition}-${label}.png`;
  const answered = askRenderCommands(dir, projeto, video, { quadros: [{ arquivo, quadro, composicao: composition, props }] });
  const [still] = batchOf(answered.comando).quadros;
  return { answered, still };
}

const referenceStill = (dir, still, variant, ...flags) => {
  const output = still.destino.replace('-driver.png', `-${variant}.png`);
  return { output, comando: remotionCliStillCommand(dir, still, output, ...flags) };
};

test('the compositions this file draws are the ones the template registers', () => {
  const registered = [...fs.readFileSync(ROOT_FILE, 'utf8').matchAll(/<Composition\s+id="([^"]+)"/g)].map(([, id]) => id);
  assert.deepEqual(Object.keys(stillsOfEveryComposition('')).sort(), registered.sort());
});

for (const composition of Object.keys(stillsOfEveryComposition(''))) {
  test(`${composition} draws the same pixels with the render driver, with the Remotion CLI on the faster bundler and with webpack`, needsRender, async () => {
    const { answered, still } = askedStill(fixture, composition);
    await runAnswered(answered);
    const withRspack = referenceStill(fixture.dir, still, 'rspack', BUNDLER_FLAG);
    const withWebpack = referenceStill(fixture.dir, still, 'webpack');
    assert.ok(withRspack.comando.endsWith(BUNDLER_FLAG), withRspack.comando);
    assert.equal(withWebpack.comando.includes(BUNDLER_FLAG), false, withWebpack.comando);
    await Promise.all([withRspack, withWebpack].map(runAnswered));
    const [drivenPixels, rspackPixels, webpackPixels] = [still.destino, withRspack.output, withWebpack.output].map(rawPixelsOf);
    assert.ok(drivenPixels.length > 0);
    assert.ok(drivenPixels.equals(rspackPixels), `${composition} differs between the render driver and the Remotion CLI`);
    assert.ok(rspackPixels.equals(webpackPixels), `${composition} differs between rspack and webpack`);
  });
}

async function drivenBundle(label) {
  const { answered, still } = askedStill(fixture, 'MinimalSuico', label);
  const { stdout } = await runAnswered(answered, { seed: false });
  const events = stdout.trim().split('\n').map((line) => JSON.parse(line));
  return { bundle: events.find(({ evento }) => evento === 'bundle'), still };
}

test('a second batch of the render driver reuses the bundle of an unchanged template, and a changed template file makes a new bundle that draws the same pixels', needsRender, async () => {
  const first = await drivenBundle('primeiro');
  const second = await drivenBundle('segundo');
  assert.equal(second.bundle.reaproveitado, true);
  assert.equal(second.bundle.chave, first.bundle.chave);

  const entryPoint = path.join(fixture.dir, 'src', 'index.ts');
  const original = fs.readFileSync(entryPoint);
  fs.appendFileSync(entryPoint, '\n');
  const third = await drivenBundle('terceiro').finally(() => fs.writeFileSync(entryPoint, original));

  assert.equal(third.bundle.reaproveitado, false);
  assert.notEqual(third.bundle.chave, first.bundle.chave);
  assert.ok(fs.existsSync(path.join(fixture.dir, '.bundles', first.bundle.chave, 'index.html')));
  assert.ok(rawPixelsOf(first.still.destino).equals(rawPixelsOf(third.still.destino)));
});

const rawVideoOf = (file) => {
  const decoded = spawnSync(tools.ffmpeg, ['-v', 'error', '-i', file, '-an', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer', maxBuffer: 512 * 1024 * 1024 });
  assert.equal(decoded.status, 0, String(decoded.stderr));
  return decoded.stdout;
};

async function sameFramesAsTheCli(answer, video, reference) {
  const { codificacao } = batchOf(answer.comando);
  await runBatch(fixture.dir, { videos: [video], codificacao });
  const flags = [BUNDLER_FLAG, answer.aceleracao.flag, '--video-bitrate=8M', `--concurrency=${answer.concorrencia}`];
  await runAnswered({ comando: remotionCliRenderCommand(fixture.dir, video, reference, ...flags) });
  const [driven, referenced] = [video.destino, reference].map(rawVideoOf);
  assert.ok(driven.length > 0);
  assert.ok(driven.equals(referenced), `${video.composicao} differs between the render driver and the Remotion CLI`);
}

test('a part of a Short rendered by the render driver holds the same frames as the Remotion CLI renders with the same options', needsRender, async () => {
  const { dir } = fixture;
  assert.equal(run('mixar-audio', dir, CANAL, SHORT, tools.ffmpeg, tools.ffprobe).out.mixed, true);
  const planned = run('partes-do-render', dir, CANAL, SHORT, tools.ffmpeg, tools.ffprobe, JSON.stringify({ quadrosPorParte: 30 })).out;
  assert.equal(planned.planned, true, JSON.stringify(planned));
  const answer = askRenderCommands(dir, CANAL, SHORT, { partes: true });
  const [part] = batchOf(answer.comando).videos;
  await sameFramesAsTheCli(answer, part, path.join(path.dirname(part.destino), 'referencia-cli.mp4'));
});

test('a version of a Gravado Vídeo rendered by the render driver holds the same frames as the Remotion CLI renders with the same options', needsRender, async () => {
  const { dir, cases } = fixture;
  const answer = askRenderCommands(dir, EMPRESA, DICA, { composicao: 'EdicaoComLegendas', versao: 'v01' });
  const [version] = batchOf(answer.comando).videos;
  await sameFramesAsTheCli(answer, { ...version, props: cases.EdicaoComLegendas.props }, path.join(path.dirname(version.destino), 'referencia-cli.mp4'));
});

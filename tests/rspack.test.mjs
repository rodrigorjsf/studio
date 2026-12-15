import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { askRenderCommands, runAnswered } from './support/comandos.mjs';
import { PROJETO as CANAL, VIDEO as LONGO } from './support/construcao.mjs';
import { SHORT, curtoEmConstrucao } from './support/curto.mjs';
import {
  cleanup, gravadoAprovado, repoRoot, run,
} from './support/narrado.mjs';
import {
  ffmpeg, needsRender, solidImage, tools,
} from './support/tools.mjs';

export const resourceClasses = ['render'];

after(cleanup);

const EMPRESA = 'Minha Empresa';
const DICA = 'Dica rápida';
const MASTER_SECONDS = 2;
const BUNDLER_FLAG = ' --rspack';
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
    NarradoLongo: { projeto: CANAL, video: LONGO, quadro: 60 },
    NarradoCurto: { projeto: CANAL, video: SHORT, quadro: 30 },
  };
}

before(() => {
  if (needsRender.skip) return;
  const narrado = curtoEmConstrucao();
  const master = gravadoWithKitFontAndLogo(narrado.dir);
  fixture = { dir: narrado.dir, cases: stillsOfEveryComposition(master) };
});

function rawPixelsOf(file) {
  const decoded = spawnSync(tools.ffmpeg, ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { encoding: 'buffer', maxBuffer: 256 * 1024 * 1024 });
  assert.equal(decoded.status, 0, String(decoded.stderr));
  return decoded.stdout;
}

function answeredStill({ dir, cases }, composition, variant) {
  const { projeto, video, quadro, props } = cases[composition];
  const arquivo = `quadros/${composition}-${variant}.png`;
  const [answered] = askRenderCommands(dir, projeto, video, { quadros: [{ arquivo, quadro, composicao: composition, props }] }).quadros;
  return { ...answered, file: path.join(dir, 'projetos', projeto, 'videos', video, ...arquivo.split('/')) };
}

test('the compositions this file draws are the ones the template registers', () => {
  const registered = [...fs.readFileSync(ROOT_FILE, 'utf8').matchAll(/<Composition\s+id="([^"]+)"/g)].map(([, id]) => id);
  assert.deepEqual(Object.keys(stillsOfEveryComposition('')).sort(), registered.sort());
});

for (const composition of Object.keys(stillsOfEveryComposition(''))) {
  test(`${composition} draws the same pixels with the faster bundler as with webpack`, needsRender, async () => {
    const withRspack = answeredStill(fixture, composition, 'rspack');
    assert.ok(withRspack.comando.endsWith(BUNDLER_FLAG), withRspack.comando);
    const withWebpack = answeredStill(fixture, composition, 'webpack');
    const webpackCommand = withWebpack.comando.replace(BUNDLER_FLAG, '');
    assert.notEqual(webpackCommand, withWebpack.comando);
    await Promise.all([withRspack, { ...withWebpack, comando: webpackCommand }].map(runAnswered));
    const [rspackPixels, webpackPixels] = [withRspack, withWebpack].map(({ file }) => rawPixelsOf(file));
    assert.ok(rspackPixels.length > 0);
    assert.ok(rspackPixels.equals(webpackPixels), `${composition} differs between rspack and webpack`);
  });
}

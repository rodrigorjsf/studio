import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sha256Of } from '../plugin/estudio/mcp/file-hash.mjs';
import { runAnswered } from './support/comandos.mjs';
import { batchOf } from './support/render-batch.mjs';

export const resourceClasses = ['render'];

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pluginRoot = path.join(repoRoot, 'plugin', 'estudio');
const cli = path.join(pluginRoot, 'scripts', 'estudio.mjs');
const remotionCli = path.join(repoRoot, 'node_modules', '@remotion', 'cli', 'remotion-cli.js');

const check = spawnSync('/bin/sh', [path.join(pluginRoot, 'scripts', 'verificar.sh'), '--json', process.env.ESTUDIO_DADOS ?? '', '.'], { encoding: 'utf8' });
const { tools } = JSON.parse(check.stdout || '{"tools":{}}');
let skip = null;
if (!fs.existsSync(remotionCli)) skip = 'run `npm ci` first: the Remotion dependencies are missing';
else if (!tools.ffmpeg || !tools.ffprobe) skip = 'no provisioned ffmpeg (set ESTUDIO_DADOS to an installed plugin data folder)';
const needs = skip ? { skip } : {};

const PROJETO = 'Minha Empresa';
const VIDEO = 'Dica rápida';
const SLUG = 'minha-empresa-dica-rapida';
let root;
let estudio;
let entregue;
let arquivo;
let sobreposicao;
let versionRender;
let answeredEntrega;
let videoFolder;

function run(...args) {
  const r = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  assert.equal(r.stderr, '', `stderr: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

function probe(file) {
  const r = spawnSync(tools.ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,duration,width,height,pix_fmt', '-of', 'json', file], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout).streams;
}

// Mean loudness in dB, as ffmpeg's volumedetect measures it.
function meanVolume(file) {
  const r = spawnSync(tools.ffmpeg, ['-i', file, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
  return Number(/mean_volume: (-?[\d.]+) dB/.exec(r.stderr)?.[1]);
}

let gravacao;

function registerComposition(defaultProps) {
  const rootFile = path.join(estudio, 'src', 'Root.tsx');
  const registration = `    <Composition id="${SLUG}" component={EdicaoWithCaptions} {...DIMENSIONS['9:16']} fps={EDICAO_FPS} durationInFrames={EDICAO_FPS}
      defaultProps={${JSON.stringify({ ...defaultProps, formato: null })} satisfies EdicaoWithCaptionsProps} calculateMetadata={calculateEdicaoMetadata} />\n`;
  const text = fs.readFileSync(rootFile, 'utf8').replaceAll('\r\n', '\n');
  const anchor = '    {/* Seus vídeos entram aqui';
  assert.ok(text.includes(anchor), 'the template Root no longer has the place where a Vídeo composition is registered');
  fs.writeFileSync(rootFile, text.replace(anchor, `${registration}${anchor}`));
}

before(async () => {
  if (skip) return;
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio edição '));
  estudio = path.join(root, 'Meu Estúdio de Vídeos');
  fs.mkdirSync(estudio);
  assert.equal(run('criar', estudio).created, true);
  fs.symlinkSync(path.join(repoRoot, 'node_modules'), path.join(estudio, 'node_modules'), 'junction');
  fs.copyFileSync(path.join(repoRoot, 'tests', 'fixtures', 'estudios', 'valido', 'perfil.md'), path.join(estudio, 'perfil.md'));
  run('novo-projeto', estudio, PROJETO);
  const briefing = path.join(estudio, 'projetos', PROJETO, 'projeto.md');
  fs.writeFileSync(briefing, fs.readFileSync(briefing, 'utf8').replaceAll('_A preencher na entrevista._', 'Respondido.'));
  assert.equal(run('aprovar-kit', estudio, PROJETO).approved, true);

  // Her recording: 2 s at 30 fps, vertical, with her voice.
  gravacao = path.join(root, 'gravação.mp4');
  const made = spawnSync(tools.ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x20a060:s=1080x1920:r=30:d=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', gravacao], { encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  const novo = run('novo-video', estudio, PROJETO, VIDEO, gravacao);
  assert.equal(novo.created, true);
  assert.equal(run('registrar-video', estudio, PROJETO, VIDEO, '{"nivel": 1, "status": "Construção"}').recorded, true);

  videoFolder = path.join(estudio, 'projetos', PROJETO, 'videos', VIDEO);
  arquivo = path.join(videoFolder, 'entrega', 'Dica rápida 9x16.mp4');
  registerComposition({ projeto: PROJETO, video: VIDEO, master: novo.original, duracao: 2, legenda: [{ texto: 'Olá!', inicio: 0.2 }] });
  fs.mkdirSync(path.join(videoFolder, 'prints'), { recursive: true });
  fs.writeFileSync(path.join(videoFolder, 'prints', 'referência.png'), 'a Print she added');

  assert.equal(run('nova-versao', estudio, PROJETO, VIDEO).versao, 'v01');
  const answeredVersion = run('comandos-de-render', estudio, PROJETO, VIDEO, JSON.stringify({ composicao: SLUG, versao: 'v01' }));
  assert.equal(answeredVersion.answered, true, JSON.stringify(answeredVersion));
  await runAnswered(answeredVersion);
  versionRender = path.join(videoFolder, 'revisao', 'v01', 'Dica rápida 9x16.mp4');
  const still = spawnSync(tools.ffmpeg, ['-v', 'error', '-i', versionRender, '-frames:v', '1', path.join(videoFolder, 'revisao', 'v01', '01-abertura.png')], { encoding: 'utf8' });
  assert.equal(still.status, 0, still.stderr);
  const proved = run('prova', estudio, PROJETO, VIDEO, 'revisao/v01/Dica rápida 9x16.mp4', tools.ffmpeg, tools.ffprobe, '', '');
  assert.notEqual(proved.veredito, 'reprovado', JSON.stringify(proved));
  const approved = { veredito: 'aprovado', motivos: [] };
  const verdicts = { vereditos: { 'qc-tecnico': approved, 'guardiao-da-marca': approved, 'revisor-de-plataforma': approved }, custo: { tokens: 0, segundos: 0 } };
  assert.equal(run('qc-interno', estudio, PROJETO, VIDEO, JSON.stringify(verdicts)).recorded, true);
  assert.equal(run('abrir-revisao', estudio, PROJETO, VIDEO).opened, true);
  assert.equal(run('decidir-revisao', estudio, PROJETO, VIDEO, '{"decisao": "aprovar"}').decided, true);

  // She also asked for the overlay, to finish in another editor: transparent, as the Finalizador renders it.
  sobreposicao = path.join(path.dirname(arquivo), 'Dica rápida sobreposição.mov');
  answeredEntrega = run('comandos-de-render', estudio, PROJETO, VIDEO, JSON.stringify({ composicao: SLUG, entrega: { sobreposicao: true } }));
  assert.equal(answeredEntrega.answered, true, JSON.stringify(answeredEntrega));
  assert.deepEqual([...answeredEntrega.entrega.map(({ arquivo: file }) => file), answeredEntrega.sobreposicao.arquivo], ['entrega/Dica rápida 9x16.mp4', 'entrega/Dica rápida sobreposição.mov']);
  await runAnswered(answeredEntrega);
  entregue = run('entregar', estudio, PROJETO, VIDEO, tools.ffmpeg, tools.ffprobe);
});

after(() => {
  if (root) fs.rmSync(root, { recursive: true, force: true });
});

test('the edit lasts exactly as long as her Master, in the vertical Formato of her Kit', needs, () => {
  const picture = probe(arquivo).find((s) => s.codec_type === 'video');
  assert.ok(Math.abs(Number(picture.duration) - 2) <= 1 / 30, `lasts ${picture.duration} s, the Master 2 s`);
  assert.deepEqual([picture.width, picture.height], [1080, 1920]);
});

test('her original audio plays exactly once: one track, as loud as her recording, neither doubled nor lost', needs, () => {
  assert.equal(probe(arquivo).filter((s) => s.codec_type === 'audio').length, 1);
  // Two copies of her voice would be about 6 dB louder; a muted Master would be silence.
  const diferenca = meanVolume(arquivo) - meanVolume(gravacao);
  assert.ok(Math.abs(diferenca) <= 1.5, `the edit is ${diferenca.toFixed(1)} dB off her recording`);
});

test('the overlay she asked for is transparent, silent and as long as her Master', needs, () => {
  const streams = probe(sobreposicao);
  const picture = streams.find((s) => s.codec_type === 'video');
  assert.match(picture.pix_fmt, /^yuva/);
  assert.ok(Math.abs(Number(picture.duration) - 2) <= 1 / 30, `lasts ${picture.duration} s, the Master 2 s`);
  assert.equal(streams.filter((s) => s.codec_type === 'audio').length, 0);
});

test('the rendered edit passes the Entrega: the Vídeo is Entregue and the delivery folder is named for opening', needs, () => {
  assert.equal(entregue.delivered, true, JSON.stringify(entregue));
  assert.equal(entregue.status, 'Entregue');
  assert.deepEqual(entregue.arquivos, ['Dica rápida 9x16.mp4', 'Dica rápida sobreposição.mov']);
  assert.equal(entregue.pasta, path.dirname(arquivo));
});

test('the Entrega of a version she approved as it was is the version\'s render copied byte for byte, with its Pacote and no second Prova', needs, () => {
  const [mainFormat] = answeredEntrega.entrega;
  assert.deepEqual(mainFormat.copia, { de: 'revisao/v01/Dica rápida 9x16.mp4', versao: 'v01' });
  const batch = batchOf(answeredEntrega.comando);
  assert.deepEqual(batch.copias.map(({ arquivo: file }) => file), ['entrega/Dica rápida 9x16.mp4']);
  assert.deepEqual(batch.videos.map(({ arquivo: file }) => file), ['entrega/Dica rápida sobreposição.mov']);
  assert.equal(sha256Of(arquivo), sha256Of(versionRender));
  assert.deepEqual(entregue.pacotesHerdados, [{
    arquivo: 'Dica rápida 9x16.mp4',
    de: 'revisao/v01/Dica rápida 9x16.mp4',
    pacote: 'revisao/v01/prova/Dica rápida 9x16.mp4/pacote.json',
  }]);
  assert.equal(fs.existsSync(path.join(videoFolder, 'entrega', 'prova')), false);
});

test('the Entrega copied from the version passes the technical QC against her Master', needs, () => {
  const verdict = run('qc', estudio, PROJETO, VIDEO, 'entrega/Dica rápida 9x16.mp4', tools.ffmpeg, tools.ffprobe);
  assert.equal(verdict.passed, true, JSON.stringify(verdict.problemas));
});

test('a replaced asset makes the answer render the Entrega again, and that render passes the technical QC', needs, async () => {
  fs.writeFileSync(path.join(videoFolder, 'prints', 'referência.png'), 'another Print, replacing hers');
  const answered = run('comandos-de-render', estudio, PROJETO, VIDEO, JSON.stringify({ composicao: SLUG, entrega: true }));
  const [mainFormat] = answered.entrega;
  assert.equal('copia' in mainFormat, false);
  assert.deepEqual([mainFormat.motivo, mainFormat.mudou], ['edit-changed', ['ativos']]);
  assert.deepEqual(batchOf(answered.comando).videos.map(({ composicao }) => composicao), [SLUG]);
  await runAnswered(answered);
  const verdict = run('qc', estudio, PROJETO, VIDEO, 'entrega/Dica rápida 9x16.mp4', tools.ffmpeg, tools.ffprobe);
  assert.equal(verdict.passed, true, JSON.stringify(verdict.problemas));
});

test('the Finalizador\'s prose names when to copy the approved version and when to render the Entrega', () => {
  const prose = fs.readFileSync(path.join(pluginRoot, 'agents', 'finalizador.md'), 'utf8').replaceAll('\r\n', '\n');
  for (const named of ['`copia`', '`aprovar`', '`aprovar-com-ajustes`', 'edit fingerprint', '`approved-with-adjustments`', '`edit-changed`', '`no-version-render`', '`no-fingerprint`', '`render-changed`', '`composicao`', '`props`', '`kit`', '`fontes`', '`ativos`']) {
    assert.ok(prose.includes(named), `the Finalizador's prose does not name ${named}`);
  }
});

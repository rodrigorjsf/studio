// Seam 1 — the deterministic CLI, for renders that outlive the session that started them:
// `iniciar-trabalho` starts one and answers at once, `trabalhos` says how each stands (running,
// ended well, failed, or stopped with no mark) and waits for one, `parar-trabalho` stops one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { runWithEnv, run } from './support/narrado.mjs';
import { driverEstudio } from './support/driver-estudio.mjs';

const PROJETO = 'Minha Empresa';
const VIDEO = 'Dica rápida';
const COMPOSICAO = 'minha-empresa-dica-rapida';

function estudioComVersao() {
  const made = driverEstudio();
  fs.writeFileSync(path.join(made.estudio, 'estudio.json'), '{"schemaVersion": 1}\n');
  fs.writeFileSync(path.join(made.estudio, 'projetos', PROJETO, 'projeto.md'), '---\ntipo: gravado\n---\n');
  fs.writeFileSync(path.join(made.video, 'video.md'), '---\nstatus: Construção\nnivel: 1\n---\n');
  fs.writeFileSync(path.join(made.video, 'kit.json'), '{}');
  fs.mkdirSync(path.join(made.estudio, 'node_modules', '@remotion', 'cli'), { recursive: true });
  const cliOfRemotion = path.join(made.estudio, 'node_modules', '@remotion', 'cli', 'remotion-cli.js');
  if (!fs.existsSync(cliOfRemotion)) fs.writeFileSync(cliOfRemotion, '');
  fs.mkdirSync(path.join(made.video, 'revisao', 'v01'), { recursive: true });
  return made;
}

const PEDIDO = { composicao: COMPOSICAO, quadros: [{ arquivo: 'revisao/v01/01-abertura.png', quadro: 0 }] };
const iniciar = (estudio, pedido = PEDIDO, env = {}) => runWithEnv(env, 'iniciar-trabalho', estudio, JSON.stringify({ tipo: 'render', projeto: PROJETO, video: VIDEO, pedido })).out;
const esperar = (estudio, id, segundos = 30) => run('trabalhos', estudio, JSON.stringify({ id, esperarSegundos: segundos })).out;
const recordOf = (estudio, id) => path.join(estudio, '.trabalhos', id, 'trabalho.json');

test('a render started as a Trabalho ends after the command that started it, and its end is marked', () => {
  const { estudio, video } = estudioComVersao();
  const started = iniciar(estudio, PEDIDO, { ESTUDIO_STAND_IN_BUNDLE_MS: '1500' });
  assert.equal(started.started, true, JSON.stringify(started));
  assert.deepEqual([started.arquivos, started.minutosDoUltimo], [['revisao/v01/01-abertura.png'], null]);
  assert.equal(fs.existsSync(path.join(video, 'revisao', 'v01', '01-abertura.png')), false);
  assert.equal(esperar(estudio, started.id, 0).estado, 'rodando');
  assert.equal(iniciar(estudio).reason, 'render-running');

  const ended = esperar(estudio, started.id);
  assert.equal(ended.estado, 'terminou', JSON.stringify(ended));
  assert.match(ended.saida, /"evento":"fim"/);
  assert.equal(fs.existsSync(path.join(video, 'revisao', 'v01', '01-abertura.png')), true);
  assert.equal(typeof iniciar(estudio).minutosDoUltimo, 'number');
});

test('a render that fails is marked failed with the line that says where', () => {
  const { estudio } = estudioComVersao();
  const { id } = iniciar(estudio, PEDIDO, { ESTUDIO_STAND_IN_FAIL_FRAME: '0' });
  const ended = esperar(estudio, id);
  assert.equal(ended.estado, 'falhou');
  assert.match(ended.saida, /"evento":"falha".*the browser stopped answering/);
});

test('a render whose process is gone with no mark is read as stopped, and the same request goes on', { skip: process.platform === 'win32' }, () => {
  const { estudio } = estudioComVersao();
  const { id } = iniciar(estudio, PEDIDO, { ESTUDIO_STAND_IN_BUNDLE_MS: '20000' });
  process.kill(-JSON.parse(fs.readFileSync(recordOf(estudio, id), 'utf8')).processo, 'SIGKILL');
  const stopped = esperar(estudio, id);
  assert.deepEqual([stopped.estado, 'terminouEm' in stopped], ['parou', false]);
  assert.deepEqual(run('estado', estudio).out.trabalhos.map((job) => [job.id, job.estado]), [[id, 'parou']]);

  const again = iniciar(estudio);
  assert.equal(esperar(estudio, again.id).estado, 'terminou');
  assert.equal(run('estado', estudio).out.trabalhos, undefined);
});

test('a Trabalho is stopped on request with everything it started', () => {
  const { estudio } = estudioComVersao();
  const { id } = iniciar(estudio, PEDIDO, { ESTUDIO_STAND_IN_BUNDLE_MS: '20000' });
  assert.deepEqual([run('parar-trabalho', estudio, id).out.stopped, esperar(estudio, id, 0).estado], [true, 'cancelado']);
  assert.equal(run('parar-trabalho', estudio, id).out.reason, 'not-running');
  if (process.platform !== 'win32') assert.equal(spawnSync('pgrep', ['-f', `${estudio}.*--lote`]).stdout.toString(), '');
});

test('what the render itself would refuse starts nothing', () => {
  const { estudio } = estudioComVersao();
  assert.equal(iniciar(estudio, { partes: true }).reason, 'gravado-has-no-parts');
  for (const pedido of ['{}', JSON.stringify({ tipo: 'outro', projeto: PROJETO, video: VIDEO, pedido: {} }), JSON.stringify({ tipo: 'animar', projeto: PROJETO, video: VIDEO, pedido: {} })]) {
    assert.equal(run('iniciar-trabalho', estudio, pedido).out.reason, 'invalid-request', pedido);
  }
  assert.deepEqual(run('trabalhos', estudio).out.trabalhos, []);
  assert.equal(run('trabalhos', estudio, '{"id": "20270102-000000-render"}').out.reason, 'unknown-job');
});

test('an animation the studio refuses ends as failed, with the reason in its output', () => {
  const { estudio } = estudioComVersao();
  const { id } = run('iniciar-trabalho', estudio, JSON.stringify({
    tipo: 'animar', projeto: PROJETO, video: VIDEO, ffmpeg: 'ffmpeg', ffprobe: 'ffprobe', pedido: { cenas: [1] },
  })).out;
  const ended = esperar(estudio, id);
  assert.equal(ended.estado, 'falhou');
  assert.match(ended.saida, /"reason":/);
});

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  canalAprovado, cleanup, cli, estudio, gravadoAprovado, projetoDir, run,
} from './support/narrado.mjs';

after(cleanup);

const PROJETO = 'Minutos Finais';

const videoDir = (dir, video, projeto = PROJETO) => path.join(projetoDir(dir, projeto), 'videos', video);
const videoDoc = (dir, video) => fs.readFileSync(path.join(videoDir(dir, video), 'video.md'), 'utf8');
const videoOf = (dir, video, projeto = PROJETO) => run('estado', dir).out.projetos.find((p) => p.id === projeto).videos.find((v) => v.id === video);

function gravacao(dir, nome = 'gravação.mp4') {
  const file = path.join(path.dirname(dir), 'Downloads', nome);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'vídeo gravado pela Criadora');
  return file;
}

test('novo-video creates a Narrado Vídeo from no recording, at Ideia, with nothing of a recording in its folder', () => {
  const dir = canalAprovado();
  const { code, out } = run('novo-video', dir, PROJETO, 'Pompeia');
  assert.equal(code, 0);
  assert.deepEqual(out, {
    created: true, projeto: PROJETO, video: 'Pompeia', tipo: 'narrado', status: 'Ideia', path: 'projetos/Minutos Finais/videos/Pompeia',
  });
  assert.deepEqual(fs.readdirSync(videoDir(dir, 'Pompeia')).sort(), ['versoes-do-plugin.json', 'video.md']);

  const state = run('estado', dir).out;
  assert.deepEqual(state.errors, []);
  const video = videoOf(dir, 'Pompeia');
  assert.equal(video.status, 'Ideia');
  assert.equal(video.nivel, null);
  assert.equal(video.rodada, null);
  assert.equal(video.briefing, 'completo');
});

test('a recording given to a Narrado Vídeo is refused and creates nothing', () => {
  const dir = canalAprovado();
  const { code, out } = run('novo-video', dir, PROJETO, 'Pompeia', gravacao(dir));
  assert.equal(code, 0);
  assert.deepEqual(out, { created: false, reason: 'narrado-has-no-recording', projeto: PROJETO });
  assert.equal(fs.existsSync(path.join(projetoDir(dir, PROJETO), 'videos')), false);
});

test('a Narrado Vídeo that exists keeps its record when its name is used again', () => {
  const dir = canalAprovado();
  run('novo-video', dir, PROJETO, 'Pompeia');
  const before = videoDoc(dir, 'Pompeia');

  assert.deepEqual(run('novo-video', dir, PROJETO, 'Pompeia').out, { created: false, reason: 'already-exists', projeto: PROJETO, video: 'Pompeia' });
  assert.equal(videoDoc(dir, 'Pompeia'), before);
});

test('a Gravado Vídeo still needs its recording: without one it is refused as recording-required, and nothing is created', () => {
  const dir = estudio();
  gravadoAprovado(dir);

  const { code, out } = run('novo-video', dir, 'Minha Empresa', 'Dica rápida');
  assert.equal(code, 0);
  assert.deepEqual(out, { created: false, reason: 'recording-required', projeto: 'Minha Empresa' });
  assert.equal(fs.existsSync(path.join(projetoDir(dir, 'Minha Empresa'), 'videos')), false);
});

test('novo-video on a Projeto that does not exist is refused as unknown-projeto, not with the usage line', () => {
  const { code, out } = run('novo-video', estudio(), 'Não Existe', 'Dica rápida');
  assert.equal(code, 0);
  assert.equal(out.created, false);
  assert.equal(out.reason, 'unknown-projeto');
});

test('novo-video accepts at most the Projeto, the Vídeo and the recording', () => {
  const r = spawnSync(process.execPath, [cli, 'novo-video', canalAprovado(), PROJETO, 'Pompeia', 'a.mp4', 'extra'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(JSON.parse(r.stdout).error, /novo-video "<folder>" "<projeto>" "<vídeo>" \["<gravação>"\]/);
});

const FLOW = ['Ideia', 'Pesquisa', 'Roteiro', 'Narração', 'Planejamento', 'Construção', 'QC interno', 'Revisão', 'Ajustes', 'Aprovado', 'Entregue', 'Publicado', 'Arquivado'];

test('a Narrado Vídeo moves through Ideia, Pesquisa, Roteiro and Narração before the Plano, and estado names the next step at each', () => {
  const dir = canalAprovado();
  run('novo-video', dir, PROJETO, 'Pompeia');
  const stay = { action: 'continuar-video', projeto: PROJETO, video: 'Pompeia' };

  for (const status of FLOW) {
    const recorded = status === 'Publicado'
      ? run('publicar', dir, PROJETO, 'Pompeia', '{"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"}').out
      : run('registrar-video', dir, PROJETO, 'Pompeia', JSON.stringify({ status })).out;
    assert.equal(recorded.recorded ?? recorded.published, true, status);
    assert.equal(recorded.status, status);

    const state = run('estado', dir).out;
    assert.deepEqual(state.errors, [], status);
    assert.equal(videoOf(dir, 'Pompeia').status, status);
    const finished = ['Entregue', 'Publicado', 'Arquivado'].includes(status);
    assert.deepEqual(state.nextStep, finished ? { action: 'novo-video' } : { ...stay, status }, status);
  }
});

test('estado lists a Narrado Vídeo as waiting for her at Ideia, and at any later Status only while a Gate is open', () => {
  const dir = canalAprovado();
  run('novo-video', dir, PROJETO, 'Pompeia');
  assert.deepEqual(run('estado', dir).out.waiting, [{ projeto: PROJETO, video: 'Pompeia', status: 'Ideia' }]);
  assert.equal(videoOf(dir, 'Pompeia').waitingForCriadora, true);

  for (const status of ['Pesquisa', 'Roteiro', 'Narração']) {
    run('registrar-video', dir, PROJETO, 'Pompeia', JSON.stringify({ status }));
    assert.deepEqual(run('estado', dir).out.waiting, [], status);

    run('registrar-video', dir, PROJETO, 'Pompeia', '{"gate": "aberto"}');
    assert.deepEqual(run('estado', dir).out.waiting, [{ projeto: PROJETO, video: 'Pompeia', status }], status);
    run('registrar-video', dir, PROJETO, 'Pompeia', '{"gate": null}');
  }
});

test('a Narrado Vídeo is never put in Briefing, and a Gravado Vídeo never in a Narrado Status', () => {
  const dir = canalAprovado();
  run('novo-video', dir, PROJETO, 'Pompeia');
  const before = videoDoc(dir, 'Pompeia');
  const narrado = run('registrar-video', dir, PROJETO, 'Pompeia', '{"status": "Briefing"}').out;
  assert.deepEqual(narrado, {
    recorded: false,
    reason: 'invalid-record',
    message: `status must be one of: ${FLOW.join(', ')}`,
  });
  assert.equal(videoDoc(dir, 'Pompeia'), before);

  gravadoAprovado(dir);
  const folder = path.join(projetoDir(dir, 'Minha Empresa'), 'videos', 'Dica rápida');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'video.md'), '---\nstatus: Briefing\nnivel: 1\n---\n# Dica rápida\n');
  const gravado = run('registrar-video', dir, 'Minha Empresa', 'Dica rápida', '{"status": "Ideia"}').out;
  assert.deepEqual(gravado, {
    recorded: false,
    reason: 'invalid-record',
    message: 'status must be one of: Briefing, Planejamento, Construção, QC interno, Revisão, Ajustes, Aprovado, Entregue, Publicado, Arquivado',
  });
});

test('estado reports a Status that does not belong to the kind of the Projeto', () => {
  const dir = canalAprovado();
  run('novo-video', dir, PROJETO, 'Pompeia');
  const doc = path.join(videoDir(dir, 'Pompeia'), 'video.md');
  fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace('status: Ideia', 'status: Briefing'));

  const { errors, nextStep } = run('estado', dir).out;
  assert.deepEqual(errors, [{
    file: 'projetos/Minutos Finais/videos/Pompeia/video.md',
    message: `status "Briefing" is not one of: ${FLOW.join(', ')}`,
  }]);
  assert.deepEqual(nextStep, { action: 'corrigir-erros' });
});

test('the Pré-corte and the Zona do rosto, written for her recording, refuse a Narrado Vídeo and change nothing', () => {
  const dir = canalAprovado();
  run('novo-video', dir, PROJETO, 'Pompeia');
  const before = videoDoc(dir, 'Pompeia');
  const refusal = { reason: 'narrado-has-no-recording', projeto: PROJETO, video: 'Pompeia' };

  assert.deepEqual(run('precorte', dir, PROJETO, 'Pompeia', '{"manter": [{"inicio": 0, "fim": 1}]}', 'ffmpeg', 'ffprobe').out, { cut: false, ...refusal });
  assert.deepEqual(run('pausas', dir, PROJETO, 'Pompeia', 'ffprobe').out, { analyzed: false, ...refusal });
  assert.deepEqual(run('zona-do-rosto', dir, PROJETO, 'Pompeia').out, { measured: false, ...refusal });
  assert.equal(videoDoc(dir, 'Pompeia'), before);
  assert.deepEqual(fs.readdirSync(videoDir(dir, 'Pompeia')).sort(), ['versoes-do-plugin.json', 'video.md']);
});

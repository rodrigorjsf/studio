import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { canalAprovado, cleanup, run } from './support/narrado.mjs';
import {
  OUTRA_SERIE, PROJETO, VIDEO, elencoPronto, ficcaoAprovada, ok, roteiro, scriptFile, veredito, videoEmRoteiro, writeScript,
} from './support/ficcao.mjs';

after(cleanup);

const check = (dir) => run('roteiro-de-ficcao', dir, PROJETO, VIDEO).out;
const approve = (dir) => run('aprovar-roteiro-de-ficcao', dir, PROJETO, VIDEO).out;
const codesOf = (list) => list.map(({ codigo }) => codigo);
const changed = (change) => {
  const script = roteiro();
  change(script);
  return script;
};
const problemsOf = (dir, change) => {
  writeScript(dir, changed(change));
  return codesOf(check(dir).problemas);
};

test('a sound script is ready, with its totals and the sheets that still wait for her', () => {
  const out = check(videoEmRoteiro());
  assert.equal(out.checked, true);
  assert.equal(out.pronto, true, JSON.stringify(out.problemas));
  assert.deepEqual(out.totais, {
    duracaoSeg: 12, cenas: 3, falas: 2, palavras: 8, segundosDeVoz: 4, segundosPorEstilo: { neblina: 5, dia: 5, vinheta: 2 },
  });
  assert.deepEqual(codesOf(out.avisos), ['sheet-not-approved', 'sheet-not-approved']);
  assert.deepEqual(out.elenco, [{ nome: 'Jurema', situacao: 'rascunho' }, { nome: 'Garoa', situacao: 'rascunho' }]);
});

test('the scenes follow each other from zero to the length of the Vídeo', () => {
  const dir = videoEmRoteiro();
  assert.deepEqual(problemsOf(dir, (s) => { s.cenas[1].inicio = 6; }), ['scene-gap']);
  assert.deepEqual(problemsOf(dir, (s) => { s.duracaoSeg = 15; }), ['length-differs']);
});

test('who speaks has a sheet in the series or is a voice alone, and is in the scene when on screen', () => {
  const dir = videoEmRoteiro();
  assert.deepEqual(problemsOf(dir, (s) => { s.cenas[0].falas[1].quem = 'Estranho'; }), ['no-sheet']);
  assert.deepEqual(problemsOf(dir, (s) => { s.cenas[0].personagens = ['Garoa']; }), ['speaker-not-in-scene']);
  assert.deepEqual(problemsOf(dir, (s) => { s.vozes.push({ nome: 'Garoa' }); }), ['voice-has-sheet']);
  assert.deepEqual(problemsOf(dir, (s) => { s.serie = OUTRA_SERIE; }), ['not-in-serie']);
  assert.deepEqual(problemsOf(dir, (s) => { s.serie = 'Nenhuma'; }), ['unknown-serie', 'unknown-style', 'unknown-style']);
  assert.deepEqual(problemsOf(dir, (s) => { s.cenas[1].estilo = 'aquarela'; }), ['unknown-style']);
});

test('a line may cross the cut and never the end of the Vídeo; a fast or overlapping line is only a warning', () => {
  const dir = videoEmRoteiro();
  writeScript(dir, changed((s) => {
    s.cenas[0].falas[0].fim = 1;
    s.cenas[0].falas[1].inicio = 0.8;
  }));
  const out = check(dir);
  assert.equal(out.pronto, true);
  assert.deepEqual(codesOf(out.avisos).filter((code) => code !== 'sheet-not-approved'), ['line-too-fast', 'lines-overlap']);
  writeScript(dir, changed((s) => { s.cenas[0].falas[1].fim = 13; }));
  assert.match(check(dir).errors[0], /after the end of the Vídeo/);
});

test('a script with a wrong shape is refused with every problem named, and estado reports it', () => {
  const dir = videoEmRoteiro();
  writeScript(dir, changed((s) => {
    s.cenas[0].falas[0].modo = 'gritando';
    s.cenas[1].id = 'C01';
    s.modeloDeVideo = 'x';
  }));
  const out = check(dir);
  assert.equal(out.reason, 'invalid-roteiro');
  assert.equal(out.errors.length, 3, JSON.stringify(out.errors));
  const state = run('estado', dir).out;
  assert.equal(state.errors.length, 3);
  assert.equal(state.projetos[0].videos[0].roteiro, 'invalido');
});

test('the script is approved only with the verdict of the Crítico de roteiro on the current text, and stays in Roteiro', () => {
  const dir = videoEmRoteiro();
  assert.equal(approve(dir).reason, 'no-verdict');
  ok(veredito(dir), 'recorded');
  writeScript(dir, changed((s) => { s.titulo = 'Outro título'; }));
  assert.deepEqual(approve(dir), { approved: false, projeto: PROJETO, video: VIDEO, reason: 'verdict-outdated', critico: 'critico-de-roteiro', mudou: ['roteiro'] });
  ok(veredito(dir), 'recorded');
  const out = approve(dir);
  assert.equal(out.approved, true, JSON.stringify(out));
  assert.equal(out.status, 'Roteiro');
  assert.equal(out.gates, 1);
  assert.equal(run('estado', dir).out.projetos[0].videos[0].roteiro, 'aprovado');
  assert.equal(approve(dir).reason, 'already-approved');
});

test('a script shown to her waits for her until she approves it', () => {
  const dir = videoEmRoteiro();
  ok(veredito(dir), 'recorded');
  assert.deepEqual(run('estado', dir).out.waiting, []);
  ok(run('registrar-video', dir, PROJETO, VIDEO, '{"gate":"aberto"}'), 'recorded');
  assert.deepEqual(run('estado', dir).out.waiting, [{ projeto: PROJETO, video: VIDEO, status: 'Roteiro' }]);
  assert.equal(approve(dir).approved, true);
  assert.deepEqual(run('estado', dir).out.waiting, []);
});

test('a Ficção Vídeo can be archived', () => {
  const dir = videoEmRoteiro();
  ok(run('registrar-video', dir, PROJETO, VIDEO, '{"status":"Arquivado"}'), 'recorded');
  const { waiting, nextStep } = run('estado', dir).out;
  assert.deepEqual(waiting, []);
  assert.deepEqual(nextStep, { action: 'novo-video' });
});

test('a change after her approval makes the script stale until she approves it again', () => {
  const dir = videoEmRoteiro();
  ok(veredito(dir), 'recorded');
  assert.equal(approve(dir).approved, true);
  const script = JSON.parse(fs.readFileSync(scriptFile(dir), 'utf8'));
  script.cenas[0].falas[0].texto = 'Esse barco afundou hoje.';
  writeScript(dir, script);
  assert.equal(run('estado', dir).out.projetos[0].videos[0].roteiro, 'desatualizado');
  assert.equal(approve(dir).reason, 'verdict-outdated');
});

test('a broken rule rejects a Ficção script, and only a Ficção one', () => {
  const dir = videoEmRoteiro();
  const motivos = ['quebra-de-regra: "Esse barco afundou ontem." the series never names a wreck'];
  ok(veredito(dir, { veredito: 'reprovado', motivos }), 'recorded');
  assert.equal(approve(dir).reason, 'verdict-rejected');
  assert.equal(veredito(dir, { veredito: 'reprovado', motivos: ['chato: demais'] }).out.reason, 'invalid-turn');
  const canal = canalAprovado('Canal');
  ok(run('novo-video', canal, 'Canal', 'V'), 'created');
  const turno = { critico: 'critico-de-roteiro', veredito: 'reprovado', motivos, custo: { tokens: 1, segundos: 1 } };
  assert.equal(run('registrar-veredito', canal, 'Canal', 'V', JSON.stringify(turno)).out.reason, 'invalid-turn');
});

test('no other Crítico judges a Ficção script', () => {
  const dir = videoEmRoteiro();
  assert.equal(veredito(dir, { critico: 'verificador-de-fatos' }).out.reason, 'not-for-ficcao');
});

test('the script is approved only in Roteiro, and a missing one is named', () => {
  const dir = elencoPronto(ficcaoAprovada());
  ok(run('novo-video', dir, PROJETO, VIDEO), 'created');
  assert.equal(check(dir).reason, 'no-roteiro');
  assert.equal(run('estado', dir).out.projetos[0].videos[0].roteiro, 'ausente');
  writeScript(dir, roteiro());
  assert.deepEqual(approve(dir), { approved: false, reason: 'not-roteiro', projeto: PROJETO, video: VIDEO, status: 'Ideia' });
});

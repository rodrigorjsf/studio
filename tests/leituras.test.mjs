import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { LEITURA_CONFERIR_APOS_DIAS } from '../plugin/estudio/scripts/lib/limites.mjs';
import {
  canalAprovado, cleanup, run, runWithEnv,
} from './support/narrado.mjs';
import { json, publishedVideo } from './support/publicado.mjs';

after(cleanup);

const NARRADO = 'Minutos Finais';
const READ_AT = '2026-12-29T12:00:00.000Z';
const NOON = (date) => `${date}T12:00:00.000Z`;
const record = (dir, video, input) => assert.equal(run('registrar-desempenho', dir, NARRADO, video, json(input)).out.recorded, true);
const read = (dir, video, extra = {}) => record(dir, video, {
  visualizacoes7dias: 1240, visualizacoes28dias: 5800, retencao: 41.5, fonte: 'lida', em: READ_AT, ...extra,
});
const numbersOf = (dir) => run('historico', dir, NARRADO).out.videos.map((entry) => [entry.video, entry.desempenho, entry.desempenhoOrigem]);
const NONE = { visualizacoes7dias: null, visualizacoes28dias: null, retencao: null, ctr: null };

function channel(...videos) {
  const dir = canalAprovado(NARRADO);
  for (const video of videos) publishedVideo(dir, video);
  return dir;
}

test('esquecer-leituras deletes every number that was read and keeps every number she pasted', () => {
  const dir = channel('Pompeia', 'Herculano');
  read(dir, 'Pompeia');
  record(dir, 'Pompeia', { ctr: 5.2 });
  record(dir, 'Herculano', { visualizacoes7dias: 900 });

  const answer = run('esquecer-leituras', dir).out;

  assert.equal(answer.forgotten, true);
  assert.equal(answer.total, 3);
  assert.deepEqual(answer.videos, [{ projeto: NARRADO, video: 'Pompeia', campos: ['visualizacoes7dias', 'visualizacoes28dias', 'retencao'] }]);
  const [pompeia, herculano] = numbersOf(dir);
  assert.deepEqual(pompeia[1], { ...NONE, ctr: 5.2 });
  assert.equal(pompeia[2].visualizacoes7dias, null);
  assert.equal(pompeia[2].ctr.fonte, 'colada');
  assert.deepEqual(herculano[1], { ...NONE, visualizacoes7dias: 900 });
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('after the numbers were forgotten the reminder of a published Vídeo returns', () => {
  const dir = channel('Pompeia');
  read(dir, 'Pompeia');
  const dueAt = () => runWithEnv({ ESTUDIO_NOW: '2026-12-30' }, 'estado', dir).out.lembretesDeNumeros;
  assert.deepEqual(dueAt(), []);

  run('esquecer-leituras', dir);

  assert.equal(dueAt().length, 1);
});

test('esquecer-leituras with nothing read forgets nothing and says so', () => {
  const dir = channel('Pompeia');
  record(dir, 'Pompeia', { visualizacoes7dias: 900 });

  const answer = run('esquecer-leituras', dir).out;

  assert.deepEqual(answer, { forgotten: true, total: 0, videos: [], message: answer.message });
  assert.ok(answer.message.length > 0);
  assert.equal(numbersOf(dir)[0][1].visualizacoes7dias, 900);
});

test('esquecer-leituras can be limited to one Vídeo', () => {
  const dir = channel('Pompeia', 'Herculano');
  read(dir, 'Pompeia');
  read(dir, 'Herculano');

  const answer = run('esquecer-leituras', dir, json({ projeto: NARRADO, video: 'Herculano' })).out;

  assert.equal(answer.total, 3);
  const [pompeia, herculano] = numbersOf(dir);
  assert.equal(pompeia[1].visualizacoes7dias, 1240);
  assert.deepEqual(herculano[1], NONE);
});

test('esquecer-leituras refuses a scope it does not know and forgets nothing', () => {
  const dir = channel('Pompeia');
  read(dir, 'Pompeia');

  assert.equal(run('esquecer-leituras', dir, json({ projeto: 'Outro canal', video: 'Pompeia' })).out.reason, 'unknown-projeto');
  assert.equal(run('esquecer-leituras', dir, json({ projeto: NARRADO, video: 'Vesúvio' })).out.reason, 'unknown-video');
  assert.equal(run('esquecer-leituras', dir, json({ video: 'Pompeia' })).out.reason, 'invalid-input');
  assert.equal(run('esquecer-leituras', dir, 'não é json').out.reason, 'invalid-input');
  assert.equal(numbersOf(dir)[0][1].visualizacoes7dias, 1240);
});

test('esquecer-leituras on a folder that is not an Estúdio changes nothing', () => {
  const dir = channel();
  const outside = path.join(path.dirname(dir), 'pasta-qualquer');
  fs.mkdirSync(outside);

  assert.deepEqual(run('esquecer-leituras', outside).out, { forgotten: false, reason: 'not-estudio' });
});

test('conferir-leituras lists the Vídeos whose read numbers are 30 days old or older, with the oldest reading', () => {
  const dir = channel('Pompeia', 'Herculano', 'Cartago');
  read(dir, 'Pompeia', { em: NOON('2026-11-01') });
  read(dir, 'Herculano', { em: NOON('2026-12-15') });
  record(dir, 'Cartago', { visualizacoes7dias: 900 });
  const check = (now) => runWithEnv({ ESTUDIO_NOW: now }, 'conferir-leituras', dir).out;

  const answer = check(NOON('2026-12-30'));

  assert.equal(answer.dias, LEITURA_CONFERIR_APOS_DIAS);
  assert.deepEqual(answer.aConferir, [{
    projeto: NARRADO, video: 'Pompeia', maisAntigaEm: NOON('2026-11-01'), campos: ['visualizacoes7dias', 'visualizacoes28dias', 'retencao'],
  }]);
  assert.deepEqual(check(NOON('2026-12-14')).aConferir, [{
    projeto: NARRADO, video: 'Pompeia', maisAntigaEm: NOON('2026-11-01'), campos: ['visualizacoes7dias', 'visualizacoes28dias', 'retencao'],
  }]);
  assert.deepEqual(check(NOON('2026-12-01')).aConferir.map((entry) => entry.video), ['Pompeia']);
  assert.deepEqual(check(NOON('2026-11-30')).aConferir, []);
  assert.deepEqual(check(NOON('2027-01-30')).aConferir.map((entry) => entry.video), ['Pompeia', 'Herculano']);
});

test('a reading again renews the date and takes the Vídeo off the list', () => {
  const dir = channel('Pompeia');
  read(dir, 'Pompeia', { em: NOON('2026-11-01') });
  read(dir, 'Pompeia', { em: NOON('2026-12-29') });

  assert.deepEqual(runWithEnv({ ESTUDIO_NOW: NOON('2026-12-30') }, 'conferir-leituras', dir).out.aConferir, []);
});

test('oferecer-conexao-youtube lets the studio offer the connection once, and never again', () => {
  const dir = channel();

  const first = runWithEnv({ ESTUDIO_NOW: NOON('2026-12-30') }, 'oferecer-conexao-youtube', dir).out;
  const second = runWithEnv({ ESTUDIO_NOW: NOON('2027-01-30') }, 'oferecer-conexao-youtube', dir).out;

  assert.deepEqual(first, { offer: true, ofertadaEm: NOON('2026-12-30') });
  assert.deepEqual(second, { offer: false, ofertadaEm: NOON('2026-12-30') });
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('oferecer-conexao-youtube changes nothing in a folder that is not an Estúdio', () => {
  const dir = channel();
  const outside = path.join(path.dirname(dir), 'pasta-qualquer');
  fs.mkdirSync(outside);

  assert.deepEqual(run('oferecer-conexao-youtube', outside).out, { offer: false, reason: 'not-estudio' });
  assert.deepEqual(fs.readdirSync(outside), []);
});

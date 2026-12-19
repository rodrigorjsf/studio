import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  canalAprovado, cleanup, run, runWithEnv,
} from './support/narrado.mjs';
import { json, publishedVideo, videoDoc } from './support/publicado.mjs';

after(cleanup);

const NARRADO = 'Minutos Finais';
const READ_AT = '2026-12-29T12:00:00.000Z';
const NOW = '2026-12-30T09:00:00.000Z';
const NO_ORIGIN = { visualizacoes7dias: null, visualizacoes28dias: null, retencao: null, ctr: null };

const record = (dir, video, input, environment = { ESTUDIO_NOW: NOW }) => runWithEnv(environment, 'registrar-desempenho', dir, NARRADO, video, json(input)).out;
const origins = (dir, video) => run('historico', dir, NARRADO).out.videos.find((entry) => entry.video === video).desempenhoOrigem;
const read = (extra) => ({
  visualizacoes7dias: 1240, visualizacoes28dias: 5800, retencao: 41.5, fonte: 'lida', em: READ_AT, ...extra,
});

function channel(video = 'Pompeia') {
  const dir = canalAprovado(NARRADO);
  publishedVideo(dir, video);
  return dir;
}

test('a number she pastes says it was pasted, and the day', () => {
  const dir = channel();

  const answer = record(dir, 'Pompeia', { visualizacoes7dias: 12400 });

  assert.equal(answer.recorded, true);
  assert.deepEqual(answer.desempenhoOrigem, { ...NO_ORIGIN, visualizacoes7dias: { fonte: 'colada', em: NOW } });
  assert.deepEqual(origins(dir, 'Pompeia'), answer.desempenhoOrigem);
});

test('a number the studio read says it was read, and the moment it was read', () => {
  const dir = channel();

  const answer = record(dir, 'Pompeia', read());

  assert.equal(answer.recorded, true);
  assert.deepEqual(answer.desempenho, {
    visualizacoes7dias: 1240, visualizacoes28dias: 5800, retencao: 41.5, ctr: null,
  });
  assert.deepEqual(answer.desempenhoOrigem, {
    visualizacoes7dias: { fonte: 'lida', em: READ_AT },
    visualizacoes28dias: { fonte: 'lida', em: READ_AT },
    retencao: { fonte: 'lida', em: READ_AT },
    ctr: null,
  });
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('numbers pasted and numbers read live side by side, each with its own origin', () => {
  const dir = channel();
  record(dir, 'Pompeia', { ctr: 5.2 });

  record(dir, 'Pompeia', read());

  assert.equal(origins(dir, 'Pompeia').ctr.fonte, 'colada');
  assert.equal(origins(dir, 'Pompeia').retencao.fonte, 'lida');
});

test('a number pasted before origins were kept reads as pasted, with no date', () => {
  const dir = channel();
  record(dir, 'Pompeia', { visualizacoes7dias: 12400 });
  const doc = videoDoc(dir, 'Pompeia');
  fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace(/^visualizacoes7diasOrigem:.*\n|^visualizacoes7diasEm:.*\n/gm, ''));

  assert.deepEqual(origins(dir, 'Pompeia').visualizacoes7dias, { fonte: 'colada', em: null });
});

test('a number she typed is never replaced by a different read one without telling her, and nothing is recorded', () => {
  const dir = channel();
  record(dir, 'Pompeia', { visualizacoes7dias: 12400, retencao: 41.5 });

  const answer = record(dir, 'Pompeia', read());

  assert.equal(answer.recorded, false);
  assert.equal(answer.reason, 'replaces-pasted');
  assert.deepEqual(answer.campos, [{
    campo: 'visualizacoes7dias', colado: { valor: 12400, em: NOW }, lido: 1240,
  }]);
  assert.match(answer.message, /pasted/);
  const kept = run('historico', dir, NARRADO).out.videos[0];
  assert.deepEqual(kept.desempenho, { ...NO_ORIGIN, visualizacoes7dias: 12400, retencao: 41.5 });
  assert.equal(kept.desempenhoOrigem.visualizacoes7dias.fonte, 'colada');
});

test('after she agrees, the same call names the numbers to replace and only those are replaced', () => {
  const dir = channel();
  record(dir, 'Pompeia', { visualizacoes7dias: 12400 });

  const answer = record(dir, 'Pompeia', read({ substituir: ['visualizacoes7dias'] }));

  assert.equal(answer.recorded, true);
  assert.equal(answer.desempenho.visualizacoes7dias, 1240);
  assert.deepEqual(answer.desempenhoOrigem.visualizacoes7dias, { fonte: 'lida', em: READ_AT });
});

test('a read number equal to the one she typed replaces nothing and the number stays hers', () => {
  const dir = channel();
  record(dir, 'Pompeia', { visualizacoes7dias: 1240 });

  const answer = record(dir, 'Pompeia', read());

  assert.equal(answer.recorded, true);
  assert.deepEqual(answer.desempenhoOrigem.visualizacoes7dias, { fonte: 'colada', em: NOW });
  assert.equal(answer.desempenhoOrigem.visualizacoes28dias.fonte, 'lida');
});

test('a number she pastes replaces a read one with no question, and a newer reading replaces an older one', () => {
  const dir = channel();
  record(dir, 'Pompeia', read());

  const pasted = record(dir, 'Pompeia', { visualizacoes7dias: 1300 });
  const newer = record(dir, 'Pompeia', { visualizacoes28dias: 6100, fonte: 'lida', em: NOW });

  assert.deepEqual(pasted.desempenhoOrigem.visualizacoes7dias, { fonte: 'colada', em: NOW });
  assert.equal(newer.recorded, true);
  assert.equal(newer.desempenho.visualizacoes28dias, 6100);
  assert.deepEqual(newer.desempenhoOrigem.visualizacoes28dias, { fonte: 'lida', em: NOW });
});

test('clearing a number clears its origin and its date', () => {
  const dir = channel();
  record(dir, 'Pompeia', read());

  const answer = record(dir, 'Pompeia', { visualizacoes7dias: null });

  assert.equal(answer.desempenho.visualizacoes7dias, null);
  assert.equal(answer.desempenhoOrigem.visualizacoes7dias, null);
  assert.equal(origins(dir, 'Pompeia').visualizacoes28dias.fonte, 'lida');
});

const REFUSED = [
  ['an origin that is neither read nor pasted', read({ fonte: 'vidiq' })],
  ['a date that is not a date', read({ em: 'ontem' })],
  ['numbers to replace that is not a list', read({ substituir: 'visualizacoes7dias' })],
  ['a number to replace that the call does not carry', read({ substituir: ['ctr'] })],
  ['a number to replace that is not a number of the Vídeo', read({ substituir: ['likes'] })],
  ['numbers to replace with no reading', { visualizacoes7dias: 100, substituir: ['visualizacoes7dias'] }],
  ['an origin with no number', { fonte: 'lida' }],
  ['a date with no number', { em: READ_AT }],
];

for (const [name, input] of REFUSED) {
  test(`registrar-desempenho refuses ${name}, recording nothing`, () => {
    const dir = channel();

    const answer = record(dir, 'Pompeia', input);

    assert.equal(answer.recorded, false);
    assert.equal(answer.reason, 'invalid-input');
    assert.deepEqual(run('historico', dir, NARRADO).out.videos[0].desempenho, NO_ORIGIN);
  });
}

test('registrar-video never writes an origin: only registrar-desempenho does', () => {
  const dir = channel();

  const answer = run('registrar-video', dir, NARRADO, 'Pompeia', json({ visualizacoes7diasOrigem: 'lida' })).out;

  assert.equal(answer.recorded, false);
});

test('estado reports an origin that is damaged by hand', () => {
  const dir = channel();
  record(dir, 'Pompeia', { visualizacoes7dias: 12400 });
  const doc = videoDoc(dir, 'Pompeia');
  fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace('visualizacoes7diasOrigem: colada', 'visualizacoes7diasOrigem: adivinhada'));

  const { errors } = run('estado', dir).out;

  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /visualizacoes7diasOrigem/);
});

test('a Vídeo whose numbers were read raises no reminder, and one whose reading failed keeps it', () => {
  const dir = canalAprovado(NARRADO);
  publishedVideo(dir, 'Pompeia');
  publishedVideo(dir, 'Herculano');
  const dueAt = (days) => runWithEnv({ ESTUDIO_NOW: new Date(Date.parse('2026-12-01') + days * 86400000).toISOString() }, 'estado', dir).out.lembretesDeNumeros;

  record(dir, 'Pompeia', read({ visualizacoes7dias: 1240, visualizacoes28dias: 5800 }));

  assert.deepEqual(dueAt(28).map((entry) => entry.video), ['Herculano']);
});

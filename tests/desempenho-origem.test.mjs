import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  NARRADO, NO_NUMBERS, READ_AT, publishedChannel, readInput,
} from './support/desempenho.mjs';
import { cleanup, run, runWithEnv } from './support/narrado.mjs';
import { json, videoDoc } from './support/publicado.mjs';

after(cleanup);

const NOW = '2026-12-30T09:00:00.000Z';

const record = (dir, video, input, environment = { ESTUDIO_NOW: NOW }) => runWithEnv(environment, 'registrar-desempenho', dir, NARRADO, video, json(input)).out;
const origins = (dir, video) => run('historico', dir, NARRADO).out.videos.find((entry) => entry.video === video).desempenhoOrigem;

test('a number she pastes says it was pasted, and the day', () => {
  const dir = publishedChannel('Pompeia');

  const answer = record(dir, 'Pompeia', { visualizacoes7dias: 12400 });

  assert.equal(answer.recorded, true);
  assert.deepEqual(answer.desempenhoOrigem, { ...NO_NUMBERS, visualizacoes7dias: { fonte: 'colada', em: NOW } });
  assert.deepEqual(origins(dir, 'Pompeia'), answer.desempenhoOrigem);
});

test('a number the studio read says it was read, and the moment it was read', () => {
  const dir = publishedChannel('Pompeia');

  const answer = record(dir, 'Pompeia', readInput());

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
  const dir = publishedChannel('Pompeia');
  record(dir, 'Pompeia', { ctr: 5.2 });

  record(dir, 'Pompeia', readInput());

  assert.equal(origins(dir, 'Pompeia').ctr.fonte, 'colada');
  assert.equal(origins(dir, 'Pompeia').retencao.fonte, 'lida');
});

test('a number pasted before origins were kept reads as pasted, with no date', () => {
  const dir = publishedChannel('Pompeia');
  record(dir, 'Pompeia', { visualizacoes7dias: 12400 });
  const doc = videoDoc(dir, 'Pompeia');
  fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace(/^visualizacoes7diasOrigem:.*\n|^visualizacoes7diasEm:.*\n/gm, ''));

  assert.deepEqual(origins(dir, 'Pompeia').visualizacoes7dias, { fonte: 'colada', em: null });
});

test('a number she typed is never replaced by a different read one without telling her, and nothing is recorded', () => {
  const dir = publishedChannel('Pompeia');
  record(dir, 'Pompeia', { visualizacoes7dias: 12400, retencao: 41.5 });

  const answer = record(dir, 'Pompeia', readInput());

  assert.equal(answer.recorded, false);
  assert.equal(answer.reason, 'replaces-pasted');
  assert.deepEqual(answer.campos, [{
    campo: 'visualizacoes7dias', colado: { valor: 12400, em: NOW }, lido: 1240,
  }]);
  assert.match(answer.message, /pasted/);
  const kept = run('historico', dir, NARRADO).out.videos[0];
  assert.deepEqual(kept.desempenho, { ...NO_NUMBERS, visualizacoes7dias: 12400, retencao: 41.5 });
  assert.equal(kept.desempenhoOrigem.visualizacoes7dias.fonte, 'colada');
});

test('after she agrees, the same call names the numbers to replace and only those are replaced', () => {
  const dir = publishedChannel('Pompeia');
  record(dir, 'Pompeia', { visualizacoes7dias: 12400 });

  const answer = record(dir, 'Pompeia', readInput({ substituir: ['visualizacoes7dias'] }));

  assert.equal(answer.recorded, true);
  assert.equal(answer.desempenho.visualizacoes7dias, 1240);
  assert.deepEqual(answer.desempenhoOrigem.visualizacoes7dias, { fonte: 'lida', em: READ_AT });
});

test('a read number equal to the one she typed replaces nothing and the number stays hers', () => {
  const dir = publishedChannel('Pompeia');
  record(dir, 'Pompeia', { visualizacoes7dias: 1240 });

  const answer = record(dir, 'Pompeia', readInput());

  assert.equal(answer.recorded, true);
  assert.deepEqual(answer.desempenhoOrigem.visualizacoes7dias, { fonte: 'colada', em: NOW });
  assert.equal(answer.desempenhoOrigem.visualizacoes28dias.fonte, 'lida');
});

test('a number she pastes replaces a read one with no question, and a newer reading replaces an older one', () => {
  const dir = publishedChannel('Pompeia');
  record(dir, 'Pompeia', readInput());

  const pasted = record(dir, 'Pompeia', { visualizacoes7dias: 1300 });
  const newer = record(dir, 'Pompeia', { visualizacoes28dias: 6100, fonte: 'lida', em: NOW });

  assert.deepEqual(pasted.desempenhoOrigem.visualizacoes7dias, { fonte: 'colada', em: NOW });
  assert.equal(newer.recorded, true);
  assert.equal(newer.desempenho.visualizacoes28dias, 6100);
  assert.deepEqual(newer.desempenhoOrigem.visualizacoes28dias, { fonte: 'lida', em: NOW });
});

test('clearing a number clears its origin and its date', () => {
  const dir = publishedChannel('Pompeia');
  record(dir, 'Pompeia', readInput());

  const answer = record(dir, 'Pompeia', { visualizacoes7dias: null });

  assert.equal(answer.desempenho.visualizacoes7dias, null);
  assert.equal(answer.desempenhoOrigem.visualizacoes7dias, null);
  assert.equal(origins(dir, 'Pompeia').visualizacoes28dias.fonte, 'lida');
});

const REFUSED = [
  ['an origin that is neither read nor pasted', readInput({ fonte: 'vidiq' })],
  ['a date that is not a date', readInput({ em: 'ontem' })],
  ['numbers to replace that is not a list', readInput({ substituir: 'visualizacoes7dias' })],
  ['a number to replace that the call does not carry', readInput({ substituir: ['ctr'] })],
  ['a number to replace that is not a number of the Vídeo', readInput({ substituir: ['likes'] })],
  ['numbers to replace with no reading', { visualizacoes7dias: 100, substituir: ['visualizacoes7dias'] }],
  ['an origin with no number', { fonte: 'lida' }],
  ['a date with no number', { em: READ_AT }],
];

for (const [name, input] of REFUSED) {
  test(`registrar-desempenho refuses ${name}, recording nothing`, () => {
    const dir = publishedChannel('Pompeia');

    const answer = record(dir, 'Pompeia', input);

    assert.equal(answer.recorded, false);
    assert.equal(answer.reason, 'invalid-input');
    assert.deepEqual(run('historico', dir, NARRADO).out.videos[0].desempenho, NO_NUMBERS);
  });
}

test('registrar-video never writes an origin: only registrar-desempenho does', () => {
  const dir = publishedChannel('Pompeia');

  const answer = run('registrar-video', dir, NARRADO, 'Pompeia', json({ visualizacoes7diasOrigem: 'lida' })).out;

  assert.equal(answer.recorded, false);
});

test('estado reports an origin that is damaged by hand', () => {
  const dir = publishedChannel('Pompeia');
  record(dir, 'Pompeia', { visualizacoes7dias: 12400 });
  const doc = videoDoc(dir, 'Pompeia');
  fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace('visualizacoes7diasOrigem: colada', 'visualizacoes7diasOrigem: adivinhada'));

  const { errors } = run('estado', dir).out;

  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /visualizacoes7diasOrigem/);
});

test('a Vídeo whose numbers were read raises no reminder, and one whose reading failed keeps it', () => {
  const dir = publishedChannel('Pompeia', 'Herculano');
  const dueAt = (days) => runWithEnv({ ESTUDIO_NOW: new Date(Date.parse('2026-12-01') + days * 86400000).toISOString() }, 'estado', dir).out.lembretesDeNumeros;

  record(dir, 'Pompeia', readInput({ visualizacoes7dias: 1240, visualizacoes28dias: 5800 }));

  assert.deepEqual(dueAt(28).map((entry) => entry.video), ['Herculano']);
});

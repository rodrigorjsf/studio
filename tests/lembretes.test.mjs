import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  canalAprovado, cleanup, estudio, gravadoAprovado, pluginRoot, projetoDir, run, runWithEnv,
} from './support/narrado.mjs';

after(cleanup);

const NARRADO = 'Minutos Finais';
const GRAVADO = 'Minha Empresa';
const URL_DO_VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const PUBLISHED_ON = '2026-12-01';
const DAY_MS = 24 * 60 * 60 * 1000;

const json = (value) => JSON.stringify(value);
const daysAfter = (days, from = PUBLISHED_ON) => new Date(Date.parse(from) + days * DAY_MS).toISOString().slice(0, 10);
const estadoAt = (dir, days) => runWithEnv({ ESTUDIO_NOW: daysAfter(days) }, 'estado', dir).out;
const dueAt = (dir, days) => estadoAt(dir, days).lembretesDeNumeros;
const record = (dir, video, fields) => assert.equal(run('registrar-video', dir, NARRADO, video, json(fields)).out.recorded, true);
const performance = (dir, video, input) => run('registrar-desempenho', dir, NARRADO, video, json(input)).out;
const videoDoc = (dir, video) => path.join(projetoDir(dir, NARRADO), 'videos', video, 'video.md');

function delivered(dir, video, longVideo) {
  assert.equal(run('novo-video', dir, NARRADO, video).out.created, true);
  if (longVideo) {
    const doc = videoDoc(dir, video);
    fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace('\n---\n#', `\nvideoLongo: ${longVideo}\n---\n#`));
  }
  record(dir, video, { status: 'Entregue' });
}

function publish(dir, video, { on = PUBLISHED_ON, longVideo } = {}) {
  delivered(dir, video, longVideo);
  assert.equal(run('publicar', dir, NARRADO, video, json({ url: URL_DO_VIDEO, publicadoEm: on })).out.published, true);
}

function channelWithPublished(video = 'Pompeia') {
  const dir = canalAprovado(NARRADO);
  publish(dir, video);
  return dir;
}

const entryOf = (video, due) => ({ projeto: NARRADO, video, vencidos: due.map(([name, marco]) => ({ video: name, marco })) });

test('nothing is due at 6 days, the 7-day mark is due from 7 to 27, and only the 28-day mark from 28 on', () => {
  const dir = channelWithPublished();
  assert.deepEqual(dueAt(dir, 0), []);
  assert.deepEqual(dueAt(dir, 6), []);
  for (const days of [7, 8, 27]) assert.deepEqual(dueAt(dir, days), [entryOf('Pompeia', [['Pompeia', '7dias']])], `${days} days`);
  for (const days of [28, 29, 365]) assert.deepEqual(dueAt(dir, days), [entryOf('Pompeia', [['Pompeia', '28dias']])], `${days} days`);
});

test('the marks count whole days from the publication moment, not from midnight', () => {
  const dir = canalAprovado(NARRADO);
  publish(dir, 'Pompeia', { on: '2026-12-01T18:00:00.000Z' });
  assert.deepEqual(runWithEnv({ ESTUDIO_NOW: '2026-12-08T17:59:59.000Z' }, 'estado', dir).out.lembretesDeNumeros, []);
  assert.deepEqual(runWithEnv({ ESTUDIO_NOW: '2026-12-08T18:00:00.000Z' }, 'estado', dir).out.lembretesDeNumeros, [entryOf('Pompeia', [['Pompeia', '7dias']])]);
});

test('a publication date in the future makes nothing due', () => {
  const dir = channelWithPublished();
  assert.deepEqual(dueAt(dir, -3), []);
});

test('a mark with its views recorded is not due, a zero counts as recorded and clearing the views makes the mark due again', () => {
  const dir = channelWithPublished();
  assert.equal(performance(dir, 'Pompeia', { visualizacoes7dias: 12400 }).recorded, true);
  assert.deepEqual(dueAt(dir, 10), []);
  assert.deepEqual(dueAt(dir, 28), [entryOf('Pompeia', [['Pompeia', '28dias']])]);
  performance(dir, 'Pompeia', { visualizacoes28dias: 0 });
  assert.deepEqual(dueAt(dir, 28), []);
  performance(dir, 'Pompeia', { visualizacoes28dias: null });
  assert.deepEqual(dueAt(dir, 28), [entryOf('Pompeia', [['Pompeia', '28dias']])]);
});

test('past 28 days only the 28-day views matter, whether or not the 7-day views were ever pasted', () => {
  const dir = channelWithPublished();
  performance(dir, 'Pompeia', { visualizacoes28dias: 58000 });
  assert.deepEqual(dueAt(dir, 40), []);
});

test('a dismissed mark is not due, and dismissing one never dismisses the other', () => {
  const dir = channelWithPublished();
  assert.equal(performance(dir, 'Pompeia', { dispensar: ['7dias'] }).recorded, true);
  assert.deepEqual(dueAt(dir, 10), []);
  assert.deepEqual(dueAt(dir, 28), [entryOf('Pompeia', [['Pompeia', '28dias']])]);
});

test('dismissing the 28-day mark leaves the Vídeo alone past 28 days, although its 7-day views are empty', () => {
  const dir = channelWithPublished();
  performance(dir, 'Pompeia', { dispensar: ['28dias'] });
  assert.deepEqual(dueAt(dir, 10), [entryOf('Pompeia', [['Pompeia', '7dias']])]);
  assert.deepEqual(dueAt(dir, 30), []);
});

test('both marks dismissed leave the Vídeo alone for good', () => {
  const dir = channelWithPublished();
  performance(dir, 'Pompeia', { dispensar: ['7dias', '28dias'] });
  for (const days of [7, 20, 28, 90]) assert.deepEqual(dueAt(dir, days), [], `${days} days`);
});

test('a long Vídeo and its Shorts come as one entry that names each one due, the long Vídeo first', () => {
  const dir = canalAprovado(NARRADO);
  publish(dir, 'Pompeia');
  publish(dir, 'Pompeia Curto 2', { longVideo: 'Pompeia', on: daysAfter(20) });
  publish(dir, 'Pompeia Curto 1', { longVideo: 'Pompeia' });
  assert.deepEqual(dueAt(dir, 28), [entryOf('Pompeia', [['Pompeia', '28dias'], ['Pompeia Curto 1', '28dias'], ['Pompeia Curto 2', '7dias']])]);
});

test('a Short that is due on its own still comes under its long Vídeo, and two long Vídeos make two entries', () => {
  const dir = canalAprovado(NARRADO);
  publish(dir, 'Vesúvio');
  publish(dir, 'Pompeia');
  publish(dir, 'Pompeia Curto 1', { longVideo: 'Pompeia' });
  performance(dir, 'Pompeia', { visualizacoes7dias: 900 });
  assert.deepEqual(dueAt(dir, 8), [
    entryOf('Pompeia', [['Pompeia Curto 1', '7dias']]),
    entryOf('Vesúvio', [['Vesúvio', '7dias']]),
  ]);
});

test('a Vídeo archived after it was published is still due', () => {
  const dir = channelWithPublished();
  assert.equal(run('arquivar', dir, NARRADO, 'Pompeia', json({ aprendizados: [] })).out.archived, true);
  assert.equal(run('estado', dir).out.projetos[0].videos[0].status, 'Arquivado');
  assert.deepEqual(dueAt(dir, 7), [entryOf('Pompeia', [['Pompeia', '7dias']])]);
});

test('a Vídeo delivered but never published is never due, archived or not', () => {
  const dir = canalAprovado(NARRADO);
  delivered(dir, 'Pompeia');
  delivered(dir, 'Vesúvio');
  assert.equal(run('arquivar', dir, NARRADO, 'Vesúvio', json({ aprendizados: [] })).out.archived, true);
  assert.deepEqual(dueAt(dir, 40), []);
});

test('a Vídeo still in production is never due', () => {
  const dir = canalAprovado(NARRADO);
  assert.equal(run('novo-video', dir, NARRADO, 'Pompeia').out.created, true);
  assert.deepEqual(dueAt(dir, 40), []);
});

test('a Publicado Vídeo whose publication date was lost is reported as an error and is never due', () => {
  const dir = channelWithPublished();
  const doc = videoDoc(dir, 'Pompeia');
  fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace(/publicadoEm: .*\n/, ''));
  const state = estadoAt(dir, 40);
  assert.equal(state.errors.length, 1);
  assert.match(state.errors[0].message, /publicadoEm/);
  assert.deepEqual(state.lembretesDeNumeros, []);
});

test('a Gravado Vídeo is never due, however long ago it was published', () => {
  const dir = estudio();
  gravadoAprovado(dir, GRAVADO);
  const recording = path.join(path.dirname(dir), 'gravação.mp4');
  fs.writeFileSync(recording, 'vídeo gravado pela Criadora');
  assert.equal(run('novo-video', dir, GRAVADO, 'Dica rápida', recording).out.created, true);
  assert.equal(run('registrar-video', dir, GRAVADO, 'Dica rápida', json({ status: 'Entregue' })).out.recorded, true);
  assert.equal(run('publicar', dir, GRAVADO, 'Dica rápida', json({ url: URL_DO_VIDEO, publicadoEm: PUBLISHED_ON })).out.published, true);
  assert.deepEqual(dueAt(dir, 40), []);
});

test('a reminder never counts as a Vídeo waiting for her and never changes the next step', () => {
  const dir = channelWithPublished();
  const without = estadoAt(dir, 6);
  const withReminder = estadoAt(dir, 7);
  assert.deepEqual(without.lembretesDeNumeros, []);
  assert.equal(withReminder.lembretesDeNumeros.length, 1);
  assert.deepEqual(withReminder.waiting, []);
  assert.deepEqual(withReminder.waiting, without.waiting);
  assert.deepEqual(withReminder.nextStep, { action: 'novo-video' });
  assert.deepEqual(withReminder.nextStep, without.nextStep);
  assert.deepEqual(withReminder.projetos, without.projetos);
  assert.deepEqual(withReminder.errors, []);
});

test('a reminder leaves the Vídeos waiting for her and the Vídeo in progress exactly as they are', () => {
  const dir = channelWithPublished();
  assert.equal(run('novo-video', dir, NARRADO, 'Vesúvio').out.created, true);
  const without = estadoAt(dir, 6);
  const withReminder = estadoAt(dir, 7);
  assert.equal(withReminder.lembretesDeNumeros.length, 1);
  assert.deepEqual(withReminder.waiting, [{ projeto: NARRADO, video: 'Vesúvio', status: 'Ideia' }]);
  assert.deepEqual(withReminder.waiting, without.waiting);
  assert.deepEqual(withReminder.nextStep, without.nextStep);
  assert.equal(withReminder.nextStep.action, 'continuar-video');
});

test('an Estúdio from before the reminders reads without an error and has nothing due', () => {
  const dir = canalAprovado(NARRADO);
  const state = estadoAt(dir, 400);
  assert.deepEqual(state.errors, []);
  assert.deepEqual(state.lembretesDeNumeros, []);
});

test('registrar-desempenho dismisses a mark and answers which marks are dismissed, merged with the ones before', () => {
  const dir = channelWithPublished();
  assert.deepEqual(performance(dir, 'Pompeia', { dispensar: ['28dias'] }), {
    recorded: true,
    projeto: NARRADO,
    video: 'Pompeia',
    status: 'Publicado',
    url: URL_DO_VIDEO,
    desempenho: { visualizacoes7dias: null, visualizacoes28dias: null, retencao: null, ctr: null },
    lembretesDispensados: ['28dias'],
  });
  assert.deepEqual(performance(dir, 'Pompeia', { dispensar: ['7dias', '28dias'] }).lembretesDispensados, ['7dias', '28dias']);
  assert.deepEqual(performance(dir, 'Pompeia', { ctr: 5 }).lembretesDispensados, ['7dias', '28dias']);
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('registrar-desempenho takes the numbers and the dismissal of one call together and keeps the numbers', () => {
  const dir = channelWithPublished();
  const out = performance(dir, 'Pompeia', { visualizacoes7dias: 12400, dispensar: ['28dias'] });
  assert.equal(out.desempenho.visualizacoes7dias, 12400);
  assert.deepEqual(out.lembretesDispensados, ['28dias']);
  assert.deepEqual(dueAt(dir, 30), []);
});

test('registrar-desempenho dismisses a mark that is not due yet, and one of a Vídeo archived after it was published', () => {
  const dir = channelWithPublished();
  assert.equal(performance(dir, 'Pompeia', { dispensar: ['7dias'] }).recorded, true);
  assert.equal(run('arquivar', dir, NARRADO, 'Pompeia', json({ aprendizados: [] })).out.archived, true);
  const out = performance(dir, 'Pompeia', { dispensar: ['28dias'] });
  assert.equal(out.recorded, true);
  assert.equal(out.status, 'Arquivado');
  assert.deepEqual(out.lembretesDispensados, ['7dias', '28dias']);
});

const BAD_DISMISSALS = [
  ['a mark the studio does not have', { dispensar: ['14dias'] }],
  ['an empty list', { dispensar: [] }],
  ['one mark as text', { dispensar: '7dias' }],
  ['a list with a number in it', { dispensar: ['7dias', 7] }],
  ['nothing', { dispensar: null }],
];

for (const [name, input] of BAD_DISMISSALS) {
  test(`registrar-desempenho refuses ${name} as the dismissal and records nothing`, () => {
    const dir = channelWithPublished();
    performance(dir, 'Pompeia', { visualizacoes7dias: 100 });
    const out = performance(dir, 'Pompeia', { ctr: 4, ...input });
    assert.equal(out.recorded, false);
    assert.equal(out.reason, 'invalid-input');
    assert.match(out.message, /dispensar/);
    const after = performance(dir, 'Pompeia', { retencao: 50 });
    assert.deepEqual(after.desempenho, { visualizacoes7dias: 100, visualizacoes28dias: null, retencao: 50, ctr: null });
    assert.deepEqual(after.lembretesDispensados, []);
  });
}

test('registrar-desempenho refuses to dismiss the mark of a Vídeo that was never published', () => {
  const dir = canalAprovado(NARRADO);
  delivered(dir, 'Pompeia');
  assert.deepEqual(performance(dir, 'Pompeia', { dispensar: ['7dias'] }), {
    recorded: false, reason: 'not-published', projeto: NARRADO, video: 'Pompeia', status: 'Entregue',
  });
});

test('estado reports a dismissal a hand edit left with a mark the studio does not have', () => {
  const dir = channelWithPublished();
  performance(dir, 'Pompeia', { dispensar: ['7dias'] });
  const doc = videoDoc(dir, 'Pompeia');
  fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace('  - 7dias', '  - 3dias'));
  const { errors } = run('estado', dir).out;
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /lembretesDispensados/);
});

const textOf = (...parts) => fs.readFileSync(path.join(pluginRoot, ...parts), 'utf8').replaceAll('\r\n', '\n');

test('the estudio skill and the edicao skill name the field estado lists and the input that dismisses a mark', () => {
  const entry = textOf('skills', 'estudio', 'SKILL.md');
  const publishing = textOf('skills', 'edicao', 'SKILL.md');
  assert.match(entry, /lembretesDeNumeros/);
  assert.match(publishing, /"dispensar": \["7dias"\]/);
});

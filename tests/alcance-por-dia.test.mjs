import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ALCANCE_NOVA_LEITURA_APOS_HORAS } from '../plugin/estudio/scripts/lib/limites.mjs';
import { cleanup, run, runWithEnv } from './support/narrado.mjs';
import {
  URL_DO_VIDEO, gravadoComVideo, json, publishedVideo,
} from './support/publicado.mjs';
import {
  FIRST_DAY, LAST_DAY, PROJETO, READ_AT, REPORTS_UNTIL, VIDEO, dayAt, daysFrom, historyEntry, publishedNarrado, reachInput, registrarAlcance,
} from './support/alcance.mjs';

after(cleanup);

const reachFile = (fixture) => path.join(fixture.video, 'alcance-por-dia.json');
const SHORT_SPAN = { ate: dayAt(4) };

test('the daily numbers of a published Vídeo are kept with it, each day with its impressions and its rate, and the history returns them', () => {
  const fixture = publishedNarrado();
  const dias = daysFrom(dayAt(1), [[1200, 4.5], [800, 5], [600, 6.5], [400, 7]]);

  const answer = registrarAlcance(fixture.dir, reachInput(dias, SHORT_SPAN));

  assert.equal(answer.recorded, true);
  assert.deepEqual(answer.alcance.dias, dias);
  assert.equal(answer.alcance.fonte, 'lida');
  assert.equal(answer.alcance.lidaEm, READ_AT);
  assert.deepEqual(historyEntry(fixture.dir).alcance, answer.alcance);
  assert.ok(fs.existsSync(reachFile(fixture)));
});

test('a Vídeo with no numbers read has no reach in its history', () => {
  const fixture = publishedNarrado();

  assert.equal(historyEntry(fixture.dir).alcance, null);
});

test('a day with no report is missing in the answer, never a day of zero impressions', () => {
  const fixture = publishedNarrado();
  const dias = [
    { dia: dayAt(1), impressoes: 1000, ctr: 4 },
    { dia: dayAt(2), impressoes: 900, ctr: 4.5 },
    { dia: dayAt(4), impressoes: 700, ctr: 5 },
  ];

  const { alcance } = registrarAlcance(fixture.dir, reachInput(dias, SHORT_SPAN));

  assert.deepEqual(alcance.faltam, [dayAt(0), dayAt(3)]);
  assert.deepEqual(alcance.dias.map(({ dia }) => dia), [dayAt(1), dayAt(2), dayAt(4)]);
  assert.equal(alcance.total.dias, 3);
  assert.equal(alcance.total.impressoes, 2600);
  assert.ok(alcance.dias.every(({ impressoes }) => impressoes > 0));
});

test('the rate over several days is weighted by the impressions of each day, not the plain mean of the daily rates', () => {
  const fixture = publishedNarrado();
  const dias = [
    { dia: dayAt(1), impressoes: 1000, ctr: 10 },
    { dia: dayAt(2), impressoes: 100, ctr: 2 },
  ];

  const { alcance } = registrarAlcance(fixture.dir, reachInput(dias, { ate: dayAt(2) }));

  assert.equal(alcance.total.impressoes, 1100);
  assert.equal(alcance.total.ctrPonderado, 9.273);
  assert.deepEqual(alcance.calculadoPeloEstudio.includes('ctrPonderado'), true);
});

test('a day with no impressions weighs nothing, and a rate over days that held none is not a number', () => {
  const fixture = publishedNarrado();
  const withOne = [
    { dia: dayAt(1), impressoes: 500, ctr: 8 },
    { dia: dayAt(2), impressoes: 0, ctr: null },
  ];

  const first = registrarAlcance(fixture.dir, reachInput(withOne, { ate: dayAt(2) })).alcance;
  const second = registrarAlcance(publishedNarrado().dir, reachInput([{ dia: dayAt(1), impressoes: 0, ctr: null }], { ate: dayAt(2) })).alcance;

  assert.equal(first.total.ctrPonderado, 8);
  assert.equal(first.total.impressoes, 500);
  assert.equal(second.total.impressoes, 0);
  assert.equal(second.total.ctrPonderado, null);
});

test('a reading with no day at all keeps every day missing and sums no impressions', () => {
  const fixture = publishedNarrado();

  const { alcance } = registrarAlcance(fixture.dir, reachInput([], SHORT_SPAN));

  assert.deepEqual(alcance.faltam, [0, 1, 2, 3, 4].map((offset) => dayAt(offset)));
  assert.deepEqual(alcance.total, { dias: 0, impressoes: null, ctrPonderado: null });
});

test('the same report collected twice leaves one value for each day and adds nothing twice', () => {
  const fixture = publishedNarrado();
  const dias = daysFrom(dayAt(1), [[1200, 4.5], [800, 5]]);

  const first = registrarAlcance(fixture.dir, reachInput(dias, { ate: dayAt(2) }));
  const second = registrarAlcance(fixture.dir, reachInput(dias, { ate: dayAt(2) }));

  assert.deepEqual(second.alcance.dias, dias);
  assert.equal(second.alcance.total.impressoes, 2000);
  assert.deepEqual(second.alcance, first.alcance);
});

test('a newer report for a day replaces the day it revises and leaves the other days as they were', () => {
  const fixture = publishedNarrado();
  registrarAlcance(fixture.dir, reachInput(daysFrom(dayAt(1), [[1200, 4.5], [800, 5], [600, 6]]), { ate: dayAt(3) }));

  const { alcance } = registrarAlcance(fixture.dir, reachInput([{ dia: dayAt(2), impressoes: 950, ctr: 5.4 }, { dia: dayAt(4), impressoes: 300, ctr: 3 }], { ate: dayAt(4) }));

  assert.deepEqual(alcance.dias, [
    { dia: dayAt(1), impressoes: 1200, ctr: 4.5 },
    { dia: dayAt(2), impressoes: 950, ctr: 5.4 },
    { dia: dayAt(3), impressoes: 600, ctr: 6 },
    { dia: dayAt(4), impressoes: 300, ctr: 3 },
  ]);
  assert.equal(alcance.ate, dayAt(4));
});

test('a day YouTube no longer holds, because its report expired, stays as it was collected and a day never collected stays missing', () => {
  const fixture = publishedNarrado();
  registrarAlcance(fixture.dir, reachInput(daysFrom(dayAt(1), [[1200, 4.5], [800, 5]]), { ate: dayAt(2) }));

  const { alcance } = registrarAlcance(fixture.dir, reachInput(daysFrom(dayAt(5), [[100, 3], [90, 3.5]]), { ate: dayAt(6) }));

  assert.deepEqual(alcance.dias.map(({ dia }) => dia), [dayAt(1), dayAt(2), dayAt(5), dayAt(6)]);
  assert.deepEqual(alcance.faltam, [dayAt(0), dayAt(3), dayAt(4)]);
  assert.equal(alcance.dias[0].impressoes, 1200);
});

test('a pasted click-through rate stays valid for a Vídeo with no report and its origin is shown', () => {
  const fixture = publishedNarrado();
  assert.equal(run('registrar-desempenho', fixture.dir, PROJETO, VIDEO, json({ ctr: 5.2 })).out.recorded, true);

  const entry = historyEntry(fixture.dir);

  assert.equal(entry.desempenho.ctr, 5.2);
  assert.equal(entry.desempenhoOrigem.ctr.fonte, 'colada');
  assert.match(entry.desempenhoOrigem.ctr.em, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(entry.alcance, null);
});

test('a report read for a Vídeo never replaces the rate she pasted, and forgetting the readings keeps it', () => {
  const fixture = publishedNarrado();
  run('registrar-desempenho', fixture.dir, PROJETO, VIDEO, json({ ctr: 5.2 }));
  registrarAlcance(fixture.dir, reachInput(daysFrom(dayAt(1), [[1000, 9], [1000, 8]]), { ate: dayAt(2) }));

  const entry = historyEntry(fixture.dir);
  const forgotten = run('esquecer-leituras', fixture.dir).out;
  const after = historyEntry(fixture.dir);

  assert.equal(entry.desempenho.ctr, 5.2);
  assert.equal(entry.desempenhoOrigem.ctr.fonte, 'colada');
  assert.equal(entry.alcance.total.ctrPonderado, 8.5);
  assert.equal(forgotten.forgotten, true);
  assert.equal(after.desempenho.ctr, 5.2);
  assert.equal(after.alcance, null);
});

test('forgetting the readings deletes the daily numbers, counts them and names the Vídeo', () => {
  const fixture = publishedNarrado();
  registrarAlcance(fixture.dir, reachInput(daysFrom(dayAt(1), [[1000, 9]]), SHORT_SPAN));

  const answer = run('esquecer-leituras', fixture.dir).out;

  assert.equal(answer.alcances, 1);
  assert.deepEqual(answer.videos.map(({ video, alcance }) => ({ video, alcance })), [{ video: VIDEO, alcance: true }]);
  assert.equal(fs.existsSync(reachFile(fixture)), false);
  assert.match(answer.message, /impressions/);
});

test('forgetting the readings of one Vídeo leaves the daily numbers of another', () => {
  const fixture = publishedNarrado();
  publishedVideo(fixture.dir, 'Segundo', {}, PROJETO);
  registrarAlcance(fixture.dir, reachInput(daysFrom(dayAt(1), [[1000, 9]]), SHORT_SPAN));

  const other = run('esquecer-leituras', fixture.dir, json({ projeto: PROJETO, video: 'Segundo' })).out;
  const own = run('esquecer-leituras', fixture.dir, json({ projeto: PROJETO, video: VIDEO })).out;

  assert.equal(other.forgotten, true);
  assert.equal(other.alcances ?? 0, 0);
  assert.equal(own.alcances, 1);
  assert.equal(fs.existsSync(reachFile(fixture)), false);
});

test('the Vídeos whose daily numbers are to be collected are listed: one never read, and one read more than the named hours ago', () => {
  const fixture = publishedNarrado();
  const at = (hours) => ({ ESTUDIO_NOW: new Date(Date.parse(READ_AT) + hours * 3600000).toISOString() });
  const listed = (hours) => runWithEnv(at(hours), 'conferir-leituras', fixture.dir).out.alcances;
  assert.deepEqual(listed(0), [{ projeto: PROJETO, video: VIDEO, motivo: 'sem-alcance', criadosApos: null, lidaEm: null }]);

  registrarAlcance(fixture.dir, reachInput(daysFrom(dayAt(1), [[1000, 9]]), SHORT_SPAN));

  assert.equal(ALCANCE_NOVA_LEITURA_APOS_HORAS, 12);
  assert.deepEqual(listed(ALCANCE_NOVA_LEITURA_APOS_HORAS - 1), []);
  assert.deepEqual(listed(ALCANCE_NOVA_LEITURA_APOS_HORAS), [{
    projeto: PROJETO, video: VIDEO, motivo: 'novos-dias', criadosApos: REPORTS_UNTIL, lidaEm: READ_AT,
  }]);
});

test('an unpublished Vídeo is not listed to have its daily numbers collected', () => {
  const fixture = publishedNarrado();
  const doc = path.join(fixture.video, 'video.md');
  fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace(/^url: .*\n/m, '').replace(/^publicadoEm: .*\n/m, ''));

  assert.deepEqual(run('conferir-leituras', fixture.dir).out.alcances, []);
});

test('a Short is read like a long Vídeo', () => {
  const fixture = publishedNarrado({ duracao: 50, seconds: 5, short: true });

  const answer = registrarAlcance(fixture.dir, reachInput(daysFrom(dayAt(1), [[300, 2]]), SHORT_SPAN));

  assert.equal(answer.recorded, true);
});

test('the daily numbers are refused for a Vídeo that was not published, and nothing is kept', () => {
  const fixture = publishedNarrado();
  const doc = path.join(fixture.video, 'video.md');
  fs.writeFileSync(doc, fs.readFileSync(doc, 'utf8').replace(/^url: .*\n/m, ''));

  const answer = registrarAlcance(fixture.dir, reachInput([]));

  assert.equal(answer.recorded, false);
  assert.equal(answer.reason, 'not-published');
  assert.equal(fs.existsSync(reachFile(fixture)), false);
});

test('the daily numbers are refused for a Vídeo that does not exist', () => {
  const fixture = publishedNarrado();

  assert.equal(registrarAlcance(fixture.dir, reachInput([]), 'Não existe').reason, 'unknown-video');
});

test('the daily numbers are refused for a Vídeo of a Projeto that is not narrated', () => {
  const dir = gravadoComVideo('Dica rápida', 'Entregue');
  assert.equal(run('publicar', dir, 'Minha Empresa', 'Dica rápida', json({ url: URL_DO_VIDEO, publicadoEm: '2026-12-01' })).out.published, true);

  const answer = run('registrar-alcance', dir, 'Minha Empresa', 'Dica rápida', json(reachInput([]))).out;

  assert.equal(answer.recorded, false);
  assert.equal(answer.reason, 'not-narrado');
});

const INVALID_INPUTS = [
  ['no day of the span at all', ({ de, ...rest }) => rest, /de is missing/],
  ['an end before the start', (input) => ({ ...input, de: LAST_DAY, ate: FIRST_DAY }), /ate must not be before de/],
  ['a start that is not a day', (input) => ({ ...input, de: '1 de dezembro' }), /de must be a day/],
  ['a day outside the span', (input) => ({ ...input, dias: [{ dia: dayAt(40), impressoes: 5, ctr: 1 }] }), /outside/],
  ['a day twice', (input) => ({ ...input, dias: [{ dia: dayAt(1), impressoes: 5, ctr: 1 }, { dia: dayAt(1), impressoes: 6, ctr: 1 }] }), /twice/],
  ['impressions that are not whole', (input) => ({ ...input, dias: [{ dia: dayAt(1), impressoes: 5.5, ctr: 1 }] }), /impressoes/],
  ['impressions below zero', (input) => ({ ...input, dias: [{ dia: dayAt(1), impressoes: -1, ctr: 1 }] }), /impressoes/],
  ['a rate above 100', (input) => ({ ...input, dias: [{ dia: dayAt(1), impressoes: 5, ctr: 101 }] }), /ctr/],
  ['a rate left out', (input) => ({ ...input, dias: [{ dia: dayAt(1), impressoes: 5 }] }), /ctr/],
  ['a list of days that is not a list', (input) => ({ ...input, dias: 'muitos' }), /dias must be a list/],
  ['a moment of the newest report that is not a date', (input) => ({ ...input, relatoriosAte: 'ontem' }), /relatoriosAte/],
  ['a moment of the reading that is not a date', (input) => ({ ...input, em: 'hoje' }), /em must be a date/],
  ['a field it does not take', (input) => ({ ...input, causa: 'a miniatura' }), /causa is not accepted/],
];

for (const [name, change, message] of INVALID_INPUTS) {
  test(`${name} is refused as invalid input and records nothing`, () => {
    const fixture = publishedNarrado();

    const answer = registrarAlcance(fixture.dir, change(reachInput(daysFrom(dayAt(1), [[1000, 9]]))));

    assert.equal(answer.recorded, false);
    assert.equal(answer.reason, 'invalid-input');
    assert.match(answer.message, message);
    assert.equal(fs.existsSync(reachFile(fixture)), false);
  });
}

test('text that is not JSON is refused as invalid input', () => {
  const fixture = publishedNarrado();

  const answer = run('registrar-alcance', fixture.dir, PROJETO, VIDEO, '{não').out;

  assert.equal(answer.reason, 'invalid-input');
});

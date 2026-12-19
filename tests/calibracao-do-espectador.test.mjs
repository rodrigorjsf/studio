import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CRITICO_DO_ESPECTADOR_PROXIMIDADE_SEGUNDOS, VIDEOS_MEDIDOS_PARA_PESAR } from '../plugin/estudio/scripts/lib/limites.mjs';
import { filesUnder } from './support/files-under.mjs';
import { canalAprovado, cleanup, run } from './support/narrado.mjs';
import { json, publishedVideo, videoDoc } from './support/publicado.mjs';
import { historyEntry, registrarRetencao } from './support/retencao.mjs';
import { pluginText } from './support/shipped.mjs';
import {
  DROP_SPANS, PROJETO, askForChanges, calibrationOf, codeRows, deliver, newVersion, noCodeCounts, noteAt, publish, publishedWithOpinion, readCurve, videoBuilding,
} from './support/calibracao.mjs';

after(cleanup);

const NEAR = CRITICO_DO_ESPECTADOR_PROXIMIDADE_SEGUNDOS;
const [, SECOND_DROP] = DROP_SPANS;
const countsOf = (group) => [group.videos, group.proximas, group.semQueda, group.naoNomeadas];

test('the curve of the fixture has the three drops the other tests count against', () => {
  const dir = canalAprovado(PROJETO);
  publishedWithOpinion(dir, 'Pompeia');

  const { quedas } = historyEntry(dir, 'Pompeia').curvaDeRetencao;

  assert.deepEqual(quedas.map(({ segundo, ateSegundo }) => [segundo, ateSegundo]).sort((first, second) => first[0] - second[0]), DROP_SPANS);
});

test('on known notes and a known curve the three counts are right: the notes near a drop, the notes with no drop near them and the drops no note names', () => {
  const dir = canalAprovado(PROJETO);
  publishedWithOpinion(dir, 'Pompeia', {
    pontos: [noteAt('trecho-parado', 266), noteAt('repeticao', 415), noteAt('sem-valor', 30)],
  });

  const { assistiu } = calibrationOf(dir);

  assert.deepEqual(countsOf(assistiu), [1, 2, 1, 1]);
  assert.deepEqual(codeRows(assistiu), { ...noCodeCounts, 'trecho-parado': [1, 0], repeticao: [1, 0], 'sem-valor': [0, 1] });
});

test('the distance that counts as near is 10 seconds, counted from where a drop starts and where it ends, and it lives with the other limits of the spec', () => {
  assert.equal(NEAR, 10);
  assert.ok(pluginText('scripts', 'lib', 'limites.mjs').includes('CRITICO_DO_ESPECTADOR_PROXIMIDADE_SEGUNDOS = 10;'));
  const dir = canalAprovado(PROJETO);
  publishedWithOpinion(dir, 'Pompeia');

  assert.equal(calibrationOf(dir).proximidadeSegundos, NEAR);
});

test('a note exactly that far from a drop is near it and one second farther is not, on either side of the drop', () => {
  const [start, end] = SECOND_DROP;
  const atTheEdge = canalAprovado(PROJETO);
  publishedWithOpinion(atTheEdge, 'Pompeia', {
    pontos: [noteAt('trecho-parado', start - NEAR), noteAt('trecho-parado', start - NEAR - 1), noteAt('repeticao', end + NEAR), noteAt('repeticao', end + NEAR + 1)],
  });

  const { assistiu } = calibrationOf(atTheEdge);

  assert.deepEqual(countsOf(assistiu), [1, 2, 2, 2]);
  assert.deepEqual(codeRows(assistiu), { ...noCodeCounts, 'trecho-parado': [1, 1], repeticao: [1, 1] });
});

test('a drop is named by a note exactly that far from it and is not named by one a second farther', () => {
  const [start, end] = SECOND_DROP;
  const justOutside = canalAprovado(PROJETO);
  publishedWithOpinion(justOutside, 'Pompeia', { pontos: [noteAt('trecho-parado', start - NEAR - 1), noteAt('trecho-parado', end + NEAR + 1)] });
  const justInside = canalAprovado(PROJETO);
  publishedWithOpinion(justInside, 'Pompeia', { pontos: [noteAt('trecho-parado', start - NEAR)] });

  assert.deepEqual(countsOf(calibrationOf(justOutside).assistiu), [1, 0, 2, 3]);
  assert.deepEqual(countsOf(calibrationOf(justInside).assistiu), [1, 1, 0, 2]);
});

test('a note near two drops at once counts once as near and names both of them', () => {
  const dir = canalAprovado(PROJETO);
  publishedWithOpinion(dir, 'Pompeia', { pontos: [noteAt('trecho-parado', 135)], cliffs: { 3: 0.2, 21: 0.05, 25: 0.05 } });

  const { quedas } = historyEntry(dir, 'Pompeia').curvaDeRetencao;
  assert.deepEqual(quedas.map(({ segundo, ateSegundo }) => [segundo, ateSegundo]).sort((first, second) => first[0] - second[0]), [[120, 126], [144, 150]]);
  assert.deepEqual(countsOf(calibrationOf(dir).assistiu), [1, 1, 0, 0]);
});

test('an opinion with no point names no drop, so every drop is one it did not name, and a curve with no drop leaves every note with no drop near it', () => {
  const silent = canalAprovado(PROJETO);
  publishedWithOpinion(silent, 'Pompeia', { pontos: [] });
  const flat = canalAprovado(PROJETO);
  publishedWithOpinion(flat, 'Pompeia', { pontos: [noteAt('sem-valor', 100), noteAt('repeticao', 400)], cliffs: {} });

  assert.deepEqual(countsOf(calibrationOf(silent).assistiu), [1, 0, 0, 3]);
  assert.deepEqual(countsOf(calibrationOf(flat).assistiu), [1, 0, 2, 0]);
});

test('only the notes of the version that was published are compared, whichever version it is', () => {
  const published = (which) => {
    const dir = canalAprovado(PROJETO);
    const prepared = videoBuilding(dir, 'Pompeia');
    const first = newVersion(prepared, 'the first render', [noteAt('trecho-parado', 266), noteAt('repeticao', 130)]);
    askForChanges(prepared);
    const second = newVersion(prepared, 'the second render', [noteAt('sem-valor', 30)]);
    deliver(prepared, which === 'first' ? first : second);
    publish(prepared);
    readCurve(prepared);
    return calibrationOf(dir);
  };

  const ofTheSecond = published('second');
  const ofTheFirst = published('first');

  assert.deepEqual([countsOf(ofTheSecond.assistiu), ofTheSecond.comparados.map(({ versao }) => versao)], [[1, 0, 1, 3], ['v02']]);
  assert.deepEqual([countsOf(ofTheFirst.assistiu), ofTheFirst.comparados.map(({ versao }) => versao)], [[1, 2, 0, 1], ['v01']]);
});

test('an opinion that did not watch is counted apart from the ones that did', () => {
  const dir = canalAprovado(PROJETO);
  publishedWithOpinion(dir, 'Aurora', { pontos: [noteAt('trecho-parado', 266)] });
  publishedWithOpinion(dir, 'Boreal', { pontos: [noteAt('sem-valor', 30), noteAt('repeticao', 130)], semAssistir: true });

  const calibration = calibrationOf(dir);

  assert.deepEqual(countsOf(calibration.assistiu), [1, 1, 0, 2]);
  assert.deepEqual(countsOf(calibration.semAssistir), [1, 1, 1, 2]);
  assert.deepEqual(codeRows(calibration.assistiu), { ...noCodeCounts, 'trecho-parado': [1, 0] });
  assert.deepEqual(codeRows(calibration.semAssistir), { ...noCodeCounts, 'sem-valor': [0, 1], repeticao: [1, 0] });
  assert.deepEqual(calibration.comparados.map(({ video, semAssistir }) => [video, semAssistir]).sort(), [['Aurora', false], ['Boreal', true]]);
});

test('a Vídeo with no curve, no notes or a published file of another length is left out, and the answer names it with the reason', () => {
  const dir = canalAprovado(PROJETO);
  publishedWithOpinion(dir, 'Compara', { pontos: [noteAt('trecho-parado', 266)] });
  publishedWithOpinion(dir, 'Sem curva', { withCurve: false });
  publishedWithOpinion(dir, 'Poucas visualizações', { withCurve: false });
  assert.equal(registrarRetencao(dir, { poucasVisualizacoes: true, em: '2026-12-29T12:00:00.000Z' }, 'Poucas visualizações').recorded, true);
  publishedWithOpinion(dir, 'Sem notas', { withOpinion: false });
  publishedWithOpinion(dir, 'Outro arquivo', { otherBytes: 'a file that is no render of the Vídeo' });
  publishedWithOpinion(dir, 'Outro comprimento', { publishedLength: 590 });

  const calibration = calibrationOf(dir);

  assert.deepEqual(calibration.comparados.map(({ video }) => video), ['Compara']);
  assert.deepEqual(countsOf(calibration.assistiu), [1, 1, 0, 2]);
  assert.deepEqual([...calibration.deFora].sort((first, second) => first.video.localeCompare(second.video, 'pt-BR')), [
    { video: 'Outro arquivo', motivo: 'sem-notas' },
    { video: 'Outro comprimento', motivo: 'comprimento-diferente' },
    { video: 'Poucas visualizações', motivo: 'sem-curva' },
    { video: 'Sem curva', motivo: 'sem-curva' },
    { video: 'Sem notas', motivo: 'sem-notas' },
  ]);
});

test('a Vídeo not yet published and a Short are not compared and are not listed as left out', () => {
  const dir = canalAprovado(PROJETO);
  publishedWithOpinion(dir, 'Compara', { pontos: [noteAt('trecho-parado', 266)] });
  videoBuilding(dir, 'Em construção');
  publishedVideo(dir, 'Corte', {}, PROJETO);
  const shortDoc = videoDoc(dir, 'Corte');
  fs.writeFileSync(shortDoc, fs.readFileSync(shortDoc, 'utf8').replace(/^status: /m, 'videoLongo: Compara\nstatus: '));

  const calibration = calibrationOf(dir);

  assert.deepEqual([calibration.comparados.map(({ video }) => video), calibration.deFora], [['Compara'], []]);
});

test('forgetting what was read from YouTube takes the curve, and the Vídeo is left out of the count', () => {
  const dir = canalAprovado(PROJETO);
  publishedWithOpinion(dir, 'Pompeia', { pontos: [noteAt('trecho-parado', 266)] });
  assert.equal(calibrationOf(dir).comparados.length, 1);

  assert.equal(run('esquecer-leituras', dir, json({ projeto: PROJETO, video: 'Pompeia' })).out.curvas, 1);

  const calibration = calibrationOf(dir);
  assert.deepEqual([calibration.comparados, calibration.deFora], [[], [{ video: 'Pompeia', motivo: 'sem-curva' }]]);
});

test('below the number of Vídeos that lets the numbers weigh the result is too early to judge, and at that number it is not', () => {
  const dir = canalAprovado(PROJETO);
  const names = Array.from({ length: VIDEOS_MEDIDOS_PARA_PESAR }, (_, index) => `Vídeo ${index + 1}`);
  names.slice(0, VIDEOS_MEDIDOS_PARA_PESAR - 1).forEach((name) => publishedWithOpinion(dir, name, { pontos: [noteAt('trecho-parado', 266), noteAt('sem-valor', 30)] }));

  const below = calibrationOf(dir);
  assert.deepEqual([below.minimoParaJulgar, below.assistiu.videos, below.assistiu.podemJulgar], [VIDEOS_MEDIDOS_PARA_PESAR, VIDEOS_MEDIDOS_PARA_PESAR - 1, false]);

  publishedWithOpinion(dir, names.at(-1), { pontos: [noteAt('trecho-parado', 266), noteAt('sem-valor', 30)] });

  const atTheLimit = calibrationOf(dir);
  assert.deepEqual([atTheLimit.assistiu.videos, atTheLimit.assistiu.podemJulgar, atTheLimit.semAssistir.podemJulgar], [VIDEOS_MEDIDOS_PARA_PESAR, true, false]);
  assert.deepEqual(countsOf(atTheLimit.assistiu), [5, 5, 5, 10]);
  assert.deepEqual(codeRows(atTheLimit.assistiu), { ...noCodeCounts, 'trecho-parado': [5, 0], 'sem-valor': [0, 5] });
});

test('the count is read only: reading the history changes no file of the Estúdio', () => {
  const dir = canalAprovado(PROJETO);
  publishedWithOpinion(dir, 'Pompeia', { pontos: [noteAt('sem-valor', 30), noteAt('sem-valor', 31), noteAt('sem-valor', 32)] });
  const snapshot = () => filesUnder(dir).map((file) => [file, createHash('sha256').update(fs.readFileSync(path.join(dir, file))).digest('hex')]);
  const before = snapshot();

  const calibration = calibrationOf(dir);

  assert.deepEqual(codeRows(calibration.assistiu)['sem-valor'], [0, 3]);
  assert.deepEqual(snapshot(), before);
});

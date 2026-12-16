import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  P95_LIMIT_MS, MEDIAN_LIMIT_MS, WORD_ERROR_LIMIT, percentileOf, startDifferencesMs, verdictOf,
} from './support/speech-oracle.mjs';

const words = (...pairs) => pairs.map(([w, s]) => ({ w, s, e: s + 0.3 }));

test('the limits are the ones the spec adopts the batched speech model against', () => {
  assert.deepEqual([WORD_ERROR_LIMIT, MEDIAN_LIMIT_MS, P95_LIMIT_MS], [0.07, 20, 60]);
});

test('a start difference is read for each word the two decodes both heard, in milliseconds', () => {
  const sequential = words(['olá', 1.0], ['mundo', 2.0], ['hoje', 3.5]);
  const other = words(['Olá', 1.01], ['mundo.', 2.05]);
  assert.deepEqual(startDifferencesMs(sequential, other), [10, 50]);
});

test('a word one decode heard and the other did not is not a pair, and punctuation and accents do not make two words differ', () => {
  const sequential = words(['É', 0.5], ['o', 0.8], ['navio', 1.0], ['Carpátia,', 1.4], ['chegou', 2.0]);
  const other = words(['e', 0.52], ['chegou.', 2.03]);
  assert.deepEqual(startDifferencesMs(sequential, other), [20, 30]);
});

test('the same word said twice is paired in order', () => {
  const sequential = words(['a', 1.0], ['casa', 1.5], ['a', 2.0], ['casa', 2.5]);
  const other = words(['a', 1.1], ['casa', 1.6], ['a', 2.2], ['casa', 2.7]);
  assert.deepEqual(startDifferencesMs(sequential, other), [100, 100, 200, 200]);
});

test('a start difference is not distorted by the float error of subtracting two rounded starts', () => {
  assert.deepEqual(startDifferencesMs(words(['a', 1.01]), words(['a', 1.07])), [60]);
});

test('the percentile is the nearest rank: the smallest value with at least that share of the values at or below it', () => {
  const values = Array.from({ length: 20 }, (_, index) => index + 1);
  assert.equal(percentileOf(values, 0.95), 19);
  assert.equal(percentileOf(values, 0.5), 10);
  assert.equal(percentileOf([40, 10, 30, 20], 0.95), 40);
  assert.equal(percentileOf([7], 0.95), 7);
});

const SCRIPT = 'um dois três quatro cinco seis sete oito nove dez onze doze treze catorze quinze dezesseis dezessete dezoito dezenove vinte';
const spoken = (text, step = 1) => text.split(' ').map((w, index) => ({ w, s: index * step, e: index * step + 0.4 }));
const audio = (name, sequential, batched) => ({
  name, script: SCRIPT, sequentialWords: spoken(sequential), batchedWords: spoken(batched),
});
const withoutWord = (text, dropped) => spoken(text).filter(({ w }) => w !== dropped);

test('a batched decode that hears what the sequential hears, at the same starts, passes', () => {
  const verdict = verdictOf([audio('a', SCRIPT, SCRIPT), audio('b', SCRIPT.replace('dois', 'dos'), SCRIPT.replace('dois', 'dos'))]);
  assert.equal(verdict.passes, true);
  assert.deepEqual(verdict.failures, []);
  assert.deepEqual(verdict.starts, { pairs: 40, medianMs: 0, p95Ms: 0 });
  assert.deepEqual(verdict.audios.map(({ name, sequentialWer, batchedWer }) => [name, sequentialWer, batchedWer]), [['a', 0, 0], ['b', 0.05, 0.05]]);
});

test('a batched decode that hears better than the sequential passes', () => {
  assert.equal(verdictOf([audio('a', SCRIPT.replace('dois', 'dos'), SCRIPT)]).passes, true);
});

test('a batched decode that drops a word the sequential heard fails on that audio, naming it and both rates', () => {
  const dropped = { name: 'ingest', script: SCRIPT, sequentialWords: spoken(SCRIPT), batchedWords: withoutWord(SCRIPT, 'cinco') };
  const verdict = verdictOf([audio('a', SCRIPT, SCRIPT), dropped]);
  assert.equal(verdict.passes, false);
  assert.deepEqual(verdict.failures, ['ingest: the word error rate is 0.05, worse than the sequential decode\'s 0']);
});

test('a word error rate above 0.07 fails even when the sequential decode has the same', () => {
  const wrong = SCRIPT.replace('dois', 'dos').replace('três', 'tres e').replace('vinte', 'vint');
  const verdict = verdictOf([audio('a', wrong, wrong)]);
  assert.equal(verdict.passes, false);
  assert.deepEqual(verdict.failures, ['a: the word error rate is 0.15, above 0.07']);
});

const slid = (name, seconds) => ({
  name, script: SCRIPT, sequentialWords: spoken(SCRIPT), batchedWords: spoken(SCRIPT).map((word) => ({ ...word, s: word.s + seconds })),
});

test('start differences are judged over every word of every audio together, not audio by audio', () => {
  const steady = Array.from({ length: 9 }, (_, index) => slid(`steady ${index}`, 0));
  const verdict = verdictOf([...steady, slid('shifted by 80 ms', 0.08)]);
  assert.equal(verdict.starts.pairs, 200);
  assert.equal(verdict.starts.p95Ms, 80);
  assert.equal(verdict.passes, false);
  assert.deepEqual(verdict.failures, ['the p95 start difference is 80 ms, above 60 ms']);
});

test('one audio shifted by 30 ms pooled with nine steady ones keeps the p95 within bound', () => {
  const steady = Array.from({ length: 9 }, (_, index) => slid(`steady ${index}`, 0));
  const verdict = verdictOf([...steady, slid('shifted by 30 ms', 0.03)]);
  assert.equal(verdict.starts.p95Ms, 30);
  assert.equal(verdict.passes, true);
});

test('a median start difference above 20 ms fails', () => {
  const verdict = verdictOf([slid('a', 0.03), slid('b', 0.03)]);
  assert.equal(verdict.starts.medianMs, 30);
  assert.deepEqual(verdict.failures, ['the median start difference is 30 ms, above 20 ms']);
});

test('two decodes that share no word cannot pass on the strength of having no start to compare', () => {
  const verdict = verdictOf([{
    name: 'a', script: SCRIPT, sequentialWords: spoken(SCRIPT), batchedWords: spoken('x y z'),
  }]);
  assert.equal(verdict.passes, false);
  assert.ok(verdict.failures.includes('no word heard by the sequential decode was heard by the batched one'));
});

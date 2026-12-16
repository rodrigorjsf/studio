import { comparableWords, wordErrorRate } from './bake-off-script.mjs';

export const WORD_ERROR_LIMIT = 0.07;
export const MEDIAN_LIMIT_MS = 20;
export const P95_LIMIT_MS = 60;

const MS_PER_SECOND = 1000;
const P95 = 0.95;
const MEDIAN = 0.5;
const RATE_DIGITS = 4;

const roundedRate = (rate) => Number(rate.toFixed(RATE_DIGITS));

function comparableStarts(words) {
  return words
    .map(({ w, s }) => ({ token: comparableWords([w])[0], start: s }))
    .filter(({ token }) => token !== undefined);
}

function longestCommonRun(first, second) {
  const table = Array.from({ length: first.length + 1 }, () => new Array(second.length + 1).fill(0));
  for (let row = first.length - 1; row >= 0; row -= 1) {
    for (let column = second.length - 1; column >= 0; column -= 1) {
      table[row][column] = first[row].token === second[column].token
        ? table[row + 1][column + 1] + 1
        : Math.max(table[row + 1][column], table[row][column + 1]);
    }
  }
  const pairs = [];
  let row = 0;
  let column = 0;
  while (row < first.length && column < second.length) {
    if (first[row].token === second[column].token) {
      pairs.push([first[row], second[column]]);
      row += 1;
      column += 1;
    } else if (table[row + 1][column] >= table[row][column + 1]) row += 1;
    else column += 1;
  }
  return pairs;
}

export function startDifferencesMs(sequentialWords, otherWords) {
  return longestCommonRun(comparableStarts(sequentialWords), comparableStarts(otherWords))
    .map(([sequential, other]) => Math.abs(Math.round(sequential.start * MS_PER_SECOND) - Math.round(other.start * MS_PER_SECOND)));
}

export function percentileOf(values, share) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(share * sorted.length) - 1];
}

function audioVerdict({ name, script, sequentialWords, batchedWords }) {
  const sequentialWer = wordErrorRate(script, sequentialWords.map(({ w }) => w));
  const batchedWer = wordErrorRate(script, batchedWords.map(({ w }) => w));
  const differences = startDifferencesMs(sequentialWords, batchedWords);
  const failures = [
    ...(batchedWer > WORD_ERROR_LIMIT ? [`${name}: the word error rate is ${roundedRate(batchedWer)}, above ${WORD_ERROR_LIMIT}`] : []),
    ...(batchedWer > sequentialWer ? [`${name}: the word error rate is ${roundedRate(batchedWer)}, worse than the sequential decode's ${roundedRate(sequentialWer)}`] : []),
  ];
  return {
    differences,
    failures,
    summary: {
      name,
      sequentialWer: roundedRate(sequentialWer),
      batchedWer: roundedRate(batchedWer),
      pairs: differences.length,
      medianMs: percentileOf(differences, MEDIAN),
      p95Ms: percentileOf(differences, P95),
    },
  };
}

export function verdictOf(audios) {
  const judged = audios.map(audioVerdict);
  const differences = judged.flatMap((audio) => audio.differences);
  const starts = { pairs: differences.length, medianMs: percentileOf(differences, MEDIAN), p95Ms: percentileOf(differences, P95) };
  const failures = [
    ...judged.flatMap((audio) => audio.failures),
    ...(differences.length === 0 ? ['no word heard by the sequential decode was heard by the batched one'] : []),
    ...(starts.medianMs > MEDIAN_LIMIT_MS ? [`the median start difference is ${starts.medianMs} ms, above ${MEDIAN_LIMIT_MS} ms`] : []),
    ...(starts.p95Ms > P95_LIMIT_MS ? [`the p95 start difference is ${starts.p95Ms} ms, above ${P95_LIMIT_MS} ms`] : []),
  ];
  return {
    passes: failures.length === 0, failures, starts, audios: judged.map((audio) => audio.summary),
  };
}

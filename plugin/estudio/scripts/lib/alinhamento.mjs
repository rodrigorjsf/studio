import { spokenWords } from './fala-escrita.mjs';

export const SKIPPED_RUN_WORDS = 4;
export const ERROR_RATE_LIMIT = 0.1;
const MAX_ALIGNMENT_CELLS = 60e6;

export function tokensOf(words) {
  return words.flatMap(({
    w, s, e, spoken = w,
  }, source) => spokenWords(spoken).map((token) => ({
    token, inicio: s, fim: e, source, shown: w.trim(),
  })));
}

function commonEnds(reference, heard) {
  let head = 0;
  while (head < reference.length && head < heard.length && reference[head].token === heard[head].token) head += 1;
  let tail = 0;
  while (tail < reference.length - head && tail < heard.length - head
    && reference.at(-1 - tail).token === heard.at(-1 - tail).token) tail += 1;
  return { head, tail };
}

function editDistances(left, right) {
  const width = right.length + 1;
  const distance = new Uint16Array((left.length + 1) * width);
  for (let i = 0; i <= left.length; i += 1) distance[i * width] = i;
  for (let j = 0; j <= right.length; j += 1) distance[j] = j;
  for (let i = 1; i <= left.length; i += 1) {
    for (let j = 1; j <= right.length; j += 1) {
      const same = left[i - 1].token === right[j - 1].token ? 0 : 1;
      distance[i * width + j] = Math.min(distance[(i - 1) * width + j - 1] + same, distance[(i - 1) * width + j] + 1, distance[i * width + j - 1] + 1);
    }
  }
  return { distance, width };
}

function tracedOps(left, right, { distance, width }) {
  const ops = [];
  let i = left.length;
  let j = right.length;
  while (i > 0 || j > 0) {
    const here = distance[i * width + j];
    const same = i > 0 && j > 0 && left[i - 1].token === right[j - 1].token;
    if (i > 0 && j > 0 && here === distance[(i - 1) * width + j - 1] + (same ? 0 : 1)) {
      ops.push({ op: same ? 'match' : 'substituted', reference: left[i - 1], heard: right[j - 1] });
      i -= 1;
      j -= 1;
    } else if (i > 0 && here === distance[(i - 1) * width + j] + 1) {
      ops.push({ op: 'omitted', reference: left[i - 1] });
      i -= 1;
    } else {
      ops.push({ op: 'added', heard: right[j - 1] });
      j -= 1;
    }
  }
  return ops.reverse();
}

export function alignmentOps(reference, heard) {
  const { head, tail } = commonEnds(reference, heard);
  const left = reference.slice(head, reference.length - tail);
  const right = heard.slice(head, heard.length - tail);
  if ((left.length + 1) * (right.length + 1) > MAX_ALIGNMENT_CELLS) return null;
  const matched = (words, heardWords) => words.map((reference, index) => ({ op: 'match', reference, heard: heardWords[index] }));
  return [
    ...matched(reference.slice(0, head), heard.slice(0, head)),
    ...tracedOps(left, right, editDistances(left, right)),
    ...matched(reference.slice(reference.length - tail), heard.slice(heard.length - tail)),
  ];
}

export const wordCount = (tokens) => new Set(tokens.map(({ source }) => source)).size;

const firstTokenOfEachWord = (tokens) => [...new Map(tokens.map((token) => [token.source, token])).values()]
  .sort((left, right) => left.source - right.source);

function omittedRuns(ops) {
  const runs = [];
  let current = [];
  for (const { op, reference } of [...ops, { op: 'end' }]) {
    if (op === 'omitted') {
      current.push(reference);
    } else {
      const run = firstTokenOfEachWord(current);
      if (run.length >= SKIPPED_RUN_WORDS) runs.push(run);
      current = [];
    }
  }
  return runs;
}

export function speechErrors(ops, referenceCount) {
  const words = (kinds, side) => wordCount(ops.filter(({ op }) => kinds.includes(op)).map((op) => op[side]));
  const substituted = words(['substituted'], 'reference');
  const added = words(['added'], 'heard');
  const errors = words(['substituted', 'omitted'], 'reference') + added;
  const runs = omittedRuns(ops);
  const scatteredRate = (errors - runs.reduce((sum, run) => sum + run.length, 0)) / referenceCount;
  return {
    errors, substituted, added, runs, scatteredRate,
  };
}

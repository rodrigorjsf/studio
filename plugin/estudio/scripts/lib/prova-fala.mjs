import path from 'node:path';
import { transcriptProblem } from './ingest.mjs';
import { kitOfVideo } from './kit.mjs';
import { PALAVRAS, TRANSCRICAO_DA_PROVA } from './layout.mjs';
import { inconclusive } from './pacote.mjs';
import { transcribe } from './referencia.mjs';
import { normalizedWords, readJson } from './valores.mjs';

const SKIPPED_RUN_WORDS = 4;
const ERROR_RATE_LIMIT = 0.1;
const MAX_ALIGNMENT_CELLS = 60e6;
const DEFAULT_LANGUAGE = 'pt';

const roundTo = (digits, value) => Math.round(value * 10 ** digits) / 10 ** digits;

function tokensOf(words) {
  return words.flatMap(({ w, s }, source) => normalizedWords(w).map((token) => ({ token, inicio: s, source, shown: w.trim() })));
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
      ops.push({ op: same ? 'match' : 'substituted', word: left[i - 1] });
      i -= 1;
      j -= 1;
    } else if (i > 0 && here === distance[(i - 1) * width + j] + 1) {
      ops.push({ op: 'omitted', word: left[i - 1] });
      i -= 1;
    } else {
      ops.push({ op: 'added' });
      j -= 1;
    }
  }
  return ops.reverse();
}

function alignmentOps(reference, heard) {
  const { head, tail } = commonEnds(reference, heard);
  const left = reference.slice(head, reference.length - tail);
  const right = heard.slice(head, heard.length - tail);
  if ((left.length + 1) * (right.length + 1) > MAX_ALIGNMENT_CELLS) return null;
  const matched = (words) => words.map((word) => ({ op: 'match', word }));
  return [
    ...matched(reference.slice(0, head)),
    ...tracedOps(left, right, editDistances(left, right)),
    ...matched(reference.slice(reference.length - tail)),
  ];
}

function omittedRuns(ops) {
  const runs = [];
  let current = [];
  for (const { op, word } of [...ops, { op: 'end' }]) {
    if (op === 'omitted') {
      current.push(word);
    } else {
      if (current.length >= SKIPPED_RUN_WORDS) {
        const shownBySource = new Map(current.map(({ source, shown }) => [source, shown]));
        runs.push({ texto: [...shownBySource.values()].join(' '), palavras: current.length, inicio: roundTo(3, current[0].inicio) });
      }
      current = [];
    }
  }
  return runs;
}

function compare(masterWords, heardWords) {
  const reference = tokensOf(masterWords);
  const heard = tokensOf(heardWords);
  if (reference.length === 0) return inconclusive('speech', 'the Master transcript has no words to compare with');
  const ops = alignmentOps(reference, heard);
  if (!ops) return inconclusive('speech', 'the transcripts are too long to compare word by word');
  const count = (kind) => ops.filter(({ op }) => op === kind).length;
  const errors = count('substituted') + count('omitted') + count('added');
  const omitidas = omittedRuns(ops);
  const scatteredRate = (errors - omitidas.reduce((sum, { palavras }) => sum + palavras, 0)) / reference.length;
  const problems = [
    ...omitidas.map(({ texto, palavras, inicio }) => `skips "${texto}" (${palavras} words, from ${inicio} s of the Master)`),
    ...(scatteredRate > ERROR_RATE_LIMIT ? [`the speech differs from the Master transcript in ${Math.round(scatteredRate * 100)}% of its words (${ERROR_RATE_LIMIT * 100}% at most)`] : []),
  ];
  return {
    check: 'speech',
    status: problems.length > 0 ? 'failed' : 'passed',
    ...(problems.length > 0 ? { message: problems.join('; ') } : {}),
    taxaDeErro: roundTo(3, errors / reference.length),
    palavrasDoMaster: reference.length,
    palavrasDoRender: heard.length,
    omitidas,
    trocadas: count('substituted'),
    acrescentadas: count('added'),
  };
}

export function speechEntry({ python, modelos, tipo, dir, renderFile, pacoteFolder }) {
  if (tipo === 'narrado') return inconclusive('speech', 'the reference of a Narrado Vídeo is its approved script, not a Master transcript');
  if (!python) return inconclusive('speech', 'needs the computer\'s Python with the speech model, which the computer check did not find');
  const masterWords = readJson(path.join(dir, PALAVRAS));
  if (masterWords === undefined || transcriptProblem(masterWords)) return inconclusive('speech', `the Master has no usable transcript (${PALAVRAS}): the ingest writes it`);
  const idioma = String(kitOfVideo(dir)?.canal?.idioma ?? DEFAULT_LANGUAGE).split('-')[0].toLowerCase();
  const folder = path.join(dir, ...pacoteFolder.split('/'), TRANSCRICAO_DA_PROVA);
  const heard = transcribe({ python, video: renderFile, folder, modelos, idioma });
  if (heard.reason) return inconclusive('speech', `the speech model could not transcribe the render (${heard.reason}): ${heard.message}`);
  return compare(masterWords, heard.words);
}

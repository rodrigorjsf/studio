import path from 'node:path';
import { ERROR_RATE_LIMIT, alignmentOps, speechErrors, tokensOf } from './alinhamento.mjs';
import { transcriptProblem } from './ingest.mjs';
import { kitOfVideo } from './kit.mjs';
import { PALAVRAS, TRANSCRICAO_DA_PROVA } from './layout.mjs';
import { inconclusive } from './pacote.mjs';
import { transcribe } from './referencia.mjs';
import { readJson } from './valores.mjs';

const DEFAULT_LANGUAGE = 'pt';

const roundTo = (digits, value) => Math.round(value * 10 ** digits) / 10 ** digits;

function skippedRun(run) {
  const shownBySource = new Map(run.map(({ source, shown }) => [source, shown]));
  return { texto: [...shownBySource.values()].join(' '), palavras: run.length, inicio: roundTo(3, run[0].inicio) };
}

function compare(masterWords, heardWords) {
  const reference = tokensOf(masterWords);
  const heard = tokensOf(heardWords);
  if (reference.length === 0) return inconclusive('speech', 'the Master transcript has no words to compare with');
  const ops = alignmentOps(reference, heard);
  if (!ops) return inconclusive('speech', 'the transcripts are too long to compare word by word');
  const {
    errors, substituted, added, runs, scatteredRate,
  } = speechErrors(ops, reference.length);
  const omitidas = runs.map(skippedRun);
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
    trocadas: substituted,
    acrescentadas: added,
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

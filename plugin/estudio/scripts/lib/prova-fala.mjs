import path from 'node:path';
import {
  ERROR_RATE_LIMIT, alignmentOps, speechErrors, tokensOf, wordCount,
} from './alinhamento.mjs';
import { transcriptProblem } from './ingest.mjs';
import { PALAVRAS, TRANSCRICAO_DA_PROVA } from './layout.mjs';
import { inconclusive } from './pacote.mjs';
import { tem } from './perspectiva.mjs';
import { wordingOf } from './qc.mjs';
import { speechLanguageOf, transcribeScheduled } from './referencia.mjs';
import { readJson } from './valores.mjs';

const WORDING = {
  gravacao: {
    reference: 'the Master transcript',
    unusable: `the Master has no usable transcript (${PALAVRAS}): the ingest writes it`,
  },
  narracao: {
    reference: 'the approved script',
    unusable: `the approved script has no usable word list (${PALAVRAS}): the Narração's lock writes it`,
  },
};

const speechWordingOf = (tipo) => (tem(tipo, 'narracao') ? WORDING.narracao : WORDING.gravacao);

const roundTo = (digits, value) => Math.round(value * 10 ** digits) / 10 ** digits;

function skippedRun(run) {
  const shownBySource = new Map(run.map(({ source, shown }) => [source, shown]));
  return { texto: [...shownBySource.values()].join(' '), palavras: run.length, inicio: roundTo(3, run[0].inicio) };
}

// A run the speech model skipped is still said when the second instrument, aligned on its own
// against the same reference, hears most of its words where the reference says them: one model
// that drops a sentence of a long render is a hole in that model, not in the render.
const SECOND_HEARD_SHARE = 0.75;
const SECOND_CLOCK_SECONDS = 1;

function heardBySecond(reference, secondWords) {
  const ops = alignmentOps(reference, tokensOf(secondWords));
  if (!ops) return null;
  return new Set(ops
    .filter(({ op, reference: said, heard }) => op === 'match' && Math.abs(heard.inicio - said.inicio) <= SECOND_CLOCK_SECONDS)
    .map(({ reference: said }) => said.source));
}

async function splitBySecond(runs, reference, hearSecond) {
  if (runs.length === 0 || !hearSecond) return { skipped: runs, confirmed: [] };
  const second = await hearSecond();
  const heard = second.words ? heardBySecond(reference, second.words) : null;
  if (!heard) return { skipped: runs, confirmed: [] };
  const saidEnough = (run) => run.filter(({ source }) => heard.has(source)).length >= SECOND_HEARD_SHARE * run.length;
  return { skipped: runs.filter((run) => !saidEnough(run)), confirmed: runs.filter(saidEnough) };
}

async function compare(referenceWords, heardWords, wording, hearSecond) {
  const reference = tokensOf(referenceWords);
  const heard = tokensOf(heardWords);
  if (reference.length === 0) return inconclusive('speech', `${wording.reference} has no words to compare with`);
  const ops = alignmentOps(reference, heard);
  if (!ops) return inconclusive('speech', 'the transcripts are too long to compare word by word');
  const {
    errors, substituted, added, runs, scatteredRate,
  } = speechErrors(ops, wordCount(reference));
  const { skipped, confirmed } = await splitBySecond(runs, reference, hearSecond);
  const omitidas = skipped.map(skippedRun);
  const problems = [
    ...omitidas.map(({ texto, palavras, inicio }) => `skips "${texto}" (${palavras} words, from ${inicio} s of ${wording.clock})`),
    ...(scatteredRate > ERROR_RATE_LIMIT ? [`the speech differs from ${wording.reference} in ${Math.round(scatteredRate * 100)}% of its words (${ERROR_RATE_LIMIT * 100}% at most)`] : []),
  ];
  return {
    check: 'speech',
    status: problems.length > 0 ? 'failed' : 'passed',
    ...(problems.length > 0 ? { message: problems.join('; ') } : {}),
    taxaDeErro: roundTo(3, errors / wordCount(reference)),
    palavrasDoMaster: reference.length,
    palavrasDoRender: heard.length,
    omitidas,
    trocadas: substituted,
    acrescentadas: added,
    ...(confirmed.length > 0 ? { ouvidasPeloSegundoInstrumento: confirmed.map(skippedRun) } : {}),
  };
}

export async function listenToRender({
  scheduler, python, modelos, tipo, dir, renderFile, pacoteFolder,
}) {
  const wording = speechWordingOf(tipo);
  if (!python) return { unfit: inconclusive('speech', 'needs the computer\'s Python with the speech model, which the computer check did not find') };
  const referenceWords = readJson(path.join(dir, PALAVRAS));
  if (referenceWords === undefined || transcriptProblem(referenceWords)) return { unfit: inconclusive('speech', wording.unusable) };
  const folder = path.join(dir, ...pacoteFolder.split('/'), TRANSCRICAO_DA_PROVA);
  const heard = await transcribeScheduled({
    scheduler, python, video: renderFile, folder, modelos, idioma: speechLanguageOf(dir),
  });
  return { referenceWords, heard };
}

export async function speechEntry({ listening, tipo, hearSecond = null }) {
  const { unfit, referenceWords, heard } = await listening;
  if (unfit) return unfit;
  if (heard.reason) return inconclusive('speech', `the speech model could not transcribe the render (${heard.reason}): ${heard.message}`);
  const wording = speechWordingOf(tipo);
  const entry = await compare(referenceWords, heard.words, { ...wording, clock: wordingOf(tipo).source }, hearSecond);
  return heard.dispositivo ? { ...entry, dispositivo: heard.dispositivo } : entry;
}

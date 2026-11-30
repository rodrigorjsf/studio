import fs from 'node:fs';
import { sha256Of } from '../../mcp/file-hash.mjs';
import {
  ERROR_RATE_LIMIT, alignmentOps, speechErrors, tokensOf,
} from './alinhamento.mjs';
import { kitOfVideo } from './kit.mjs';
import {
  NARRACAO_ALINHAMENTO, NARRACAO_AUDIO, NARRACAO_FALA, NARRACAO_MAPA,
} from './layout.mjs';
import {
  assemblyProblem, at, narracaoStage, scriptWordsOf,
} from './narracao-estagio.mjs';
import { transcribe } from './referencia.mjs';
import { nowOf, readJson } from './valores.mjs';

const DEFAULT_LANGUAGE = 'pt';
const INSTRUMENT = 'faster-whisper';
const MILLISECONDS = 1000;
const MOST_DIFFERENCES_SHOWN = 40;

const roundMs = (value) => Math.round(value * MILLISECONDS) / MILLISECONDS;

function anchorsOf(ops) {
  const anchors = new Map();
  for (const { op, reference, heard } of ops) {
    if (op === 'match' || op === 'substituted') anchors.set(reference.source, { s: heard.inicio, e: heard.fim });
  }
  return anchors;
}

function spread(words, first, end, from, until) {
  const span = Math.max(until - from, 0);
  const total = words.slice(first, end).reduce((sum, { w }) => sum + w.length, 0);
  let used = 0;
  for (let index = first; index < end; index += 1) {
    const start = from + span * (used / total);
    used += words[index].w.length;
    words[index] = {
      w: words[index].w, s: start, e: from + span * (used / total), estimada: true,
    };
  }
}

function timedWords(scriptWords, ops, duration) {
  const anchors = anchorsOf(ops);
  const words = scriptWords.map((w, index) => ({ w, ...anchors.get(index) }));
  let index = 0;
  while (index < words.length) {
    if (words[index].s !== undefined) {
      index += 1;
    } else {
      let end = index;
      while (end < words.length && words[end].s === undefined) end += 1;
      spread(words, index, end, words[index - 1]?.e ?? 0, words[end]?.s ?? duration);
      index = end;
    }
  }
  return words.map(({
    w, s, e, estimada,
  }) => ({
    w, s: roundMs(s), e: roundMs(e), ...(estimada ? { estimada: true } : {}),
  }));
}

function problemsOf({ runs, scatteredRate }, words, owners) {
  return [
    ...runs.map((run) => ({
      codigo: 'skipped-words',
      trecho: owners[run[0].source],
      mensagem: `the narration skips "${run.map(({ shown }) => shown).join(' ')}" (${run.length} words, from ${words[run[0].source].s} s)`,
    })),
    ...(scatteredRate > ERROR_RATE_LIMIT
      ? [{ codigo: 'speech-differs', mensagem: `the narration differs from the script in ${Math.round(scatteredRate * 100)}% of its words (${ERROR_RATE_LIMIT * 100}% at most)` }]
      : []),
  ];
}

const differencesOf = (ops, words, owners) => ops
  .filter(({ op }) => op === 'substituted' || op === 'omitted')
  .map(({ reference, heard }) => ({
    palavra: reference.shown, ouvida: heard?.shown ?? null, trecho: owners[reference.source], inicio: words[reference.source].s,
  }));

function alignmentOver(scriptWords, ops, errors, duration) {
  const words = timedWords(scriptWords.map(({ w }) => w), ops, duration);
  const owners = scriptWords.map(({ trecho }) => trecho);
  const problemas = problemsOf(errors, words, owners);
  return {
    palavras: words,
    problemas,
    pronto: problemas.length === 0,
    taxaDeErro: Math.round((errors.errors / words.length) * MILLISECONDS) / MILLISECONDS,
    diferencas: differencesOf(ops, words, owners),
  };
}

export function alinharNarracao(folder, projetoNome, videoNome, python, modelos) {
  const {
    refusal, projeto, video, dir, locked, trechos,
  } = narracaoStage(folder, projetoNome, videoNome);
  if (refusal) return { aligned: false, ...refusal };
  const refuse = (reason, extra = {}) => ({
    aligned: false, reason, projeto, video, ...extra,
  });
  if (locked) return refuse('narracao-locked', { aprovadoEm: locked.aprovadoEm });
  const stale = assemblyProblem(dir, trechos);
  if (stale) return refuse(stale);

  const idioma = String(kitOfVideo(dir)?.canal?.idioma ?? DEFAULT_LANGUAGE).split('-')[0].toLowerCase();
  const heard = transcribe({
    python, video: at(dir, NARRACAO_AUDIO), folder: at(dir, NARRACAO_FALA), modelos, idioma,
  });
  if (heard.reason) return refuse(heard.reason, { message: heard.message });

  const scriptWords = scriptWordsOf(trechos);
  const reference = tokensOf(scriptWords.map(({ w }) => ({ w, s: 0, e: 0 })));
  const ops = alignmentOps(reference, tokensOf(heard.words));
  if (!ops) return refuse('too-long');
  const alignment = alignmentOver(scriptWords, ops, speechErrors(ops, reference.length), readJson(at(dir, NARRACAO_MAPA)).duracaoSeg);
  const estimadas = alignment.palavras.filter(({ estimada }) => estimada).length;
  fs.writeFileSync(at(dir, NARRACAO_ALINHAMENTO), `${JSON.stringify({
    schemaVersion: 1,
    alinhadoEm: nowOf().toISOString(),
    audioSha256: sha256Of(at(dir, NARRACAO_AUDIO)),
    instrumento: INSTRUMENT,
    ...alignment,
  }, null, 2)}\n`);
  return {
    aligned: true,
    projeto,
    video,
    pronto: alignment.pronto,
    problemas: alignment.problemas,
    taxaDeErro: alignment.taxaDeErro,
    palavras: alignment.palavras.length,
    palavrasEstimadas: estimadas,
    diferencas: alignment.diferencas.slice(0, MOST_DIFFERENCES_SHOWN),
    totalDeDiferencas: alignment.diferencas.length,
    arquivo: NARRACAO_ALINHAMENTO,
  };
}

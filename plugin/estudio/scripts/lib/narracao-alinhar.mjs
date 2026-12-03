import fs from 'node:fs';
import { sha256Of } from '../../mcp/file-hash.mjs';
import {
  ERROR_RATE_LIMIT, alignmentOps, speechErrors, tokensOf,
} from './alinhamento.mjs';
import {
  NARRACAO_ALINHAMENTO, NARRACAO_AUDIO, NARRACAO_FALA, NARRACAO_MAPA,
} from './layout.mjs';
import { narracaoStage, scriptWordsOf, videoPath } from './narracao-estagio.mjs';
import { roundMs } from './medidas.mjs';
import { speechLanguageOf, transcribe } from './referencia.mjs';
import { nowOf, readJson } from './valores.mjs';

const INSTRUMENT = 'faster-whisper';
const MOST_DIFFERENCES_SHOWN = 40;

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

const differencesOf = (ops, words, owners) => [...new Map(ops
  .filter(({ op }) => op === 'substituted' || op === 'omitted')
  .map((op) => [op.reference.source, op])).values()]
  .map(({ reference, heard }) => ({
    palavra: reference.shown, ouvida: heard?.shown ?? null, trecho: owners[reference.source], inicio: words[reference.source].s,
  }));

function alignmentOver(scriptWords, ops, errors, duration) {
  const words = timedWords(scriptWords.map(({ w }) => w), ops, duration);
  const owners = scriptWords.map(({ trecho }) => trecho);
  const problemas = problemsOf(errors, words, owners);
  return {
    palavras: words,
    palavrasEstimadas: words.filter(({ estimada }) => estimada).length,
    problemas,
    pronto: problemas.length === 0,
    taxaDeErro: roundMs(errors.errors / words.length),
    diferencas: differencesOf(ops, words, owners),
  };
}

export function alignScript(scriptWords, heardWords, duration) {
  const reference = tokensOf(scriptWords.map(({ w }) => ({ w, s: 0, e: 0 })));
  const ops = alignmentOps(reference, tokensOf(heardWords));
  return ops ? alignmentOver(scriptWords, ops, speechErrors(ops, scriptWords.length), duration) : null;
}

export function alinharNarracao(folder, projetoNome, videoNome, python, modelos) {
  const {
    refusal, projeto, video, dir, trechos,
  } = narracaoStage(folder, projetoNome, videoNome, { changes: true, assembled: true });
  if (refusal) return { aligned: false, ...refusal };
  const refuse = (reason, extra = {}) => ({
    aligned: false, reason, projeto, video, ...extra,
  });
  const heard = transcribe({
    python, video: videoPath(dir, NARRACAO_AUDIO), folder: videoPath(dir, NARRACAO_FALA), modelos, idioma: speechLanguageOf(dir),
  });
  if (heard.reason) return refuse(heard.reason, { message: heard.message });

  const alignment = alignScript(scriptWordsOf(trechos), heard.words, readJson(videoPath(dir, NARRACAO_MAPA)).duracaoSeg);
  if (!alignment) return refuse('too-long');
  fs.writeFileSync(videoPath(dir, NARRACAO_ALINHAMENTO), `${JSON.stringify({
    schemaVersion: 1,
    alinhadoEm: nowOf().toISOString(),
    audioSha256: sha256Of(videoPath(dir, NARRACAO_AUDIO)),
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
    palavrasEstimadas: alignment.palavrasEstimadas,
    diferencas: alignment.diferencas.slice(0, MOST_DIFFERENCES_SHOWN),
    totalDeDiferencas: alignment.diferencas.length,
    arquivo: NARRACAO_ALINHAMENTO,
    ...(heard.dispositivo ? { dispositivo: heard.dispositivo } : {}),
  };
}

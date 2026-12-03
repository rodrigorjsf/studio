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
import { heardWordsIn, speechLanguageOf, transcribeEach } from './referencia.mjs';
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

const referenceOf = (scriptWords) => tokensOf(scriptWords.map(({ w }) => ({ w, s: 0, e: 0 })));

export function alignScript(scriptWords, heardWords, duration) {
  const ops = alignmentOps(referenceOf(scriptWords), tokensOf(heardWords));
  return ops ? alignmentOver(scriptWords, ops, speechErrors(ops, scriptWords.length), duration) : null;
}

function opsOfStretches(scriptWords, heardByStretch) {
  const reference = referenceOf(scriptWords);
  const ops = [];
  let heardBefore = 0;
  for (const { id, words } of heardByStretch) {
    const own = reference.filter(({ source }) => scriptWords[source].trecho === id);
    const heard = tokensOf(words).map((token) => ({ ...token, source: token.source + heardBefore }));
    heardBefore += words.length;
    const stretchOps = alignmentOps(own, heard);
    if (!stretchOps) return null;
    ops.push(...stretchOps);
  }
  return ops;
}

export function alignStretches(scriptWords, heardByStretch, duration) {
  const ops = opsOfStretches(scriptWords, heardByStretch);
  return ops ? alignmentOver(scriptWords, ops, speechErrors(ops, scriptWords.length), duration) : null;
}

const heardFolderOf = (dir, { sha256 }, idioma) => videoPath(dir, `${NARRACAO_FALA}/${sha256}.${idioma}`);

function checkedWordsIn(folder) {
  const { words, problem } = heardWordsIn(folder);
  return problem === null ? words : null;
}

function hearStretches({ dir, stretches, python, modelos }) {
  const idioma = speechLanguageOf(dir);
  const folderOf = (stretch) => heardFolderOf(dir, stretch, idioma);
  const wordsByFolder = new Map();
  const unheard = new Map();
  for (const stretch of stretches) {
    const folder = folderOf(stretch);
    const words = checkedWordsIn(folder);
    if (words === null) unheard.set(folder, { video: videoPath(dir, stretch.arquivo), folder });
    else wordsByFolder.set(folder, words);
  }
  const files = [...unheard.values()];
  const hearing = files.length > 0 ? transcribeEach({ python, files, modelos, idioma }) : {};
  if (hearing.reason) return { reason: hearing.reason, message: hearing.message };
  files.forEach(({ folder }, index) => wordsByFolder.set(folder, hearing.heard[index]));
  return {
    heardByStretch: stretches.map((stretch) => ({
      id: stretch.id,
      words: wordsByFolder.get(folderOf(stretch)).map(({ w, s, e }) => ({ w, s: roundMs(s + stretch.inicio), e: roundMs(e + stretch.inicio) })),
    })),
    device: hearing.dispositivo ?? null,
  };
}

export function alinharNarracao(folder, projetoNome, videoNome, python, modelos) {
  const {
    refusal, projeto, video, dir, trechos,
  } = narracaoStage(folder, projetoNome, videoNome, { changes: true, assembled: true });
  if (refusal) return { aligned: false, ...refusal };
  const refuse = (reason, extra = {}) => ({
    aligned: false, reason, projeto, video, ...extra,
  });
  const { duracaoSeg, trechos: stretches } = readJson(videoPath(dir, NARRACAO_MAPA));
  const heard = hearStretches({
    dir, stretches, python, modelos,
  });
  if (heard.reason) return refuse(heard.reason, { message: heard.message });

  const alignment = alignStretches(scriptWordsOf(trechos), heard.heardByStretch, duracaoSeg);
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
    ...(heard.device ? { dispositivo: heard.device } : {}),
  };
}

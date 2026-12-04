import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { decodeAudio, encodeWav } from '../../mcp/wav.mjs';
import {
  ERROR_RATE_LIMIT, alignmentOps, speechErrors, tokensOf,
} from './alinhamento.mjs';
import {
  NARRACAO_ALINHAMENTO, NARRACAO_AUDIO, NARRACAO_FALA, NARRACAO_MAPA,
} from './layout.mjs';
import { narracaoStage, scriptWordsOf, videoPath } from './narracao-estagio.mjs';
import { roundMs } from './medidas.mjs';
import {
  WORDS_FILE, heardWordsIn, speechLanguageOf, transcribe, transcribeEach,
} from './referencia.mjs';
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

const heardFolderOf = (dir, sha256, idioma) => videoPath(dir, `${NARRACAO_FALA}/${sha256}.${idioma}`);

function checkedWordsIn(folder) {
  const { words, problem } = heardWordsIn(folder);
  return problem === null ? words : null;
}

function wordsOfEachStretch(words, stretches) {
  const slices = stretches.map(() => []);
  let index = 0;
  for (const word of words) {
    while (index + 1 < stretches.length && word.s >= stretches[index + 1].inicio) index += 1;
    slices[index].push(word);
  }
  return slices;
}

function keepWords(folder, words) {
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, WORDS_FILE), JSON.stringify(words));
}

function hearWholeNarration({ dir, stretches, folders, python, modelos, idioma }) {
  const audio = videoPath(dir, NARRACAO_AUDIO);
  const hearing = transcribe({
    python, video: audio, folder: heardFolderOf(dir, sha256Of(audio), idioma), modelos, idioma,
  });
  if (hearing.reason) return hearing;
  wordsOfEachStretch(hearing.words, stretches).forEach((words, index) => {
    keepWords(folders[index], words.map(({ w, s, e }) => ({ w, s: roundMs(s - stretches[index].inicio), e: roundMs(e - stretches[index].inicio) })));
  });
  return { dispositivo: hearing.dispositivo };
}

export const CONTEXT_SECONDS = 10;

const withinStretch = (stretches, index) => ({ s }) => (index === 0 || s >= stretches[index].inicio)
  && (index + 1 === stretches.length || s < stretches[index + 1].inicio);

function contextClipsOf({ dir, stretches, folders, changed }) {
  const { samples, sampleRate } = decodeAudio(fs.readFileSync(videoPath(dir, NARRACAO_AUDIO)));
  return changed.map((index) => {
    const from = Math.max(stretches[index].inicio - CONTEXT_SECONDS, 0);
    const until = stretches[index].fim + CONTEXT_SECONDS;
    const video = path.join(folders[index], path.basename(stretches[index].arquivo));
    fs.mkdirSync(folders[index], { recursive: true });
    fs.writeFileSync(video, encodeWav(samples.subarray(Math.round(from * sampleRate), Math.round(until * sampleRate)), sampleRate));
    return {
      index, video, folder: folders[index], from,
    };
  });
}

function hearInContext({ dir, stretches, folders, changed, python, modelos, idioma }) {
  const clips = contextClipsOf({
    dir, stretches, folders, changed,
  });
  const hearing = transcribeEach({
    python, files: clips.map(({ video, folder }) => ({ video, folder })), modelos, idioma,
  });
  clips.forEach(({ video }) => fs.rmSync(video, { force: true }));
  if (hearing.reason) {
    clips.forEach(({ folder }) => fs.rmSync(path.join(folder, WORDS_FILE), { force: true }));
    return hearing;
  }
  clips.forEach(({ index, folder, from }, clip) => {
    const { inicio } = stretches[index];
    keepWords(folder, hearing.heard[clip]
      .map(({ w, s, e }) => ({ w, s: roundMs(s + from), e: roundMs(e + from) }))
      .filter(withinStretch(stretches, index))
      .map(({ w, s, e }) => ({ w, s: roundMs(s - inicio), e: roundMs(e - inicio) })));
  });
  return { dispositivo: hearing.dispositivo };
}

function hearChangedStretches({ dir, stretches, folders, python, modelos, idioma }) {
  const changed = stretches.map((_, index) => index).filter((index) => checkedWordsIn(folders[index]) === null);
  if (changed.length === 0) return {};
  if (changed.length === stretches.length) {
    return hearWholeNarration({
      dir, stretches, folders, python, modelos, idioma,
    });
  }
  return hearInContext({
    dir, stretches, folders, changed, python, modelos, idioma,
  });
}

function hearNarration({ dir, stretches, python, modelos }) {
  const idioma = speechLanguageOf(dir);
  const folders = stretches.map(({ sha256 }) => heardFolderOf(dir, sha256, idioma));
  const hearing = hearChangedStretches({
    dir, stretches, folders, python, modelos, idioma,
  });
  if (hearing.reason) return { reason: hearing.reason, message: hearing.message };
  return {
    words: stretches.flatMap((stretch, index) => checkedWordsIn(folders[index])
      .map(({ w, s, e }) => ({ w, s: roundMs(s + stretch.inicio), e: roundMs(e + stretch.inicio) }))),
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
  const heard = hearNarration({
    dir, stretches, python, modelos,
  });
  if (heard.reason) return refuse(heard.reason, { message: heard.message });

  const alignment = alignScript(scriptWordsOf(trechos), heard.words, duracaoSeg);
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

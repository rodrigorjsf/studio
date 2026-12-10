import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { writeAtomically } from '../../mcp/outputs.mjs';
import {
  decodeAudio, encodeWav, fadedEdges, joinWithoutClicks,
} from '../../mcp/wav.mjs';
import { claimlessSentences } from './dossie.mjs';
import { shortsOf } from './entrega-narrado.mjs';
import { nfc } from './estado.mjs';
import { SAME_TIME, isNumber, plain } from './gatilho.mjs';
import { kitOfVideo } from './kit.mjs';
import {
  CURTO_REFERENCIA, DOSSIE, GANCHO_AUDIO, GANCHO_FALA, NARRACAO, NARRACAO_AUDIO, NARRACAO_REGISTRO, PALAVRAS, PLANO, VIDEO_KIT,
} from './layout.mjs';
import { addPlacement, openProjeto } from './licencas.mjs';
import { alignScript } from './narracao-alinhar.mjs';
import { lockOf, openedOnFirstWord, videoPath } from './narracao-estagio.mjs';
import { isInsideVideo, narradoShotReference } from './plano-narrado.mjs';
import { nameProblem } from './projeto.mjs';
import { roundMs } from './medidas.mjs';
import { wordsWithSpokenForms } from './numeros-por-extenso.mjs';
import { speechLanguageOf, transcribe } from './referencia.mjs';
import { scriptSentences } from './roteiro.mjs';
import {
  isLine, isObject, nowOf, parseJsonObject, readJson,
} from './valores.mjs';
import {
  createNarradoVideo, findVideo, readVideoRecord,
} from './video.mjs';

export const SHORT_MIN_SECONDS = 45;
export const SHORT_MAX_SECONDS = 60;
export const SHORTS_PER_TOPIC = 3;
const HOOK_MAX_SECONDS = 10;
const HOOK_MAX_CHARACTERS = 200;
const CUT_MARGIN_SECONDS = 0.15;
const REQUEST_SHAPE = 'inicio and fim, each {indice, palavra}, and optionally gancho';
const REQUEST_KEYS = ['inicio', 'fim', 'gancho'];

function wordReferenceProblem(reference, name) {
  if (!isObject(reference) || !Number.isInteger(reference.indice) || typeof reference.palavra !== 'string' || reference.palavra.trim() === '') {
    return `${name} must be {indice, palavra}: the index of a word of the locked Narração and the word`;
  }
  return null;
}

function parseRequest(requestText) {
  const { value, problem } = parseJsonObject(requestText, REQUEST_SHAPE);
  if (problem) return { problem };
  const unknown = Object.keys(value).find((key) => !REQUEST_KEYS.includes(key));
  if (unknown) return { problem: `${unknown} is not an input of a Short (${REQUEST_KEYS.join(', ')})` };
  const problemOfWords = wordReferenceProblem(value.inicio, 'inicio') ?? wordReferenceProblem(value.fim, 'fim');
  if (problemOfWords) return { problem: problemOfWords };
  const hook = value.gancho ?? null;
  if (hook !== null && (!isLine(hook) || [...hook].length > HOOK_MAX_CHARACTERS)) {
    return { problem: `gancho must be one line of at most ${HOOK_MAX_CHARACTERS} characters, the extra line the Short narrates before its stretch` };
  }
  return { request: { inicio: value.inicio, fim: value.fim, gancho: hook } };
}

function longVideoOf(folder, projetoNome, longoNome) {
  const found = findVideo(folder, projetoNome, longoNome);
  if (found.refusal) return { refusal: found.refusal };
  const { projeto, video, dir, tipo } = found;
  const refuse = (reason, extra = {}) => ({ refusal: { reason, projeto, video, ...extra } });
  if (tipo !== 'narrado') return refuse('not-narrado');
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { refusal };
  if (isLine(record.videoLongo)) return refuse('not-long-video', { videoLongo: record.videoLongo });
  const reference = narradoShotReference(dir);
  if (reference.reason) return refuse(reference.reason);
  return {
    projeto, video, dir, palavras: reference.palavras, lock: reference.lock,
  };
}

// Where two words of the Narração touch, the aligner's border between them can fall inside the
// sound of one: a cut there keeps a scrap of the word outside the stretch. The cut then moves to
// the quietest moment around that border, when it is clearly quieter than the border itself.
const GLUED_SECONDS = 2 * CUT_MARGIN_SECONDS;
const SEARCH_BEFORE_SECONDS = 0.15;
const SEARCH_INTO_SECONDS = 0.12;
const FRAME_SECONDS = 0.01;
const STEP_SECONDS = 0.005;
const QUIETER_SHARE = 0.5;

function loudnessAt(audio, seconds) {
  const { samples, sampleRate } = audio;
  const half = Math.round((FRAME_SECONDS * sampleRate) / 2);
  const center = Math.round(seconds * sampleRate);
  let sum = 0;
  let count = 0;
  for (let index = Math.max(0, center - half); index < Math.min(samples.length, center + half); index += 1) {
    sum += samples[index] * samples[index];
    count += 1;
  }
  return count === 0 ? 0 : Math.sqrt(sum / count);
}

function quietestNear(audio, border, from, to) {
  if (!audio) return border;
  let best = { at: border, loudness: loudnessAt(audio, border) };
  const atBorder = best.loudness;
  for (let at = from; at <= to; at += STEP_SECONDS) {
    const loudness = loudnessAt(audio, at);
    if (loudness < best.loudness) best = { at, loudness };
  }
  return best.loudness < QUIETER_SHARE * atBorder ? best.at : border;
}

function cutOf({ palavras, lock }, { inicio, fim }, audio = null) {
  const [first, last] = [palavras[inicio.indice], palavras[fim.indice]];
  const [before, after] = [palavras[inicio.indice - 1], palavras[fim.indice + 1]];
  let from = before ? Math.min(first.s, Math.max(first.s - CUT_MARGIN_SECONDS, (before.e + first.s) / 2)) : Math.max(0, first.s - CUT_MARGIN_SECONDS);
  let until = after ? Math.max(last.e, Math.min(last.e + CUT_MARGIN_SECONDS, (last.e + after.s) / 2)) : Math.min(lock.duracaoSeg, last.e + CUT_MARGIN_SECONDS);
  if (before && first.s - before.e < GLUED_SECONDS) {
    from = quietestNear(audio, from, Math.max(before.s, first.s - SEARCH_BEFORE_SECONDS), Math.min(first.e, first.s + SEARCH_INTO_SECONDS));
  }
  if (after && after.s - last.e < GLUED_SECONDS) {
    until = quietestNear(audio, until, Math.max(last.s, last.e - SEARCH_INTO_SECONDS), Math.min(after.e, last.e + SEARCH_BEFORE_SECONDS));
  }
  return { de: roundMs(from), ate: roundMs(until) };
}

const narrationAudio = (long) => decodeAudio(fs.readFileSync(videoPath(long.dir, NARRACAO_AUDIO)));

function stretchProblem({ palavras }, { inicio, fim }) {
  const outside = [inicio, fim].find(({ indice }) => indice < 0 || indice >= palavras.length);
  if (outside) return `the word ${outside.indice} is not in the Narração (its words are 0 to ${palavras.length - 1})`;
  if (inicio.indice > fim.indice) return `the stretch ends at word ${fim.indice}, before it starts at word ${inicio.indice}`;
  const wrong = [inicio, fim].find(({ indice, palavra }) => plain(palavras[indice].w) !== plain(palavra));
  if (wrong) return `word ${wrong.indice} of the Narração is ${JSON.stringify(palavras[wrong.indice].w)}, not ${JSON.stringify(wrong.palavra)}`;
  return null;
}

const isShortLength = (seconds, floor) => seconds <= SHORT_MAX_SECONDS + SAME_TIME && seconds >= floor - SAME_TIME;

function lengthProblem(seconds, hook) {
  const floor = hook === null ? SHORT_MIN_SECONDS : SHORT_MIN_SECONDS - HOOK_MAX_SECONDS;
  if (!isShortLength(seconds, floor)) {
    const asks = hook === null ? `${SHORT_MIN_SECONDS} to ${SHORT_MAX_SECONDS} s` : `at most ${SHORT_MAX_SECONDS} s, and at least ${floor} s so that its hook line brings it to ${SHORT_MIN_SECONDS}`;
    return `the stretch lasts ${seconds} s; a Short lasts ${SHORT_MIN_SECONDS} to ${SHORT_MAX_SECONDS} s and its stretch ${asks}`;
  }
  return null;
}

function stretchOf(long, reference, cut = null) {
  const audio = narrationAudio(long);
  const { samples, sampleRate } = audio;
  const { de, ate } = cut ?? cutOf(long, reference, audio);
  const [from, until] = [Math.round(de * sampleRate), Math.round(ate * sampleRate)];
  const words = long.palavras.slice(reference.inicio.indice, reference.fim.indice + 1).map((word) => ({
    ...word, s: roundMs(Math.max(0, word.s - de)), e: roundMs(Math.max(0, word.e - de)),
  }));
  return {
    de, ate, sampleRate, samples: samples.slice(from, until), words,
  };
}

function hookProblem(hook, long) {
  if (hook === null) return null;
  const claims = readJson(path.join(long.dir, DOSSIE))?.afirmacoes;
  const claimless = claimlessSentences(scriptSentences(hook), Array.isArray(claims) ? claims.filter((claim) => typeof claim?.frase === 'string') : []);
  return claimless.length === 0 ? null : claimless;
}

function reusedAssets(folder, projetoNome, long, short, { de, ate }) {
  const cenas = readJson(path.join(long.dir, PLANO))?.cenas;
  const registro = openProjeto(folder, projetoNome);
  const copied = new Map();
  (Array.isArray(cenas) ? cenas : []).forEach((cena, index) => {
    const source = isInsideVideo(cena?.ativo) ? videoPath(long.dir, cena.ativo) : null;
    const overlaps = isNumber(cena?.inicio) && isNumber(cena?.fim) && cena.inicio < ate && cena.fim > de;
    if (!overlaps || !source || !fs.statSync(source, { throwIfNoEntry: false })?.isFile() || copied.has(cena.ativo)) return;
    copied.set(cena.ativo, {
      arquivo: cena.ativo, tipo: cena.tipo, daCena: index + 1, source,
    });
  });
  return [...copied.values()].map(({ source, ...asset }) => {
    const target = videoPath(short.dir, asset.arquivo);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(source, target);
    const entry = registro.entradas?.find((candidate) => candidate.hash === sha256Of(target));
    if (entry) addPlacement(registro, entry.id, short.video, `reaproveitado de ${long.video}, cena ${asset.daCena}`);
    return { ...asset, registrado: entry !== undefined };
  });
}

function lockNarracao(dir, { long, reference, samples, sampleRate, words }) {
  fs.mkdirSync(videoPath(dir, NARRACAO), { recursive: true });
  fs.mkdirSync(path.dirname(videoPath(dir, PALAVRAS)), { recursive: true });
  writeAtomically(videoPath(dir, NARRACAO_AUDIO), encodeWav(fadedEdges(samples, sampleRate), sampleRate), 'the narration');
  fs.writeFileSync(videoPath(dir, PALAVRAS), `${JSON.stringify(openedOnFirstWord(words), null, 1)}\n`);
  const duracaoSeg = roundMs(samples.length / sampleRate);
  fs.writeFileSync(videoPath(dir, NARRACAO_REGISTRO), `${JSON.stringify({
    schemaVersion: 1,
    aprovadoEm: nowOf().toISOString(),
    arquivo: NARRACAO_AUDIO,
    sha256: sha256Of(videoPath(dir, NARRACAO_AUDIO)),
    duracaoSeg,
    palavras: words.length,
    palavrasEstimadas: words.filter(({ estimada }) => estimada).length,
    instrumento: long.lock.instrumento ?? null,
    alinhamento: null,
    curto: CURTO_REFERENCIA,
    voz: reference.voz,
  }, null, 2)}\n`);
  return duracaoSeg;
}

function creationProblem(folder, projetoNome, curtoNome, long, request) {
  const refuse = (reason, extra = {}) => ({
    refusal: {
      reason, projeto: long.projeto, video: nfc(String(curtoNome)), videoLongo: long.video, ...extra,
    },
  });
  const nameIssue = nameProblem(curtoNome);
  if (nameIssue) return refuse('invalid-name', { message: nameIssue });
  if (!findVideo(folder, projetoNome, curtoNome).refusal) return refuse('already-exists');
  const siblings = shortsOf(folder, projetoNome, long.video);
  if (siblings.length >= SHORTS_PER_TOPIC) return refuse('shorts-limit', { curtos: siblings.map(({ video }) => video) });
  const outside = stretchProblem(long, request);
  if (outside) return refuse('stretch-outside-narracao', { message: outside });
  const cut = cutOf(long, request, narrationAudio(long));
  const seconds = roundMs(cut.ate - cut.de);
  const lengthIssue = lengthProblem(seconds, request.gancho);
  if (lengthIssue) return refuse('stretch-length', { message: lengthIssue, duracaoSeg: seconds });
  const claimless = hookProblem(request.gancho, long);
  if (claimless) return refuse('gancho-claimless', { frases: claimless });
  return { cut };
}

const referenceOf = (long, request, cut, kit) => ({
  schemaVersion: 1,
  videoLongo: long.video,
  inicio: request.inicio,
  fim: request.fim,
  deSeg: cut.de,
  ateSeg: cut.ate,
  narracaoSha256: long.lock.sha256,
  voz: long.lock.voz ?? kit?.canal?.voz ?? null,
  gancho: request.gancho,
});

export function novoCurto(folder, projetoNome, longoNome, curtoNome, requestText) {
  const { request, problem } = parseRequest(requestText);
  if (problem) return { created: false, reason: 'invalid-request', message: problem };
  const long = longVideoOf(folder, projetoNome, longoNome);
  if (long.refusal) return { created: false, ...long.refusal };
  const checked = creationProblem(folder, projetoNome, curtoNome, long, request);
  if (checked.refusal) return { created: false, ...checked.refusal };
  const { cut } = checked;

  const kit = kitOfVideo(long.dir);
  const video = nfc(curtoNome);
  const dir = createNarradoVideo(path.resolve(long.dir, '..', '..'), video, { status: 'Planejamento', videoLongo: long.video });
  fs.writeFileSync(path.join(dir, VIDEO_KIT), `${JSON.stringify(kit, null, 2)}\n`);
  const reference = referenceOf(long, request, cut, kit);
  fs.mkdirSync(videoPath(dir, NARRACAO), { recursive: true });
  fs.writeFileSync(videoPath(dir, CURTO_REFERENCIA), `${JSON.stringify(reference, null, 2)}\n`);
  const base = {
    created: true,
    projeto: long.projeto,
    video,
    videoLongo: long.video,
    tipo: 'narrado',
    status: 'Planejamento',
    path: `projetos/${long.projeto}/videos/${video}`,
    trecho: { inicio: request.inicio, fim: request.fim, deSeg: cut.de, ateSeg: cut.ate },
    ativos: reusedAssets(folder, projetoNome, long, { video, dir }, cut),
  };
  if (request.gancho !== null) {
    return {
      ...base,
      narracao: 'aguardando-gancho',
      gancho: {
        texto: request.gancho, pasta: NARRACAO, arquivo: GANCHO_AUDIO, nomeDoArquivo: path.posix.basename(GANCHO_AUDIO), voz: reference.voz,
      },
    };
  }
  const stretch = stretchOf(long, request, cut);
  const duracaoSeg = lockNarracao(dir, {
    long, reference, samples: stretch.samples, sampleRate: stretch.sampleRate, words: stretch.words,
  });
  return {
    ...base, narracao: 'travada', duracaoSeg, palavras: stretch.words.length, gancho: null,
  };
}

function shortStage(folder, projetoNome, curtoNome) {
  const found = findVideo(folder, projetoNome, curtoNome);
  if (found.refusal) return { refusal: found.refusal };
  const { projeto, video, dir, tipo } = found;
  const refuse = (reason, extra = {}) => ({ refusal: { reason, projeto, video, ...extra } });
  if (tipo !== 'narrado') return refuse('not-narrado');
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { refusal };
  if (!isLine(record.videoLongo)) return refuse('not-curto');
  const locked = lockOf(dir);
  if (locked) return refuse('narracao-locked', { aprovadoEm: locked.aprovadoEm });
  const reference = readJson(videoPath(dir, CURTO_REFERENCIA));
  if (!isObject(reference) || typeof reference.gancho !== 'string') return refuse('no-gancho');
  const long = longVideoOf(folder, projetoNome, reference.videoLongo);
  if (long.refusal) return { refusal: long.refusal };
  if (long.lock.sha256 !== reference.narracaoSha256) return refuse('narracao-changed', { videoLongo: long.video });
  return {
    projeto, video, dir, reference, long,
  };
}

function hookClip(dir, reference) {
  const file = videoPath(dir, GANCHO_AUDIO);
  if (!fs.existsSync(file)) return { reason: 'gancho-not-narrated', details: { texto: reference.gancho, arquivo: GANCHO_AUDIO, voz: reference.voz } };
  try {
    return { clip: decodeAudio(fs.readFileSync(file)) };
  } catch {
    return { reason: 'unreadable-audio', details: { arquivo: GANCHO_AUDIO } };
  }
}

function hookWords(dir, reference, hookSeconds, { python, modelos }) {
  const heard = transcribe({
    python, video: videoPath(dir, GANCHO_AUDIO), folder: videoPath(dir, GANCHO_FALA), modelos, idioma: speechLanguageOf(dir),
  });
  if (heard.reason) return { reason: heard.reason, details: { message: heard.message } };
  const alignment = alignScript(wordsWithSpokenForms(reference.gancho).map((word) => ({ ...word, trecho: 1 })), heard.words, hookSeconds);
  if (!alignment) return { reason: 'too-long', details: {} };
  if (!alignment.pronto) return { reason: 'not-ready', details: { problemas: alignment.problemas } };
  return { words: alignment.palavras };
}

export function montarCurto(folder, projetoNome, curtoNome, python, modelos) {
  const stage = shortStage(folder, projetoNome, curtoNome);
  if (stage.refusal) return { assembled: false, ...stage.refusal };
  const {
    projeto, video, dir, reference, long,
  } = stage;
  const refuse = (reason, extra = {}) => ({
    assembled: false, reason, projeto, video, ...extra,
  });
  const hook = hookClip(dir, reference);
  if (hook.reason) return refuse(hook.reason, hook.details);
  // The stretch the Short was created with, as its reference records it.
  const recorded = isNumber(reference.deSeg) && isNumber(reference.ateSeg) ? { de: reference.deSeg, ate: reference.ateSeg } : null;
  const stretch = stretchOf(long, reference, recorded);
  if (hook.clip.sampleRate !== stretch.sampleRate) return refuse('mixed-sample-rates', { taxas: [hook.clip.sampleRate, stretch.sampleRate] });
  const hookSeconds = roundMs(hook.clip.samples.length / hook.clip.sampleRate);
  if (hookSeconds > HOOK_MAX_SECONDS) return refuse('gancho-too-long', { duracaoSeg: hookSeconds, maximoSeg: HOOK_MAX_SECONDS });
  const heard = hookWords(dir, reference, hookSeconds, { python, modelos });
  if (heard.reason) return refuse(heard.reason, heard.details);

  const samples = joinWithoutClicks([hook.clip.samples, stretch.samples], stretch.sampleRate);
  const duracaoSeg = roundMs(samples.length / stretch.sampleRate);
  if (!isShortLength(duracaoSeg, SHORT_MIN_SECONDS)) {
    return refuse('short-length', { duracaoSeg, message: `the Short would last ${duracaoSeg} s with its hook line; it lasts ${SHORT_MIN_SECONDS} to ${SHORT_MAX_SECONDS} s` });
  }
  const shifted = stretch.words.map((word) => ({ ...word, s: roundMs(word.s + hookSeconds), e: roundMs(word.e + hookSeconds) }));
  lockNarracao(dir, {
    long, reference, samples, sampleRate: stretch.sampleRate, words: [...heard.words, ...shifted],
  });
  return {
    assembled: true,
    projeto,
    video,
    videoLongo: long.video,
    narracao: 'travada',
    duracaoSeg,
    ganchoSeg: hookSeconds,
    palavras: heard.words.length + shifted.length,
    arquivo: NARRACAO_AUDIO,
    palavrasArquivo: PALAVRAS,
  };
}

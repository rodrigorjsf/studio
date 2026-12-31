import fs from 'node:fs';
import path from 'node:path';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { writeAtomically } from '../../mcp/outputs.mjs';
import {
  decodeAudio, encodeWav, fadedEdges, joinWithoutClicks,
} from '../../mcp/wav.mjs';
import { isAnimation } from './animacao-plano.mjs';
import { claimlessSentences, claimsInScript } from './dossie.mjs';
import { shortsOf } from './entrega-narrado.mjs';
import { nfc } from './estado.mjs';
import { SAME_TIME, isNumber, plain } from './gatilho.mjs';
import { kitOfShort, kitOfVideo } from './kit.mjs';
import {
  CURTO_REFERENCIA, DOSSIE, GANCHO_AUDIO, GANCHO_FALA, NARRACAO, NARRACAO_AUDIO, NARRACAO_PRONUNCIA, NARRACAO_REGISTRO, PALAVRAS, PLANO, ROTEIRO,
  ROTEIRO_CURTO_AUDIO, ROTEIRO_CURTO_FALA, VIDEO_KIT,
} from './layout.mjs';
import { REUSED_FROM, addPlacement, openProjeto } from './licencas.mjs';
import {
  OWN_SCRIPT_MIN_SECONDS, SHORT_MAX_SECONDS, SHORT_MIN_SECONDS, SHORTS_PER_TOPIC,
} from './limites.mjs';
import { alignScript } from './narracao-alinhar.mjs';
import {
  lockOf, openedOnFirstWord, videoPath, wordsOfStretch,
} from './narracao-estagio.mjs';
import { isStage } from './palco.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import { isInsideVideo, narradoShotReference } from './plano-narrado.mjs';
import { nameProblem } from './projeto.mjs';
import { roundMs } from './medidas.mjs';
import { wordsWithSpokenForms } from './numeros-por-extenso.mjs';
import { namesToHear } from './pronuncia.mjs';
import { speechLanguageOf, transcribe } from './referencia.mjs';
import { narratedLines, scriptSentences } from './roteiro.mjs';
import {
  isLine, isObject, nowOf, parseJsonObject, readJson, sameText,
} from './valores.mjs';
import { scriptJudgement } from './veredito.mjs';
import {
  createNarradoVideo, findVideo, isShort, readVideoRecord,
} from './video.mjs';

const HOOK_MAX_SECONDS = 10;
const HOOK_MAX_CHARACTERS = 200;
const OWN_SCRIPT_MAX_CHARACTERS = 1000;
const CUT_MARGIN_SECONDS = 0.15;
const REQUEST_SHAPE = 'promessa and entrega, then inicio and fim, each {indice, palavra}, and optionally gancho; or roteiro, cenas and optionally afirmacoes';
const STRETCH_KEYS = ['inicio', 'fim', 'gancho'];
const SCRIPT_KEYS = ['roteiro', 'cenas', 'afirmacoes'];
const PROMISE_PARTS = {
  promessa: 'what the Short promises a viewer who never saw the long Vídeo',
  entrega: 'what the Short delivers by itself, so that no one needs the long Vídeo to take it away',
};
const REQUEST_KEYS = [...Object.keys(PROMISE_PARTS), ...STRETCH_KEYS, ...SCRIPT_KEYS];

function wordReferenceProblem(reference, name) {
  if (!isObject(reference) || !Number.isInteger(reference.indice) || typeof reference.palavra !== 'string' || reference.palavra.trim() === '') {
    return `${name} must be {indice, palavra}: the index of a word of the locked Narração and the word`;
  }
  return null;
}

const isText = (value) => typeof value === 'string' && value.trim() !== '';

function restatedClaimsProblem(claims) {
  if (claims === undefined) return null;
  const shape = 'afirmacoes must be a list of {id, frase, de}: a fact of the Short said in its own words, and the ids of the long Vídeo\'s Dossiê claims it restates';
  if (!Array.isArray(claims)) return shape;
  const bad = claims.find((claim) => !isObject(claim) || !isText(claim.id) || !isLine(claim.frase)
    || !Array.isArray(claim.de) || claim.de.length === 0 || !claim.de.every(isText));
  if (bad) return shape;
  const ids = claims.map(({ id }) => id);
  return new Set(ids).size === ids.length ? null : 'afirmacoes repeats an id';
}

function parseScriptRequest(value) {
  const mixed = STRETCH_KEYS.find((key) => Object.hasOwn(value, key));
  if (mixed) return { problem: `a Short with its own roteiro takes no ${mixed}: it is narrated whole, not cut from the long Narração` };
  if (!isText(value.roteiro) || [...value.roteiro].length > OWN_SCRIPT_MAX_CHARACTERS) {
    return { problem: `roteiro must be the Short's whole script, at most ${OWN_SCRIPT_MAX_CHARACTERS} characters` };
  }
  const { cenas } = value;
  if (!Array.isArray(cenas) || cenas.length === 0 || !cenas.every((cena) => Number.isInteger(cena) && cena >= 1) || new Set(cenas).size !== cenas.length) {
    return { problem: 'cenas must list, once each, the numbers (from 1) of the long Plano\'s scenes whose images the Short shows' };
  }
  const claimsIssue = restatedClaimsProblem(value.afirmacoes);
  if (claimsIssue) return { problem: claimsIssue };
  return {
    request: {
      roteiro: value.roteiro.trim(), cenas, afirmacoes: value.afirmacoes ?? [], inicio: null, fim: null, gancho: null,
    },
  };
}

function parseStretchRequest(value) {
  const stray = SCRIPT_KEYS.find((key) => Object.hasOwn(value, key));
  if (stray) return { problem: `${stray} goes with a roteiro of the Short's own` };
  const problemOfWords = wordReferenceProblem(value.inicio, 'inicio') ?? wordReferenceProblem(value.fim, 'fim');
  if (problemOfWords) return { problem: problemOfWords };
  const hook = value.gancho ?? null;
  if (hook !== null && (!isLine(hook) || [...hook].length > HOOK_MAX_CHARACTERS)) {
    return { problem: `gancho must be one line of at most ${HOOK_MAX_CHARACTERS} characters, the extra line the Short narrates before its stretch` };
  }
  return {
    request: {
      inicio: value.inicio, fim: value.fim, gancho: hook, roteiro: null,
    },
  };
}

function promiseProblem(value) {
  const missing = Object.keys(PROMISE_PARTS).find((key) => !isLine(value[key]));
  return missing ? `${missing} must be one line of text, one sentence: ${PROMISE_PARTS[missing]}` : null;
}

function parseRequest(requestText) {
  const { value, problem } = parseJsonObject(requestText, REQUEST_SHAPE);
  if (problem) return { problem };
  const unknown = Object.keys(value).find((key) => !REQUEST_KEYS.includes(key));
  if (unknown) return { problem: `${unknown} is not an input of a Short (${REQUEST_KEYS.join(', ')})` };
  const parsed = Object.hasOwn(value, 'roteiro') ? parseScriptRequest(value) : parseStretchRequest(value);
  if (parsed.problem) return parsed;
  const missing = promiseProblem(value);
  if (missing) return { problem: missing };
  return { request: { ...parsed.request, promessa: value.promessa.trim(), entrega: value.entrega.trim() } };
}

function longVideoOf(folder, projetoNome, longoNome) {
  const found = findVideo(folder, projetoNome, longoNome);
  if (found.refusal) return { refusal: found.refusal };
  const { projeto, video, dir, tipo } = found;
  const refuse = (reason, extra = {}) => ({ refusal: { reason, projeto, video, ...extra } });
  if (!tem(tipo, 'curtos')) return refuse(semRecurso(tipo, 'curtos'));
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { refusal };
  if (isShort(record)) return refuse('not-long-video', { videoLongo: record.videoLongo });
  const reference = narradoShotReference(dir);
  if (reference.reason) return refuse(reference.reason);
  return {
    projeto, tipo, video, dir, palavras: reference.palavras, lock: reference.lock,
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
  const words = wordsOfStretch(long.palavras, reference, de);
  return {
    de, ate, sampleRate, samples: samples.slice(from, until), words,
  };
}

const longFootage = (long) => {
  const gravacoes = readJson(path.join(long.dir, DOSSIE))?.gravacoes;
  return Array.isArray(gravacoes) ? { gravacoes } : {};
};

const longClaims = (long) => {
  const claims = readJson(path.join(long.dir, DOSSIE))?.afirmacoes;
  return Array.isArray(claims) ? claims.filter((claim) => isObject(claim) && typeof claim.frase === 'string') : [];
};

function claimlessOf(text, claims) {
  const claimless = claimlessSentences(scriptSentences(text), claims);
  return claimless.length === 0 ? null : claimless;
}

const hookProblem = (hook, long) => (hook === null ? null : claimlessOf(hook, longClaims(long)));

const longScenes = (long) => {
  const cenas = readJson(path.join(long.dir, PLANO))?.cenas;
  return Array.isArray(cenas) ? cenas : [];
};

// The facts a Short says in its own words, each with the sources of the long claims it restates,
// so the Short has a Dossiê of its own that the Verificador de fatos can hold its script against.
function restatedClaims(long, afirmacoes) {
  const byId = new Map(longClaims(long).filter((claim) => typeof claim.id === 'string').map((claim) => [claim.id, claim]));
  const unknown = afirmacoes.flatMap(({ de }) => de).filter((id) => !byId.has(id));
  if (unknown.length > 0) return { unknown: [...new Set(unknown)] };
  const clash = afirmacoes.find(({ id }) => byId.has(id));
  if (clash) return { clash: clash.id };
  return {
    claims: afirmacoes.map(({ id, frase, de }) => {
      const sources = new Map();
      de.flatMap((claimId) => byId.get(claimId).fontes ?? []).forEach((fonte) => sources.set(JSON.stringify(fonte), fonte));
      const divergencias = de.map((claimId) => byId.get(claimId).divergencia).filter(isText);
      return {
        id, frase, fontes: [...sources.values()], divergencia: divergencias.length > 0 ? divergencias.join(' ') : null, reafirma: de,
      };
    }),
  };
}

const overStretch = ({ de, ate }) => (cena) => isNumber(cena?.inicio) && isNumber(cena?.fim) && cena.inicio < ate && cena.fim > de;
const ofScenes = (numbers) => (cena, index) => numbers.includes(index + 1);

const fileOfScene = (long, cena) => {
  const source = isInsideVideo(cena?.ativo) ? videoPath(long.dir, cena.ativo) : null;
  return source && fs.statSync(source, { throwIfNoEntry: false })?.isFile() ? source : null;
};

// A drawing or a maquette is made by the studio itself: a Short whose long Vídeo has not drawn it yet
// takes the file when it is there.
const needsNoFile = (cena) => cena?.tipo === 'cartao' || isStage(cena);

// What the Short's shot must say of a clip it shows again, and how long the clip surely lasts.
function clipFactsOf(cena) {
  const {
    midia, registro, gravadoEm, nivel, modelo, entende, medidas, inicio, fim,
  } = cena;
  const segundos = roundMs(fim - inicio);
  if (isAnimation(cena)) return { nivel, modelo, entende, medidas, segundos };
  return midia === 'video' ? { midia, registro, ...(gravadoEm && { gravadoEm }), segundos } : {};
}

function reusedAssets(folder, projetoNome, long, short, picks) {
  const cenas = longScenes(long);
  const registro = openProjeto(folder, projetoNome);
  const copied = new Map();
  cenas.forEach((cena, index) => {
    const source = fileOfScene(long, cena);
    if (!picks(cena, index) || !source || copied.has(cena.ativo)) return;
    copied.set(cena.ativo, {
      arquivo: cena.ativo, tipo: cena.tipo, daCena: index + 1, ...clipFactsOf(cena), source,
    });
  });
  return [...copied.values()].map(({ source, ...asset }) => {
    const target = videoPath(short.dir, asset.arquivo);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(source, target);
    const entry = registro.entradas?.find((candidate) => candidate.hash === sha256Of(target));
    if (entry) addPlacement(registro, entry.id, short.video, `${REUSED_FROM} ${long.video}, cena ${asset.daCena}`);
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

function scriptProblem(long, request, refuse) {
  const scenes = longScenes(long);
  const outside = request.cenas.filter((cena) => cena > scenes.length);
  if (outside.length > 0) return refuse('cenas-outside-plano', { cenas: outside, cenasDoLongo: scenes.length });
  const waiting = request.cenas.filter((cena) => !needsNoFile(scenes[cena - 1]) && !fileOfScene(long, scenes[cena - 1]));
  if (waiting.length > 0) return refuse('cenas-without-file', { cenas: waiting });
  const restated = restatedClaims(long, request.afirmacoes);
  if (restated.unknown) return refuse('afirmacao-unknown', { afirmacoes: restated.unknown });
  if (restated.clash) return refuse('invalid-request', { message: `the id ${restated.clash} is already a claim of the long Vídeo's Dossiê` });
  const sentences = scriptSentences(request.roteiro);
  const unsaid = restated.claims.filter((claim) => claimsInScript(sentences, [claim]).length === 0).map(({ id }) => id);
  if (unsaid.length > 0) return refuse('afirmacao-not-in-roteiro', { afirmacoes: unsaid });
  const claimless = claimlessOf(request.roteiro, [...longClaims(long), ...restated.claims]);
  if (claimless) return refuse('roteiro-claimless', { frases: claimless });
  return { restated: restated.claims };
}

const promiseOfShort = ({ dir }) => readVideoRecord({ dir }).record?.promessa;

const samePromise = (first, second) => isLine(first) && isLine(second) && sameText(first, second);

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
  const sibling = siblings.find((short) => samePromise(promiseOfShort(short), request.promessa));
  if (sibling) return refuse('promessa-repeated', { curto: sibling.video, promessa: request.promessa });
  if (request.roteiro !== null) return scriptProblem(long, request, refuse);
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
  deSeg: cut?.de ?? null,
  ateSeg: cut?.ate ?? null,
  narracaoSha256: long.lock.sha256,
  voz: long.lock.voz ?? kit?.canal?.voz ?? null,
  gancho: request.gancho,
  ...(request.roteiro === null ? {} : { roteiro: request.roteiro, cenas: request.cenas }),
});

function ownScriptShort(long, request, { dir, reference, restated, base }) {
  const said = claimsInScript(scriptSentences(request.roteiro), longClaims(long).filter((claim) => !restated.some(({ id }) => id === claim.id)));
  fs.writeFileSync(path.join(dir, ROTEIRO), `${request.roteiro}\n`);
  fs.writeFileSync(path.join(dir, DOSSIE), `${JSON.stringify({ schemaVersion: 1, afirmacoes: [...said, ...restated], ...longFootage(long) }, null, 2)}\n`);
  return {
    ...base,
    narracao: 'aguardando-roteiro',
    roteiro: {
      texto: request.roteiro,
      pasta: NARRACAO,
      arquivo: ROTEIRO_CURTO_AUDIO,
      nomeDoArquivo: path.posix.basename(ROTEIRO_CURTO_AUDIO),
      voz: reference.voz,
      afirmacoesProprias: restated.length,
    },
  };
}

export function novoCurto(folder, projetoNome, longoNome, curtoNome, requestText) {
  const { request, problem } = parseRequest(requestText);
  if (problem) return { created: false, reason: 'invalid-request', message: problem };
  const long = longVideoOf(folder, projetoNome, longoNome);
  if (long.refusal) return { created: false, ...long.refusal };
  const checked = creationProblem(folder, projetoNome, curtoNome, long, request);
  if (checked.refusal) return { created: false, ...checked.refusal };
  const { cut = null, restated = [] } = checked;

  const { kit, legendas } = kitOfShort(kitOfVideo(long.dir));
  const video = nfc(curtoNome);
  const promise = { promessa: request.promessa, entrega: request.entrega };
  const dir = createNarradoVideo(path.resolve(long.dir, '..', '..'), video, { status: 'Planejamento', videoLongo: long.video, promise });
  fs.writeFileSync(path.join(dir, VIDEO_KIT), `${JSON.stringify(kit, null, 2)}\n`);
  const reference = referenceOf(long, request, cut, kit);
  fs.mkdirSync(videoPath(dir, NARRACAO), { recursive: true });
  if (fs.existsSync(videoPath(long.dir, NARRACAO_PRONUNCIA))) fs.copyFileSync(videoPath(long.dir, NARRACAO_PRONUNCIA), videoPath(dir, NARRACAO_PRONUNCIA));
  fs.writeFileSync(videoPath(dir, CURTO_REFERENCIA), `${JSON.stringify(reference, null, 2)}\n`);
  const base = {
    created: true,
    projeto: long.projeto,
    video,
    videoLongo: long.video,
    tipo: long.tipo,
    status: 'Planejamento',
    ...promise,
    path: `projetos/${long.projeto}/videos/${video}`,
    legendas,
    trecho: cut === null ? null : {
      inicio: request.inicio, fim: request.fim, deSeg: cut.de, ateSeg: cut.ate,
    },
    ativos: reusedAssets(folder, projetoNome, long, { video, dir }, cut === null ? ofScenes(request.cenas) : overStretch(cut)),
  };
  if (request.roteiro !== null) return ownScriptShort(long, request, { dir, reference, restated, base });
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
  if (!tem(tipo, 'curtos')) return refuse(semRecurso(tipo, 'curtos'));
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { refusal };
  if (!isShort(record)) return refuse('not-curto');
  const locked = lockOf(dir);
  if (locked) return refuse('narracao-locked', { aprovadoEm: locked.aprovadoEm });
  const reference = readJson(videoPath(dir, CURTO_REFERENCIA));
  if (!isObject(reference) || (typeof reference.gancho !== 'string' && typeof reference.roteiro !== 'string')) return refuse('no-gancho');
  const long = longVideoOf(folder, projetoNome, reference.videoLongo);
  if (long.refusal) return { refusal: long.refusal };
  // A Short with a script of its own uses none of the long audio, so a new take of it changes nothing.
  if (typeof reference.roteiro !== 'string' && long.lock.sha256 !== reference.narracaoSha256) return refuse('narracao-changed', { videoLongo: long.video });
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

const hookWords = (dir, reference, hookSeconds, tools) => heardScript(dir, reference.gancho, hookSeconds, tools, { audio: GANCHO_AUDIO, fala: GANCHO_FALA });

function ownScriptClip(dir, reference, texto) {
  const file = videoPath(dir, ROTEIRO_CURTO_AUDIO);
  if (!fs.existsSync(file)) return { reason: 'roteiro-not-narrated', details: { texto, arquivo: ROTEIRO_CURTO_AUDIO, voz: reference.voz } };
  try {
    return { clip: decodeAudio(fs.readFileSync(file)) };
  } catch {
    return { reason: 'unreadable-audio', details: { arquivo: ROTEIRO_CURTO_AUDIO } };
  }
}

function heardScript(dir, text, seconds, { python, modelos }, { audio, fala }) {
  const heard = transcribe({
    python, video: videoPath(dir, audio), folder: videoPath(dir, fala), modelos, idioma: speechLanguageOf(dir),
  });
  if (heard.reason) return { reason: heard.reason, details: { message: heard.message } };
  const alignment = alignScript(wordsWithSpokenForms(text).map((word) => ({ ...word, trecho: 1 })), heard.words, seconds);
  if (!alignment) return { reason: 'too-long', details: {} };
  if (!alignment.pronto) return { reason: 'not-ready', details: { problemas: alignment.problemas } };
  return { words: alignment.palavras, nomesParaOuvir: namesToHear(dir, [{ id: 1, texto: text }], alignment) };
}

// A Short with a script of its own: its narration is the take of that script alone, checked
// word by word against the script, and locked once it lasts as long as a Short may. The script is
// `roteiro.md`, the text the Críticos judged: the one in the reference is only what it started as.
function montarRoteiroProprio(stage, tools, refuse) {
  const {
    projeto, video, dir, reference, long,
  } = stage;
  const { refusal, pontoEmAberto } = scriptJudgement(dir);
  const { reason: unjudged, ...unjudgedDetails } = refusal ?? {};
  if (unjudged) return refuse(unjudged, unjudgedDetails);
  const roteiro = narratedLines(fs.readFileSync(path.join(dir, ROTEIRO), 'utf8')).join('\n');
  const take = ownScriptClip(dir, reference, roteiro);
  if (take.reason) return refuse(take.reason, take.details);
  const { samples, sampleRate } = take.clip;
  const duracaoSeg = roundMs(samples.length / sampleRate);
  if (!isShortLength(duracaoSeg, OWN_SCRIPT_MIN_SECONDS)) {
    return refuse('short-length', { duracaoSeg, message: `the Short's own narration lasts ${duracaoSeg} s; it lasts ${OWN_SCRIPT_MIN_SECONDS} to ${SHORT_MAX_SECONDS} s` });
  }
  const heard = heardScript(dir, roteiro, duracaoSeg, tools, { audio: ROTEIRO_CURTO_AUDIO, fala: ROTEIRO_CURTO_FALA });
  if (heard.reason) return refuse(heard.reason, heard.details);
  lockNarracao(dir, {
    long, reference, samples, sampleRate, words: heard.words,
  });
  return {
    assembled: true,
    projeto,
    video,
    videoLongo: long.video,
    narracao: 'travada',
    duracaoSeg,
    ganchoSeg: null,
    palavras: heard.words.length,
    arquivo: NARRACAO_AUDIO,
    palavrasArquivo: PALAVRAS,
    pontoEmAberto,
    nomesParaOuvir: heard.nomesParaOuvir,
  };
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
  if (typeof reference.roteiro === 'string') return montarRoteiroProprio(stage, { python, modelos }, refuse);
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
    nomesParaOuvir: heard.nomesParaOuvir,
  };
}

import fs from 'node:fs';
import path from 'node:path';
import { apostaOf } from './aposta.mjs';
import { nfc } from './estado.mjs';
import { kitOfVideo } from './kit.mjs';
import { DOSSIE, ROTEIRO } from './layout.mjs';
import { OWN_SCRIPT_MIN_SECONDS, SHORT_MAX_SECONDS } from './limites.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import { scriptSentences } from './roteiro.mjs';
import {
  isHttpUrl, isLine, isObject, normalizedWords, parseJson,
} from './valores.mjs';
import { scriptJudgement } from './veredito.mjs';
import {
  findVideo, isShort, readVideoRecord, registrarVideo,
} from './video.mjs';

const SOURCE_KINDS = ['primaria', 'secundaria'];
const SOURCE_DATE = /^-?\d{1,4}(-\d{2}(-\d{2})?)?$/;
const SIZE_TOLERANCE = 0.1;
const ENCYCLOPEDIA_HOST = /(^|\.)(wikipedia\.org|wikiwand\.com|britannica\.com|encyclopedia\.com|infopedia\.pt|fandom\.com)$|encyclop|enciclop/i;
const BLOG_HOST = /(^|\.)(blogspot\.[a-z.]+|wordpress\.com|medium\.com|substack\.com|tumblr\.com|blogger\.com|wixsite\.com)$|(^|\.)blog\./i;
const TOKEN = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;

const problem = (codigo, mensagem, where = {}) => ({ codigo, ...where, mensagem });
const paddedWords = (text) => ` ${normalizedWords(String(text)).join(' ')} `;

function hostOf(url) {
  try {
    const { protocol, hostname } = new URL(url);
    return ['http:', 'https:'].includes(protocol) ? hostname.toLowerCase() : null;
  } catch {
    return null;
  }
}

function isReferenceWork(url, host) {
  const firstFolder = new URL(url).pathname.split('/')[1]?.toLowerCase();
  return ENCYCLOPEDIA_HOST.test(host) || BLOG_HOST.test(host) || firstFolder === 'blog';
}

const FOOTAGE_LINES = ['mostra', 'gravadoEm', 'autor', 'filmadoPor', 'licenca'];

// `gravacoes`: the footage of the event the research found free to use, [] when it found none.
function footageListProblem(gravacoes) {
  if (gravacoes === undefined) return null;
  if (!Array.isArray(gravacoes)) return 'gravacoes must be a list, empty when the event has no free footage';
  for (const [index, footage] of gravacoes.entries()) {
    const where = `gravacoes[${index}]`;
    if (!isObject(footage)) return `${where} must be an object`;
    if (!isHttpUrl(footage.pagina)) return `${where}.pagina must be the web address of its page`;
    const missing = FOOTAGE_LINES.find((field) => !isLine(footage[field]));
    if (missing) return `${where}.${missing} must be text, in one line`;
  }
  return null;
}

function dossieShapeProblem(data) {
  if (!isObject(data)) return 'must be a JSON object with schemaVersion and afirmacoes';
  if (data.schemaVersion !== 1) return 'schemaVersion must be 1';
  if (!Array.isArray(data.afirmacoes)) return 'afirmacoes must be a list';
  const ids = new Set();
  for (const [index, claim] of data.afirmacoes.entries()) {
    const where = `afirmacoes[${index}]`;
    if (!isObject(claim)) return `${where} must be an object`;
    if (typeof claim.id !== 'string' || claim.id.trim() === '') return `${where}.id must be text`;
    if (ids.has(claim.id)) return `${where}.id "${claim.id}" is used by another claim`;
    ids.add(claim.id);
    if (typeof claim.frase !== 'string' || claim.frase.trim() === '') return `${where}.frase must be the script sentence the claim supports`;
    if (!Array.isArray(claim.fontes)) return `${where}.fontes must be a list`;
    if (claim.divergencia != null && typeof claim.divergencia !== 'string') return `${where}.divergencia must be text or null`;
  }
  return footageListProblem(data.gravacoes);
}

function sourceProblems(source, claim, index) {
  const where = { afirmacao: claim.id, fonte: index };
  if (!isObject(source)) return [problem('invalid-source', 'must be an object', where)];
  const found = [];
  const add = (codigo, mensagem) => found.push(problem(codigo, mensagem, where));
  const host = typeof source.url === 'string' ? hostOf(source.url) : null;
  if (!host) add('invalid-source', 'url must be an http or https address');
  for (const key of ['titulo', 'editora']) {
    if (typeof source[key] !== 'string' || source[key].trim() === '') add('invalid-source', `${key} must be text`);
  }
  if (typeof source.data !== 'string' || !SOURCE_DATE.test(source.data)) add('invalid-source', 'data must be a year or a date as text, like "1906", "1906-04" or "1906-04-10"');
  if (!SOURCE_KINDS.includes(source.tipo)) add('invalid-source', `tipo must be one of: ${SOURCE_KINDS.join(', ')}`);
  for (const key of ['independente', 'concorda']) {
    if (key in source && typeof source[key] !== 'boolean') add('invalid-source', `${key} must be true or false`);
  }
  if (host && isReferenceWork(source.url, host)) {
    add('encyclopedia-or-blog', `${host} is an encyclopedia or a blog: it points to sources and never counts as one`);
  }
  return found;
}

function claimProblems(claim) {
  const found = [];
  const perSource = claim.fontes.map((source, index) => sourceProblems(source, claim, index));
  found.push(...perSource.flat());
  if (claim.fontes.length === 0) {
    found.push(problem('missing-source', 'the claim has no source', { afirmacao: claim.id }));
    return found;
  }
  const counting = claim.fontes.filter((source, index) => perSource[index].length === 0 && source.concorda !== false);
  const hasPrimary = counting.some((source) => source.tipo === 'primaria');
  const independentPublishers = new Set(counting
    .filter((source) => source.tipo === 'secundaria' && source.independente === true)
    .map((source) => normalizedWords(source.editora).join(' ')));
  if (!hasPrimary && independentPublishers.size < 2) {
    found.push(problem(
      'insufficient-sources',
      `needs one primary source or two independent secondary sources from different publishers; it has ${counting.length} usable source(s)`,
      { afirmacao: claim.id },
    ));
  }
  if (claim.fontes.some((source) => isObject(source) && source.concorda === false)) {
    const stated = typeof claim.divergencia === 'string' && claim.divergencia.trim() !== '';
    if (!stated) {
      found.push(problem('disagreement-not-stated', 'a source disagrees: record the disagreement in divergencia and say it in the sentence', { afirmacao: claim.id }));
    } else if (!paddedWords(claim.frase).includes(paddedWords(claim.divergencia))) {
      found.push(problem('disagreement-not-stated', 'divergencia is not part of the sentence: the script must say that the sources disagree', { afirmacao: claim.id }));
    }
  }
  return found;
}

function properNames(sentences) {
  const names = new Set();
  for (const sentence of sentences) {
    for (const token of (sentence.match(TOKEN) ?? []).slice(1)) {
      if (/^\p{Lu}/u.test(token)) names.add(nfc(token).toLowerCase());
    }
  }
  return names;
}

function factualSign(sentence, names) {
  if (/\p{N}/u.test(sentence)) return 'number';
  if (/["“”«»]/u.test(sentence)) return 'quote';
  const [first = '', ...rest] = sentence.match(TOKEN) ?? [];
  if (rest.some((token) => /^\p{Lu}/u.test(token)) || names.has(nfc(first).toLowerCase())) return 'name';
  return null;
}

// The claims whose sentence the script says, word for word.
export function claimsInScript(sentences, claims) {
  const scriptWords = paddedWords(sentences.join(' '));
  return claims.filter((claim) => scriptWords.includes(paddedWords(claim.frase)));
}

export function claimlessSentences(sentences, claims) {
  const claimTexts = claims.map((claim) => paddedWords(claim.frase));
  const names = properNames(sentences);
  return sentences
    .map((frase) => ({ frase, indicio: factualSign(frase, names) }))
    .filter(({ frase, indicio }) => indicio && !claimTexts.some((text) => text.includes(paddedWords(frase))));
}

// A Short has no target length, only the shortest and the longest it may last: `duracaoMin` is the long Vídeo's.
// Those two are limits, so they take no tolerance: a script past them is refused once its voice is paid for.
function sizeReport(sentences, videoDir, record) {
  const palavras = sentences.reduce((sum, sentence) => sum + normalizedWords(sentence).length, 0);
  const { duracaoMin, palavrasPorMinuto } = kitOfVideo(videoDir)?.canal?.template ?? {};
  const unmeasured = { palavras, alvo: null, minimo: null, maximo: null };
  if (!Number.isFinite(palavrasPorMinuto)) return unmeasured;
  if (isShort(record)) {
    const wordsIn = (seconds) => (seconds / 60) * palavrasPorMinuto;
    return { palavras, alvo: null, minimo: Math.ceil(wordsIn(OWN_SCRIPT_MIN_SECONDS)), maximo: Math.floor(wordsIn(SHORT_MAX_SECONDS)) };
  }
  if (!Number.isFinite(duracaoMin)) return unmeasured;
  const alvo = Math.round(duracaoMin * palavrasPorMinuto);
  return { palavras, alvo, minimo: Math.round(alvo * (1 - SIZE_TOLERANCE)), maximo: Math.round(alvo * (1 + SIZE_TOLERANCE)) };
}

function sizeProblem({ palavras, minimo, maximo }, record) {
  if (minimo === null || (palavras >= minimo && palavras <= maximo)) return [];
  const asked = isShort(record)
    ? `a Short of ${OWN_SCRIPT_MIN_SECONDS} to ${SHORT_MAX_SECONDS} s at the template's pace`
    : "the template's length at its pace";
  return [problem('script-size', `the script has ${palavras} words; ${asked} asks for ${minimo} to ${maximo}`)];
}

function inspect(folder, projetoNome, videoNome) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { refusal: found.refusal };
  const { projeto, video, dir, tipo } = found;
  const refuse = (reason, extra = {}) => ({ refusal: { reason, projeto, video, ...extra } });
  if (!tem(tipo, 'dossie')) return refuse(semRecurso(tipo, 'dossie'));
  const { record, refusal } = readVideoRecord(found);
  if (refusal) return { refusal };
  const dossieFile = path.join(dir, DOSSIE);
  if (!fs.existsSync(dossieFile)) return refuse('no-dossie');
  const { value: data, problem: notJson } = parseJson(fs.readFileSync(dossieFile, 'utf8'));
  const shapeProblem = notJson ?? dossieShapeProblem(data);
  if (shapeProblem) return refuse('invalid-dossie', { message: shapeProblem });

  const problemas = data.afirmacoes.flatMap(claimProblems);
  const roteiroFile = path.join(dir, ROTEIRO);
  let frasesSemAfirmacao = [];
  let tamanho = null;
  if (!fs.existsSync(roteiroFile)) {
    problemas.push(problem('no-roteiro', `the script ${ROTEIRO} does not exist yet`));
  } else {
    const sentences = scriptSentences(fs.readFileSync(roteiroFile, 'utf8'));
    if (sentences.length === 0) problemas.push(problem('empty-roteiro', `the script ${ROTEIRO} has no sentence to narrate`));
    const scriptWords = paddedWords(sentences.join(' '));
    for (const claim of data.afirmacoes) {
      if (!scriptWords.includes(paddedWords(claim.frase))) {
        problemas.push(problem('claim-not-in-script', 'the sentence the claim supports is not in the script', { afirmacao: claim.id }));
      }
    }
    frasesSemAfirmacao = claimlessSentences(sentences, data.afirmacoes);
    for (const { frase, indicio } of frasesSemAfirmacao) {
      problemas.push(problem('claimless-factual-sentence', `looks factual (${indicio}) and has no claim: ${frase}`));
    }
    tamanho = sizeReport(sentences, dir, record);
    problemas.push(...sizeProblem(tamanho, record));
  }
  const status = typeof record.status === 'string' ? nfc(record.status) : null;
  return {
    data,
    record,
    dir,
    dossieFile,
    report: {
      checked: true, projeto, video, status, afirmacoes: data.afirmacoes.length, gravacoes: data.gravacoes?.length ?? null, pronto: problemas.length === 0, problemas, frasesSemAfirmacao, tamanho,
    },
  };
}

export function dossie(folder, projetoNome, videoNome) {
  const { refusal, report } = inspect(folder, projetoNome, videoNome);
  return refusal ? { checked: false, ...refusal } : report;
}

export function aprovarRoteiro(folder, projetoNome, videoNome) {
  const {
    refusal, report, data, record, dir, dossieFile,
  } = inspect(folder, projetoNome, videoNome);
  if (refusal) return { approved: false, ...refusal };
  const { projeto, video, status, problemas, frasesSemAfirmacao } = report;
  if (status !== 'Roteiro') return { approved: false, reason: 'not-roteiro', projeto, video, status };
  if (!report.pronto) return { approved: false, reason: 'not-ready', projeto, video, problemas, frasesSemAfirmacao };
  const { refusal: pending, pontoEmAberto } = scriptJudgement(dir);
  if (pending) return { approved: false, projeto, video, ...pending };
  const aprovadoEm = new Date().toISOString();
  const promessa = apostaOf(record) === null ? {} : { promessaConfirmadaEm: aprovadoEm };
  const moved = registrarVideo(folder, projetoNome, videoNome, JSON.stringify({ status: 'Narração', gate: null, somar: { gates: 1 } }), promessa);
  if (!moved.recorded) return { approved: false, ...moved };
  fs.writeFileSync(dossieFile, `${JSON.stringify({ ...data, aprovadoEm }, null, 2)}\n`);
  return {
    approved: true, projeto, video, status: moved.status, gates: moved.gates, aprovadoEm, ...promessa, pontoEmAberto,
  };
}

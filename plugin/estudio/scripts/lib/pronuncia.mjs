// How the names of a Narração sound. The Vídeo's `narracao/pronuncia.json` lists its names; nothing
// is narrated while a name of the text is missing from it, and each stretch tells the voice only the
// names it says. The script never changes: a name written by its sound exists only in what the voice
// is asked to say, so the alignment and the Prova still compare the audio with the script.
//
//   { "schemaVersion": 1,
//     "nomes": [{ "nome", "tipo": "pessoa" | "outro", "quem", "nacionalidade" (pessoa),
//                 "leitura": "brasileira" | "original" (outro), "idioma" (read in the original),
//                 "som" (read the Brazilian way), "trocarNoTexto", "fonte" }],
//     "comuns": ["Minas Gerais", ...] }
import fs from 'node:fs';
import path from 'node:path';
import { TITLE_ABBREVIATIONS } from '../../mcp/chunking.mjs';
import { NARRACAO_PRONUNCIA, ROTEIRO } from './layout.mjs';
import { narratedLines, scriptWordsAt } from './roteiro.mjs';
import {
  clockOf, foldedText, isLine, isObject, parseJsonObject, sameText,
} from './valores.mjs';

const SHAPE = 'schemaVersion 1, nomes and comuns';
const KEYS = ['nome', 'tipo', 'quem', 'nacionalidade', 'leitura', 'idioma', 'som', 'trocarNoTexto', 'fonte'];
const BRASILEIRA = 'brasileira';
const ORIGINAL = 'original';

const NAME_WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
const OPENS_SENTENCE = /(?:^|[.!?…:]["'”’»)\]]*\s+|\n\s*)["'“‘«([—–-]*\s*$/u;
const FOREIGN_LETTER = /[wky]/i;
// Spellings Portuguese does not have: "Shimuta", "Stevanovich", "Hindenburg". A name with one has
// more than one possible reading, as a name with W, K or Y has.
const FOREIGN_SPELLING = /sh|^s[cklmnpqt]|[bcdfgjkpqtvw]$/i;
const UNIT_SYMBOLS = new Set(['km', 'kg', 'kw', 'kwh', 'kv', 'kb', 'w']);
const ROMAN_NUMERAL = /^[IVXLCDM]+$/;
const PARTICLES = new Set(['da', 'de', 'do', 'das', 'dos', 'di', 'del', 'della', 'van', 'von', 'der', 'den', 'la', 'le']);
const MOST_PARTICLES_IN_A_NAME = 2;
const SENTENCE_OPENERS = new Set([
  'a', 'o', 'as', 'os', 'um', 'uma', 'e', 'é', 'em', 'no', 'na', 'nos', 'nas', 'de', 'do', 'da', 'dos', 'das', 'ao', 'à', 'aos', 'às', 'por', 'pelo', 'pela',
  'para', 'com', 'sem', 'sob', 'sobre', 'entre', 'até', 'após', 'desde', 'segundo', 'conforme', 'contra', 'mas', 'se', 'como', 'quando', 'onde', 'que', 'quem',
  'já', 'só', 'nem', 'foi', 'era', 'são', 'eram', 'foram', 'depois', 'antes', 'então', 'também', 'nesse', 'nessa', 'neste', 'nesta', 'naquele', 'naquela',
  'enquanto', 'hoje', 'ontem', 'agora', 'ainda', 'assim', 'porém', 'porque', 'pois', 'logo', 'cada', 'todo', 'toda', 'todos', 'todas', 'outro', 'outra',
  'esse', 'essa', 'este', 'esta', 'aquele', 'aquela', 'ele', 'ela', 'eles', 'elas', 'seu', 'sua', 'seus', 'suas', 'mais', 'menos', 'muito', 'muitos', 'quase',
  'apenas', 'durante', 'embora', 'nunca', 'sempre', 'talvez', 'ali', 'aqui', 'lá', 'há', 'havia', 'não', 'sim', 'isso', 'isto', 'dois', 'duas', 'três',
]);

const isLowerCase = (word) => word === word.toLowerCase();
const isAcronym = (word) => word === word.toUpperCase();
const isCapitalized = (word) => /^\p{Lu}/u.test(word) && !ROMAN_NUMERAL.test(word);
const hasForeignLetter = (word) => FOREIGN_LETTER.test(word) && !UNIT_SYMBOLS.has(word.toLowerCase());
const needsSound = (word) => hasForeignLetter(word) || (isCapitalized(word) && !isAcronym(word) && FOREIGN_SPELLING.test(word));
const wordsOf = (text) => text.normalize('NFC').match(NAME_WORD) ?? [];

const isInitial = (word) => /^\p{Lu}$/u.test(word);

// A word after a title ("o Sr. Schettino") is inside its sentence. After an initial ("George H.
// Bush", but also "o plano B. Hoje") it may be either.
function placeOf(text, index, previous) {
  if (!OPENS_SENTENCE.test(text.slice(0, index))) return 'inside';
  const abbreviated = previous && /^\.\s+$/.test(text.slice(previous.end, index));
  if (abbreviated && TITLE_ABBREVIATIONS.has(previous.word.toLowerCase())) return 'inside';
  return abbreviated && isInitial(previous.word) ? 'after-initial' : 'opening';
}

function tokensOf(text) {
  const tokens = [];
  for (const { 0: word, index } of text.matchAll(NAME_WORD)) {
    tokens.push({
      word, at: index, end: index + word.length, place: placeOf(text, index, tokens.at(-1)),
    });
  }
  return tokens.map((token) => ({ ...token, title: text[token.end] === '.' && TITLE_ABBREVIATIONS.has(token.word.toLowerCase()) }));
}

const readsBrazilian = (entry) => (entry.tipo === 'pessoa' ? foldedText(entry.nacionalidade).includes('brasil') : entry.leitura === BRASILEIRA);

function entryProblem(entry) {
  if (!isObject(entry) || !isLine(entry.nome) || wordsOf(entry.nome).length === 0) return 'each entry of nomes needs nome, the name as the script writes it';
  const refuse = (message) => `${entry.nome}: ${message}`;
  const unknown = Object.keys(entry).find((key) => !KEYS.includes(key));
  if (unknown) return refuse(`${unknown} is not a field of a name (${KEYS.join(', ')})`);
  if (!isLine(entry.quem)) return refuse('quem must say who or what it is, in one line');
  if (!isLine(entry.fonte)) return refuse('fonte must say where the pronunciation comes from, in one line');
  if (entry.tipo !== 'pessoa' && entry.tipo !== 'outro') return refuse('tipo must be pessoa or outro');
  if (entry.tipo === 'pessoa' && !isLine(entry.nacionalidade)) return refuse('nacionalidade is needed: it decides how the name of a person is read');
  if (entry.tipo === 'pessoa' && entry.leitura !== undefined) return refuse('a person takes no leitura: the nacionalidade decides it');
  if (entry.tipo === 'outro' && entry.leitura !== BRASILEIRA && entry.leitura !== ORIGINAL) return refuse(`leitura must be ${BRASILEIRA} or ${ORIGINAL}`);
  if (readsBrazilian(entry) && !isLine(entry.som)) return refuse('som is needed: the name as a Brazilian would write what is heard');
  if (!readsBrazilian(entry) && !isLine(entry.idioma)) return refuse('idioma is needed: the language the name is said in');
  if (entry.som !== undefined && !isLine(entry.som)) return refuse('som must be one line');
  if (entry.trocarNoTexto !== undefined && typeof entry.trocarNoTexto !== 'boolean') return refuse('trocarNoTexto must be true or false');
  if (entry.trocarNoTexto && !isLine(entry.som)) return refuse('trocarNoTexto writes the som in the text, so it needs one');
  return null;
}

function commonProblem(name) {
  if (!isLine(name) || wordsOf(name).length === 0) return 'comuns must list names, each one line of text';
  return wordsOf(name).some(needsSound)
    ? `${name}: this spelling has more than one reading (W, K, Y, or a spelling Portuguese does not have), so the name goes in nomes with how it is read`
    : null;
}

const parsed = (entry) => ({ ...entry, words: wordsOf(entry.nome) });

export const NO_NAMES = { nomes: [], comuns: [], problemas: [] };

function readList(file) {
  if (!fs.existsSync(file)) return NO_NAMES;
  const { value, problem } = parseJsonObject(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''), SHAPE);
  if (problem) return { ...NO_NAMES, problemas: [problem] };
  const { nomes = [], comuns = [] } = value;
  if (value.schemaVersion !== 1 || !Array.isArray(nomes) || !Array.isArray(comuns)) {
    return { ...NO_NAMES, problemas: [`must be a JSON object with ${SHAPE}`] };
  }
  const problemas = [...nomes.map(entryProblem), ...comuns.map(commonProblem)].filter((message) => message !== null);
  if (problemas.length > 0) return { ...NO_NAMES, problemas };
  return { nomes: nomes.map(parsed), comuns: comuns.map((nome) => parsed({ nome })), problemas };
}

const sameWord = (listed, said) => listed === said || (isLowerCase(listed) && listed === said.toLowerCase());

// Nothing but a space between two words, or the dot of an initial ("George S. Patton", "J.J. Abrams").
const isOneName = (text, before, after) => (isInitial(before.word) ? /^(?:\.[^\S\n]*|[^\S\n]+)$/ : /^[^\S\n]+$/).test(text.slice(before.end, after.at));

const saysWhole = (text, tokens, start) => ({ words }) => words.every((word, index) => {
  const token = tokens[start + index];
  return token !== undefined && sameWord(word, token.word) && (index === 0 || isOneName(text, tokens[start + index - 1], token));
});

const mayStandForName = (word) => hasForeignLetter(word) || (isCapitalized(word) && word.length > 1 && !SENTENCE_OPENERS.has(word.toLowerCase()));

const longestOf = (entries) => entries.reduce((longest, entry) => (longest && longest.words.length >= entry.words.length ? longest : entry), null);

const isListed = (entry) => entry.quem !== undefined;

// The sound of one word of a name: the sound of the name has it when it has one word for each word.
function soundOfPart(entry, word) {
  const sounds = entry.som?.split(/\s+/) ?? [];
  return sounds.length === entry.words.length ? sounds[entry.words.indexOf(word)] : null;
}

const readingOfPart = (entry, word) => {
  if (!isListed(entry)) return 'comum';
  return JSON.stringify([readsBrazilian(entry) ? BRASILEIRA : entry.idioma, soundOfPart(entry, word)]);
};

// A word of a listed name said alone. The names that hold it have to agree on how it is read, and
// one read the Brazilian way has to give its sound; otherwise the word is not decided.
function partOf(word, entries) {
  const holders = entries.filter(({ words }) => words.includes(word));
  if (holders.length === 0) return null;
  const [entry] = holders;
  const som = isListed(entry) ? soundOfPart(entry, word) : null;
  const agreed = new Set(holders.map((holder) => readingOfPart(holder, word))).size === 1;
  return { entry, som, decided: agreed && !(isListed(entry) && readsBrazilian(entry) && som === null) };
}

// The listed names of a text, in order. A name is found whole, the longest first; a word of it said
// alone (the surname of someone already named) is found too, with the sound of that word.
function mentionsIn(text, { nomes, comuns }) {
  const tokens = tokensOf(text);
  const entries = [...nomes, ...comuns];
  const mentions = [];
  let index = 0;
  while (index < tokens.length) {
    const whole = longestOf(entries.filter(saysWhole(text, tokens, index)));
    const { word, at, end } = tokens[index];
    const part = whole || !mayStandForName(word) ? null : partOf(word, entries);
    const last = index + (whole ? whole.words.length : 1) - 1;
    if (whole) {
      mentions.push({
        entry: whole, nome: text.slice(at, tokens[last].end), som: whole.som ?? null, at, end: tokens[last].end, first: index, last, whole: true, decided: true,
      });
    } else if (part) {
      mentions.push({
        ...part, nome: word, at, end, first: index, last, whole: false,
      });
    }
    index = last + 1;
  }
  return { tokens, mentions };
}

const isListedName = ({ entry }) => isListed(entry);

// What the whole script tells about its words: the ones it capitalizes inside a sentence are names,
// and a word it also writes in lower case is no name when it opens a sentence.
function vocabularyOf(text) {
  const tokens = tokensOf(text);
  return {
    names: new Set(tokens.filter(({ word, place }) => place === 'inside' && isCapitalized(word)).map(({ word }) => word)),
    common: new Set(tokens.map(({ word }) => word).filter(isLowerCase)),
  };
}

const isNameBy = ({ names, common }) => ({
  word, place, title, end,
}, index, tokens) => {
  if (hasForeignLetter(word) && !isInitial(word)) return true;
  if (!isCapitalized(word) || word.length === 1 || title) return false;
  if (place === 'inside' || names.has(word)) return true;
  const lower = word.toLowerCase();
  if (SENTENCE_OPENERS.has(lower) || common.has(lower)) return false;
  const next = tokens[index + 1];
  return place === 'after-initial' || needsSound(word) || (next !== undefined && next.at - end === 1 && isCapitalized(next.word));
};

// How two neighbours of a text hang together as one name: 'direct' ("Bento Rodrigues", "George S.
// Patton"), 'particle' ("Francisco da Silva"), or not at all.
function linkOf(text, tokens, before, after) {
  const between = tokens.slice(before.last + 1, after.first);
  if (between.length > MOST_PARTICLES_IN_A_NAME) return null;
  const chain = tokens.slice(before.last, after.first + 1);
  if (!chain.slice(1).every((token, index) => isOneName(text, chain[index], token))) return null;
  if (between.every(({ word }) => isInitial(word))) return 'direct';
  return between.every(({ word }) => PARTICLES.has(word) || isInitial(word)) ? 'particle' : null;
}

const isSingleWhole = (unit) => unit.whole && unit.first === unit.last;

// A name made of a listed word and another one is someone else ("Wesley Snipes" when the list has
// "Wesley Izabel"), so the listed word does not decide it. A word she lists as common that only
// opens the sentence ("Enquanto Wesley chorava") is no part of the name after it, and neither is an
// acronym ("o PM Wesley") or a listed word that owns the surname ("a Alemanha de Hitler").
function changesReading(part, other, link, { names }) {
  if (other.whole && isAcronym(other.nome)) return false;
  if (link === 'particle' && other.whole && other.last < part.first && part.nome === part.entry.words.at(-1)) return false;
  if (link === null || (link === 'particle' && other.whole && !isSingleWhole(other))) return false;
  if (!other.whole && other.entry === part.entry && !other.isNew) return false;
  return !(other.whole && !isListed(other.entry) && other.place === 'opening' && !names.has(other.nome));
}

// The names of a text that its list does not decide, as the text writes them: words the list does
// not have, and listed words that stand in another name or have no agreed reading alone.
function undecidedIn(text, list, vocabulary) {
  const { tokens, mentions } = mentionsIn(text, list);
  const covered = new Set(mentions.flatMap(({ first, last }) => tokens.slice(first, last + 1).map((_, index) => first + index)));
  const isName = isNameBy(vocabulary);
  const added = tokens.flatMap((token, index) => (!covered.has(index) && isName(token, index, tokens)
    ? [{
      nome: token.word, at: token.at, end: token.end, first: index, last: index, whole: false, isNew: true,
    }] : []));
  const units = [...mentions, ...added].sort((a, b) => a.first - b.first).map((unit) => ({ ...unit, place: tokens[unit.first].place }));
  const links = units.slice(1).map((unit, index) => linkOf(text, tokens, units[index], unit));
  const joins = units.slice(1).map((after, index) => {
    const before = units[index];
    const link = links[index];
    const makesAnother = (part, other) => !part.whole && !part.isNew && changesReading(part, other, link, vocabulary);
    const reaches = (unit, other) => unit.isNew && link !== null && (other.isNew || (link === 'direct' && (!other.whole || isSingleWhole(other))));
    return makesAnother(before, after) || makesAnother(after, before) || reaches(before, after) || reaches(after, before);
  });
  const names = [];
  units.forEach((unit, index) => {
    const joined = index > 0 && joins[index - 1];
    const undecided = unit.isNew || unit.decided === false || joined || joins[index] === true;
    if (!undecided) return;
    if (joined) names.at(-1).end = unit.end;
    else names.push({ at: unit.at, end: unit.end });
  });
  return names.map(({ at, end }) => text.slice(at, end));
}

const scriptOf = (dir) => {
  const file = path.join(dir, ROTEIRO);
  return fs.existsSync(file) ? narratedLines(fs.readFileSync(file, 'utf8')).join('\n').normalize('NFC') : '';
};

const pronunciationListOf = (dir) => readList(path.join(dir, ...NARRACAO_PRONUNCIA.split('/')));

const saysAllOf = (longer, shorter) => wordsOf(longer).length > wordsOf(shorter).length && wordsOf(shorter).every((word) => wordsOf(longer).includes(word));

export function checkPronunciation(dir, stretches) {
  const list = pronunciationListOf(dir);
  const texts = stretches.map(({ id, texto }) => ({ id, texto: texto.normalize('NFC') }));
  const vocabulary = vocabularyOf([scriptOf(dir), ...texts.map(({ texto }) => texto)].join('\n'));
  const missing = new Map();
  for (const { id, texto } of texts) {
    for (const nome of undecidedIn(texto, list, vocabulary)) missing.set(nome, new Set([...(missing.get(nome) ?? []), id]));
  }
  const faltam = [...missing]
    .filter(([nome]) => ![...missing.keys()].some((other) => other !== nome && saysAllOf(other, nome)))
    .map(([nome, trechos]) => ({ nome, trechos: [...trechos], ...(wordsOf(nome).some(needsSound) ? { grafiaEstrangeira: true } : {}) }));
  return {
    list, pronta: list.problemas.length === 0 && faltam.length === 0, problemas: list.problemas, faltam,
  };
}

const uniqueByName = (mentions) => mentions.filter(({ nome }, index) => mentions.findIndex((other) => other.nome === nome) === index);

const namesSaidIn = (text, list) => mentionsIn(text, list).mentions.filter(isListedName);

// How one name is asked for: a name read in its own language names that language, and gives its
// approximate sound only as help.
function requestedSound({ entry, nome, som }) {
  if (readsBrazilian(entry)) return `"${nome}" soa "${som}"`;
  return `"${nome}" é dito na pronúncia original em ${entry.idioma}, sem aportuguesar${som ? `, e soa aproximadamente "${som}"` : ''}`;
}

const isWhole = ({ entry, nome }) => wordsOf(nome).length === entry.words.length;

function instructionFor(text, list) {
  const said = namesSaidIn(text, list);
  const names = uniqueByName(said.filter((mention) => isWhole(mention) || !said.some((other) => other.entry === mention.entry && isWhole(other))));
  return names.length === 0 ? '' : `Pronúncia dos nomes neste trecho: ${names.map(requestedSound).join('; ')}.`;
}

const joinedStyle = (style, instruction) => (style && instruction ? `${style.replace(/[.\s]+$/, '')}. ${instruction}` : style || instruction);

function askedBy(inText, takesStyle) {
  if (inText) return 'texto';
  return takesStyle ? 'instrucao' : 'sem-indicacao';
}

// What the voice is asked to say for a text: the text, with the names written by their sound where
// the list asks for it or the voice takes no instruction, the style of each piece of it, and how
// each listed name went. Only the names of the piece are named to the voice.
export function voicedText(texto, list, { style, takesStyle }) {
  const text = texto.normalize('NFC');
  let written = '';
  let from = 0;
  const nomes = [];
  for (const {
    entry, nome, som, at, end,
  } of namesSaidIn(text, list)) {
    const inText = som !== null && (entry.trocarNoTexto === true || !takesStyle);
    if (inText) {
      written += text.slice(from, at) + som;
      from = end;
    }
    nomes.push({ nome, como: askedBy(inText, takesStyle) });
  }
  return {
    text: nomes.length === 0 ? texto : written + text.slice(from),
    styleOf: (piece) => (takesStyle ? joinedStyle(style, instructionFor(piece, list)) : style),
    nomes: uniqueByName(nomes),
  };
}

// The listed names of the narrated stretches, each with the second it is said: what she listens for.
export function namesToHear(dir, stretches, { palavras, diferencas }) {
  const list = pronunciationListOf(dir);
  const keyOf = (word, start) => `${start} ${word}`;
  const heardAs = new Map(diferencas.map(({ palavra, inicio, ouvida }) => [keyOf(palavra, inicio), ouvida]));
  let first = 0;
  return stretches.flatMap(({ id, texto }) => {
    const text = texto.normalize('NFC');
    const words = scriptWordsAt(text);
    const names = namesSaidIn(text, list).map(({ entry, nome, som, at, end }) => {
      const spoken = words.flatMap((word, index) => (word.at >= at && word.at < end ? [palavras[first + index]] : []));
      const heard = spoken.map(({ w, s }) => (heardAs.has(keyOf(w, s)) ? heardAs.get(keyOf(w, s)) : w)).filter(Boolean).join(' ');
      return {
        trecho: id,
        nome,
        momento: clockOf(Math.floor(spoken[0].s)),
        leitura: readsBrazilian(entry) ? BRASILEIRA : `${ORIGINAL} (${entry.idioma})`,
        ...(som ? { som } : {}),
        ...(sameText(heard, nome) ? {} : { ouvida: heard }),
      };
    });
    first += words.length;
    return uniqueByName([...names].sort((a, b) => Number('ouvida' in b) - Number('ouvida' in a))).sort((a, b) => names.indexOf(a) - names.indexOf(b));
  });
}

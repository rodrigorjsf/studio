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
]);

const isLowerCase = (word) => word === word.toLowerCase();
const isAcronym = (word) => word === word.toUpperCase();
const isCapitalized = (word) => /^\p{Lu}/u.test(word) && !ROMAN_NUMERAL.test(word);
const hasForeignLetter = (word) => FOREIGN_LETTER.test(word) && !UNIT_SYMBOLS.has(word.toLowerCase());
const needsSound = (word) => hasForeignLetter(word) || (isCapitalized(word) && !isAcronym(word) && FOREIGN_SPELLING.test(word));
const wordsOf = (text) => text.normalize('NFC').match(NAME_WORD) ?? [];

const tokensOf = (text) => [...text.matchAll(NAME_WORD)].map(({ 0: word, index }) => ({
  word, at: index, end: index + word.length, opens: OPENS_SENTENCE.test(text.slice(0, index)),
}));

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
  const { value, problem } = parseJsonObject(fs.readFileSync(file, 'utf8'), SHAPE);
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

const saysWhole = (text, tokens, start) => ({ words }) => words.every((word, index) => {
  const token = tokens[start + index];
  return token !== undefined && sameWord(word, token.word) && (index === 0 || /^\s+$/.test(text.slice(tokens[start + index - 1].end, token.at)));
});

const mayStandForName = (word) => hasForeignLetter(word) || (isCapitalized(word) && word.length > 1 && !SENTENCE_OPENERS.has(word.toLowerCase()));

const longestOf = (entries) => entries.reduce((longest, entry) => (longest && longest.words.length >= entry.words.length ? longest : entry), null);

// The names of a text, in order. A name is found whole, the longest first; a word of it said alone
// (the surname of someone already named) is found too, with the sound of that word when the sound
// has one word for each word of the name.
function mentionsIn(text, { nomes, comuns }) {
  const tokens = tokensOf(text);
  const mentions = [];
  let index = 0;
  while (index < tokens.length) {
    const whole = longestOf([...nomes, ...comuns].filter(saysWhole(text, tokens, index)));
    const { word, at, end } = tokens[index];
    const part = whole || !mayStandForName(word) ? null : [...nomes, ...comuns].find(({ words }) => words.includes(word));
    if (whole) {
      const last = tokens[index + whole.words.length - 1];
      mentions.push({
        entry: whole, nome: text.slice(at, last.end), som: whole.som ?? null, at, end: last.end,
      });
      index += whole.words.length;
    } else {
      if (part) {
        const sounds = part.som?.split(/\s+/) ?? [];
        const aligned = sounds.length === part.words.length;
        mentions.push({
          entry: part, nome: word, som: aligned ? sounds[part.words.indexOf(word)] : null, at, end,
        });
      }
      index += 1;
    }
  }
  return { tokens, mentions };
}

const isListedName = ({ entry }) => entry.quem !== undefined;

// What the whole script tells about its words: the ones it capitalizes inside a sentence are names,
// and a word it also writes in lower case is no name when it opens a sentence.
function vocabularyOf(text) {
  const tokens = tokensOf(text);
  return {
    names: new Set(tokens.filter(({ word, opens }) => !opens && isCapitalized(word)).map(({ word }) => word)),
    common: new Set(tokens.map(({ word }) => word).filter(isLowerCase)),
  };
}

const isNameBy = ({ names, common }) => ({ word, opens, end }, index, tokens) => {
  if (hasForeignLetter(word)) return true;
  if (!isCapitalized(word) || word.length === 1) return false;
  if (!opens || names.has(word)) return true;
  const lower = word.toLowerCase();
  const next = tokens[index + 1];
  return !SENTENCE_OPENERS.has(lower) && !common.has(lower) && next !== undefined && next.at - end === 1 && isCapitalized(next.word);
};

// Neighbouring unlisted words are one name ("Bento Rodrigues", "Francisco da Silva").
function groupedNames(text, tokens, unlisted) {
  const groups = [];
  tokens.forEach((token, index) => {
    if (!unlisted.has(index)) return;
    const last = groups.at(-1);
    const between = last ? tokens.slice(last.index + 1, index) : [];
    const touches = last && /^[\s\p{L}]*$/u.test(text.slice(last.end, token.at)) && between.length <= MOST_PARTICLES_IN_A_NAME
      && between.every(({ word }) => PARTICLES.has(word));
    if (touches) Object.assign(last, { index, end: token.end });
    else groups.push({ index, at: token.at, end: token.end });
  });
  return groups.map(({ at, end }) => text.slice(at, end));
}

function unlistedIn(text, list, vocabulary) {
  const { tokens, mentions } = mentionsIn(text, list);
  const covered = (token) => mentions.some(({ at, end }) => token.at >= at && token.at < end);
  const isName = isNameBy(vocabulary);
  const unlisted = new Set(tokens.flatMap((token, index) => (!covered(token) && isName(token, index, tokens) ? [index] : [])));
  return groupedNames(text, tokens, unlisted);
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
    for (const nome of unlistedIn(texto, list, vocabulary)) missing.set(nome, new Set([...(missing.get(nome) ?? []), id]));
  }
  const faltam = [...missing]
    .filter(([nome]) => ![...missing.keys()].some((other) => other !== nome && saysAllOf(other, nome)))
    .map(([nome, trechos]) => ({ nome, trechos: [...trechos], ...(wordsOf(nome).some(needsSound) ? { grafiaEstrangeira: true } : {}) }));
  return {
    list, pronta: list.problemas.length === 0 && faltam.length === 0, problemas: list.problemas, faltam,
  };
}

const uniqueByName = (mentions) => [...new Map(mentions.map((mention) => [mention.nome, mention])).values()];

const namesSaidIn = (text, list) => mentionsIn(text, list).mentions.filter(isListedName);

// How one name is asked for: a name read in its own language names that language, and gives its
// approximate sound only as help.
function requestedSound({ entry, nome, som }) {
  if (readsBrazilian(entry)) return `"${nome}" soa "${som ?? entry.som}"`;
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
    const names = uniqueByName(namesSaidIn(text, list)).map(({ entry, nome, som, at, end }) => {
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
    return names;
  });
}

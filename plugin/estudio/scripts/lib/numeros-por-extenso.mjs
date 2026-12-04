import { SCRIPT_WORD } from './roteiro.mjs';

const UNITS = [
  'zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove',
  'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove',
];
const TENS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const HUNDREDS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
const ORDINAL_UNITS = ['', 'primeiro', 'segundo', 'terceiro', 'quarto', 'quinto', 'sexto', 'sétimo', 'oitavo', 'nono'];
const ORDINAL_TENS = ['', 'décimo', 'vigésimo', 'trigésimo', 'quadragésimo', 'quinquagésimo', 'sexagésimo', 'septuagésimo', 'octogésimo', 'nonagésimo'];
const ORDINAL_HUNDREDS = ['', 'centésimo', 'ducentésimo', 'trecentésimo', 'quadringentésimo', 'quingentésimo', 'sexcentésimo', 'septingentésimo', 'octingentésimo', 'noningentésimo'];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const ROMAN_VALUES = {
  M: 1000, CM: 900, D: 500, CD: 400, C: 100, XC: 90, L: 50, XL: 40, X: 10, IX: 9, V: 5, IV: 4, I: 1,
};

export const LARGEST_SPOKEN = 999_999_999;
export const FEMININE_OF = new Map([
  ['um', 'uma'], ['dois', 'duas'],
  ...HUNDREDS.slice(2).map((word) => [word, word.replace(/os$/, 'as')]),
]);

const MILLION = 1_000_000;
const CENT_DIGITS = 2;
const LARGEST_ORDINAL = 999;
const LAST_ORDINAL_CENTURY = 10;
const LAST_CENTURY = 39;
const LAST_HOUR = 23;
const LAST_MINUTE = 59;

function belowThousand(number) {
  if (number === 100) return ['cem'];
  if (number < 20) return [UNITS[number]];
  if (number < 100) return number % 10 ? [TENS[Math.floor(number / 10)], 'e', UNITS[number % 10]] : [TENS[number / 10]];
  const rest = number % 100;
  return rest ? [HUNDREDS[Math.floor(number / 100)], 'e', ...belowThousand(rest)] : [HUNDREDS[number / 100]];
}

const joinedRest = (rest) => (rest < 100 || rest % 100 === 0 ? ['e', ...belowThousand(rest)] : belowThousand(rest));

export function cardinalWords(number) {
  if (number < 1000) return belowThousand(number);
  if (number < MILLION) {
    const thousands = Math.floor(number / 1000);
    const rest = number % 1000;
    const head = thousands === 1 ? ['mil'] : [...belowThousand(thousands), 'mil'];
    return rest ? [...head, ...joinedRest(rest)] : head;
  }
  const millions = Math.floor(number / MILLION);
  const rest = number % MILLION;
  const head = millions === 1 ? ['um', 'milhão'] : [...belowThousand(millions), 'milhões'];
  if (!rest) return head;
  return rest % 1000 === 0 || rest < 1000 ? [...head, 'e', ...cardinalWords(rest)] : [...head, ...cardinalWords(rest)];
}

function ordinalWords(number, feminine) {
  const words = [ORDINAL_HUNDREDS[Math.floor(number / 100)], ORDINAL_TENS[Math.floor(number / 10) % 10], ORDINAL_UNITS[number % 10]].filter(Boolean);
  return feminine ? words.map((word) => `${word.slice(0, -1)}a`) : words;
}

const withFeminineEnd = (words) => [...words.slice(0, -1), FEMININE_OF.get(words.at(-1)) ?? words.at(-1)];

const FEMININE_PLURAL_ENDING = /(?:as|ãs|ções|sões|dades|gens)$/;
const FEMININE_PLURALS = new Set(['vezes', 'mulheres', 'noites', 'tardes', 'partes', 'mãos', 'pontes', 'flores', 'dores', 'naves']);
const NOT_FEMININE_NOUNS_IN_AS = new Set(['mas', 'das', 'nas', 'pelas', 'dias', 'mapas', 'problemas', 'temas', 'sistemas', 'programas', 'planetas', 'poemas', 'cometas', 'idiomas', 'climas', 'dramas', 'esquemas', 'lemas', 'enigmas', 'aromas', 'diagramas', 'telegramas', 'cinemas', 'pijamas']);

function isFemininePlural(noun) {
  const word = noun.toLowerCase();
  return FEMININE_PLURALS.has(word) || (FEMININE_PLURAL_ENDING.test(word) && !NOT_FEMININE_NOUNS_IN_AS.has(word));
}

function agreeingWith(noun, words) {
  if (noun === undefined || !isFemininePlural(noun)) return words;
  const lastMillion = Math.max(words.lastIndexOf('milhão'), words.lastIndexOf('milhões'));
  return [...words.slice(0, lastMillion + 1), ...words.slice(lastMillion + 1).map((word) => FEMININE_OF.get(word) ?? word)];
}
const phrase = (words) => words.join(' ');

const INTEGER_PART = String.raw`0|[1-9]\d*|[1-9]\d{0,2}(?:\.\d{3})+`;
const DECIMAL = new RegExp(`^(?<integer>${INTEGER_PART})(?:,(?<fraction>\\d+))?$`);
const ORDINAL_DIGITS = /^[1-9]\d{0,2}$/;
const VALID_ROMAN = /^(?=[IVXLCDM])M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;
const ROMAN_SYMBOLS = /CM|CD|XC|XL|IX|IV|[MDCLXVI]/g;

function decimalParts(text) {
  const match = DECIMAL.exec(text);
  if (match === null) return null;
  const integer = Number(match.groups.integer.replaceAll('.', ''));
  return integer > LARGEST_SPOKEN ? null : { integer, fraction: match.groups.fraction };
}

const fractionWords = (digits) => (digits.length <= CENT_DIGITS && !digits.startsWith('0') ? cardinalWords(Number(digits)) : [...digits].map((digit) => UNITS[digit]));

function decimalWords(text) {
  const parts = decimalParts(text);
  if (parts === null) return null;
  return [...cardinalWords(parts.integer), ...(parts.fraction === undefined ? [] : ['vírgula', ...fractionWords(parts.fraction)])];
}

function numberWords({ number, percent, following }) {
  const words = decimalWords(number);
  if (words === null) return null;
  if (percent !== undefined) return [...words, 'por', 'cento'];
  return number.includes(',') ? words : agreeingWith(following, words);
}

const reaisWords = (reais) => [...cardinalWords(reais), ...(reais > 0 && reais % MILLION === 0 ? ['de'] : []), reais <= 1 ? 'real' : 'reais'];
const centsWords = (cents) => (cents === 1 ? ['um', 'centavo'] : [...cardinalWords(cents), 'centavos']);

function moneyWords(amount, scale) {
  const parts = decimalParts(amount);
  if (parts === null) return null;
  if (scale !== undefined) return [...decimalWords(amount), scale, ...(scale === 'mil' ? ['reais'] : ['de', 'reais'])];
  if (parts.fraction !== undefined && parts.fraction.length !== CENT_DIGITS) return null;
  const cents = Number(parts.fraction ?? 0);
  if (parts.integer === 0 && cents > 0) return centsWords(cents);
  return [...reaisWords(parts.integer), ...(cents > 0 ? ['e', ...centsWords(cents)] : [])];
}

const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

function datePieces(day, month, year) {
  const [dayOfMonth, monthNumber, yearNumber] = [Number(day), Number(month), Number(year)];
  if (monthNumber < 1 || monthNumber > MONTHS.length || dayOfMonth < 1 || dayOfMonth > daysInMonth(yearNumber, monthNumber)) return null;
  return [
    phrase(dayOfMonth === 1 ? ['primeiro'] : cardinalWords(dayOfMonth)),
    phrase(['de', MONTHS[monthNumber - 1], 'de']),
    phrase(cardinalWords(yearNumber)),
  ];
}

const hoursWords = (hour) => [...withFeminineEnd(cardinalWords(hour)), hour <= 1 ? 'hora' : 'horas'];
const minutesWords = (minutes) => ['e', ...cardinalWords(minutes), minutes === 1 ? 'minuto' : 'minutos'];

function clockPieces(hourText, minutesText, withColon) {
  const hour = Number(hourText);
  const minutes = minutesText === undefined ? 0 : Number(minutesText);
  if (minutesText !== undefined && (hour > LAST_HOUR || minutes > LAST_MINUTE)) return null;
  const spokenMinutes = minutes === 0 ? [] : minutesWords(minutes);
  return withColon ? [phrase(hoursWords(hour)), phrase(spokenMinutes)] : [phrase([...hoursWords(hour), ...spokenMinutes])];
}

function ordinalPieces(digits, mark, dot) {
  if (!ORDINAL_DIGITS.test(digits) || Number(digits) > LARGEST_ORDINAL) return null;
  const spoken = phrase(ordinalWords(Number(digits), mark === 'ª'));
  return dot === undefined ? [spoken] : [spoken, ''];
}

function percentPieces(number, percent) {
  if (percent === undefined || decimalParts(number) === null) return null;
  const words = number.match(SCRIPT_WORD);
  return words.map((word, index) => (index === words.length - 1 ? `${word} por cento` : undefined));
}

function centuryWords(numeral) {
  if (!VALID_ROMAN.test(numeral)) return null;
  const value = numeral.match(ROMAN_SYMBOLS).reduce((sum, symbol) => sum + ROMAN_VALUES[symbol], 0);
  if (value > LAST_CENTURY) return null;
  return value <= LAST_ORDINAL_CENTURY ? ordinalWords(value, false) : cardinalWords(value);
}

const NOT_ATTACHED = String.raw`(?<![\p{L}\p{N}_])`;
const NOT_CONTINUED = String.raw`(?![\p{L}\p{N}_]|[.,:/]\d)`;
const NUMBER = String.raw`\d+(?:[.,:/]\d+)*`;
const ROMAN = String.raw`[IVXLCDM]+(?![\p{L}\p{N}_])`;
const SCALES = 'milhões|milhão|bilhões|bilhão|mil';

const PATTERN = new RegExp([
  String.raw`${NOT_ATTACHED}R\$\s?(?<amount>${NUMBER})(?:\s+(?<scale>${SCALES}))?${NOT_CONTINUED}`,
  String.raw`${NOT_ATTACHED}(?<centuryWord>[Ss]éculos?)(?<centuries>\s+${ROMAN}(?:\s+(?:e|a|ao|ou)\s+${ROMAN})*)`,
  String.raw`${NOT_ATTACHED}(?<day>\d{1,2})/(?<month>\d{1,2})/(?<year>[1-9]\d{3})${NOT_CONTINUED}`,
  String.raw`${NOT_ATTACHED}(?<hour>\d{1,2})(?:h(?<minutes>\d{2})?|:(?<clockMinutes>\d{2}))${NOT_CONTINUED}`,
  String.raw`${NOT_ATTACHED}(?<ordinalNumber>\d+)(?<ordinalDot>\.)?(?<ordinalMark>[ºª])(?![\p{L}\p{N}_])`,
  String.raw`${NOT_ATTACHED}(?<dayOne>0?1)(?=\s+de\s+(?<nextWord>\p{L}+))`,
  String.raw`${NOT_ATTACHED}(?<number>${NUMBER})(?<percent>\s?%)?${NOT_CONTINUED}(?:(?=\s+(?<following>\p{L}+))|)`,
  String.raw`${NOT_ATTACHED}(?<attached>(?:[\p{L}_]+\d|\d+(?:[.,:/]\d+)*[\p{L}_])[\p{L}\p{N}_]*)`,
].join('|'), 'gu');

const joined = (words) => (words === null ? null : phrase(words));
const joinedPieces = (pieces) => (pieces === null ? null : phrase(pieces.filter(Boolean)));

const READERS = {
  amount: { write: (groups) => joined(moneyWords(groups.amount, groups.scale)) },
  centuryWord: {
    write: (groups, leave) => groups.centuryWord + groups.centuries.replace(new RegExp(ROMAN, 'gu'), (numeral) => joined(centuryWords(numeral)) ?? leave(numeral)),
  },
  day: { pieces: (groups) => datePieces(groups.day, groups.month, groups.year) },
  hour: { pieces: (groups) => clockPieces(groups.hour, groups.minutes ?? groups.clockMinutes, groups.clockMinutes !== undefined) },
  ordinalNumber: { pieces: (groups) => ordinalPieces(groups.ordinalNumber, groups.ordinalMark, groups.ordinalDot) },
  dayOne: { write: (groups) => (MONTHS.includes(groups.nextWord.toLowerCase()) ? 'primeiro' : joined(decimalWords(groups.dayOne))) },
  number: {
    write: (groups) => joined(numberWords(groups)),
    pieces: (groups) => percentPieces(groups.number, groups.percent),
  },
  attached: { write: () => null },
};

const readerOf = (groups) => READERS[Object.keys(READERS).find((name) => groups[name] !== undefined)];

export function writeNumbersInWords(text) {
  const numbersLeftAsDigits = [];
  const leave = (written) => {
    if (!numbersLeftAsDigits.includes(written)) numbersLeftAsDigits.push(written);
    return written;
  };
  const spoken = text.replace(PATTERN, (written, ...rest) => {
    const groups = rest.at(-1);
    const reader = readerOf(groups);
    const words = reader.write ? reader.write(groups, leave) : joinedPieces(reader.pieces(groups));
    return words ?? leave(written);
  });
  return { text: spoken, numbersLeftAsDigits };
}

export function wordsWithSpokenForms(text) {
  const written = text.normalize('NFC');
  const words = [...written.matchAll(SCRIPT_WORD)].map((match) => ({ w: match[0], at: match.index }));
  for (const match of written.matchAll(PATTERN)) {
    const pieces = readerOf(match.groups).pieces?.(match.groups);
    const inside = words.filter(({ at }) => at >= match.index && at < match.index + match[0].length);
    if (pieces && inside.length === pieces.length) inside.forEach((word, index) => { word.spoken = pieces[index]; });
  }
  return words.map(({ w, spoken }) => (spoken === undefined ? { w } : { w, spoken }));
}

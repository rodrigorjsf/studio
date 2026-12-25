const SENTENCE_END = /(?<ending>[.!?…]+["'”’»)\]]*)\s+|\n[ \t]*\n\s*/g;
const CLAUSE_END = /[,;:—–]\s+/g;
const WORD_END = /\s+/g;
export const TITLE_ABBREVIATIONS = new Set([
  'sr', 'sra', 'srta', 'dr', 'dra', 'prof', 'profa', 'av', 'exmo', 'exma', 'cel', 'gen', 'cap', 'maj', 'ten', 'cmte', 'sgt', 'brig', 'eng', 'des', 'sen', 'dep', 'gov', 'mr', 'mrs',
]);

const measurers = {
  bytes: (text) => Buffer.byteLength(text, 'utf8'),
  characters: (text) => [...text].length,
};

function endsWithTitleAbbreviation(text, boundary) {
  if (boundary.groups.ending !== '.') return false;
  const word = /(\p{L}+)$/u.exec(text.slice(0, boundary.index));
  return word !== null && TITLE_ABBREVIATIONS.has(word[1].toLowerCase());
}

function splitAfter(text, pattern, keepBoundary = () => true) {
  const pieces = [];
  let start = 0;
  for (const boundary of text.matchAll(pattern)) {
    if (!keepBoundary(boundary)) continue;
    const end = boundary.index + boundary[0].length;
    pieces.push(text.slice(start, end));
    start = end;
  }
  if (start < text.length) pieces.push(text.slice(start));
  return pieces;
}

function splitByCodePoints(text, fits) {
  const pieces = [];
  let current = '';
  for (const codePoint of text) {
    if (current && !fits(current + codePoint)) {
      pieces.push(current);
      current = '';
    }
    current += codePoint;
  }
  return current ? [...pieces, current] : pieces;
}

function piecesThatFit(piece, fits) {
  if (fits(piece)) return [piece];
  for (const pattern of [CLAUSE_END, WORD_END]) {
    const parts = splitAfter(piece, pattern);
    if (parts.length > 1) return parts.flatMap((part) => piecesThatFit(part, fits));
  }
  return splitByCodePoints(piece, fits);
}

export function chunkText(text, { unit, max }) {
  const measure = measurers[unit];
  const fits = (candidate) => measure(candidate.trim()) <= max;
  const sentences = splitAfter(text, SENTENCE_END, (boundary) => !endsWithTitleAbbreviation(text, boundary));
  const chunks = [];
  let current = '';
  for (const piece of sentences.flatMap((sentence) => piecesThatFit(sentence, fits))) {
    if (current && !fits(current + piece)) {
      chunks.push(current);
      current = '';
    }
    current += piece;
  }
  chunks.push(current);
  return chunks.map((chunk) => chunk.trim()).filter((chunk) => chunk !== '');
}

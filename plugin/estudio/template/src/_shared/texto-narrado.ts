// The text of a Narrado Vídeo as the screen shows it: plain functions, no React, so the tests
// run them as they are.

export type LockedWord = {w: string; s: number; e?: number};
// `fimDeFrase`: the script ends a sentence on this word, so no caption group runs past it.
export type CaptionWord = {texto: string; inicio: number; fimDeFrase?: boolean};

// A card may end with its source ("... fonte: IAEA, 1988", any case), on its own line or after a space:
// the source is shown as a small line at the foot of the card, never inside the title.
const SOURCE_LINE = /(?:^|\s)((?:fontes?|source)\s*:\s*\S[\s\S]*)$/iu;

export const cardTextOf = (texto: string): {titulo: string; fonte: string | null} => {
  const match = SOURCE_LINE.exec(texto);
  if (!match || match.index === 0) return {titulo: texto.trim(), fonte: null};
  return {titulo: texto.slice(0, match.index).trim(), fonte: match[1].replace(/\s+/g, ' ').trim()};
};

// The locked words are the script's words cut at every mark ("50,9" is "50" and "9",
// "ferros-velhos" is "ferros" and "velhos"): the caption shows them as the script writes them,
// joined again wherever one mark and no space stood between them in the same stretch.
const SCRIPT_WORD = /[\p{L}\p{N}]+/gu;
const JOINING_MARK = /^[,.\-\u2010\u2011\u2013/'’]$/u;
const SENTENCE_END = /[.!?…]/u;

export const captionWordsOf = (palavras: LockedWord[], trechos: Array<{texto: string}> | null): CaptionWord[] => {
  const words = palavras.map(({w, s}) => ({texto: w, inicio: s}));
  if (!trechos) return words;
  const written = trechos.flatMap(({texto}, trecho) => {
    const text = texto.normalize('NFC');
    return [...text.matchAll(SCRIPT_WORD)].map((match) => ({w: match[0], at: match.index ?? 0, trecho, text}));
  });
  if (written.length !== words.length || written.some(({w}, index) => w !== words[index].texto.normalize('NFC'))) return words;
  const joined: CaptionWord[] = [];
  written.forEach((word, index) => {
    const previous = written[index - 1];
    const next = written[index + 1];
    const between = previous && previous.trecho === word.trecho ? word.text.slice(previous.at + previous.w.length, word.at) : null;
    const after = word.text.slice(word.at + word.w.length, next && next.trecho === word.trecho ? next.at : undefined);
    const glued = next !== undefined && next.trecho === word.trecho && JOINING_MARK.test(after);
    const fimDeFrase = SENTENCE_END.test(after) && !glued;
    if (between !== null && JOINING_MARK.test(between) && joined.length > 0) {
      const last = joined[joined.length - 1];
      joined[joined.length - 1] = {texto: `${last.texto}${between}${words[index].texto}`, inicio: last.inicio, ...(fimDeFrase ? {fimDeFrase} : {})};
    } else {
      joined.push({...words[index], ...(fimDeFrase ? {fimDeFrase} : {})});
    }
  });
  return joined;
};

const NUMBER = /\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/;
// The figure a counter counts: never a number glued to a word ("Césio-137", "Boeing 747-200")
// and, while another one stands in the card, never a year.
const YEAR = /^(1[5-9]|20)\d\d$/;
const countedNumberOf = (texto: string): RegExpExecArray | null => {
  const candidates = [...texto.matchAll(new RegExp(NUMBER.source, 'g'))].filter((match) => {
    const before = texto[(match.index ?? 0) - 1] ?? ' ';
    const after = texto[(match.index ?? 0) + match[0].length] ?? ' ';
    return !/[\p{L}\p{N}\-\u2010\u2011]/u.test(before) && !/[\p{L}\-\u2010\u2011]/u.test(after);
  }) as RegExpExecArray[];
  return candidates.find((match) => !YEAR.test(match[0])) ?? candidates[0] ?? null;
};

// The card's text cut around the figure it counts, the figure shown at `progress` of its value.
export const countedParts = (texto: string, progress: number): [string, string, string] => {
  const match = countedNumberOf(texto);
  if (!match) return [texto, '', ''];
  const written = match[0];
  const decimals = written.includes(',') ? written.split(',')[1].length : 0;
  const value = Number(written.replace(/\./g, '').replace(',', '.'));
  const shown = (value * progress).toLocaleString('pt-BR', {minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: written.includes('.')});
  return [texto.slice(0, match.index), shown, texto.slice(match.index + written.length)];
};

export const countedText = (texto: string, progress: number) => countedParts(texto, progress).join('');

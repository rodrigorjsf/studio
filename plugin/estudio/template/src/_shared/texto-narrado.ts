// The text of a Narrado Vídeo as the screen shows it: plain functions, no React, so the tests
// run them as they are.

export type LockedWord = {w: string; s: number; e?: number};
export type CaptionWord = {texto: string; inicio: number};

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
    const between = previous && previous.trecho === word.trecho ? word.text.slice(previous.at + previous.w.length, word.at) : null;
    if (between !== null && JOINING_MARK.test(between) && joined.length > 0) {
      const last = joined[joined.length - 1];
      joined[joined.length - 1] = {...last, texto: `${last.texto}${between}${words[index].texto}`};
    } else {
      joined.push(words[index]);
    }
  });
  return joined;
};

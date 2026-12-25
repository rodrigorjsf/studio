// Pieces every Vídeo composition builds from, all driven by the Kit de marca: fonts, the
// entrance motion and the caption style. A composition that uses them never writes a color,
// a font or a caption rule of its own, so every Vídeo of a Projeto looks like the same brand.
import React, {useEffect, useState} from 'react';
import {
  AbsoluteFill,
  cancelRender,
  continueRender,
  delayRender,
  Easing,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {projectFile, Font, Kit, scaleToFrame} from './kit';

export const fontStyle = (fonte: Font): React.CSSProperties => ({
  fontFamily: `"${fonte.familia}", system-ui, sans-serif`,
  fontWeight: fonte.peso,
});

// Loads the font files the Kit carries (`tipografia.*.arquivo`) before any frame is drawn.
// A font without a file is used by its family name, as installed on the computer. The composition
// is drawn again once they are in, so what measures its text (KitCaptions) measures the real font.
export const useKitFonts = (kit: Kit, projeto: string) => {
  const [espera] = useState(() => delayRender('Carregando as fontes do Kit de marca'));
  const [carregadas, setCarregadas] = useState(false);
  useEffect(() => {
    const comArquivo = [kit.tipografia.titulo, kit.tipografia.texto].filter((fonte) => projeto && fonte.arquivo);
    Promise.all(
      comArquivo.map(async (fonte) => {
        const url = projectFile(projeto, fonte.arquivo as string);
        const face = new FontFace(fonte.familia, `url("${url}")`, {weight: String(fonte.peso)});
        document.fonts.add(await face.load());
      }),
    )
      .then(() => setCarregadas(true))
      .catch((erro) => cancelRender(erro));
  }, [kit, projeto]);
  useEffect(() => {
    if (carregadas) continueRender(espera);
  }, [carregadas, espera]);
};

// Entrance progress 0 → 1 starting at `inicio` seconds and lasting the Kit's `movimento.entradaMs`.
export const useKitEntrance = (kit: Kit, inicio: number) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const fim = inicio + kit.movimento.entradaMs / 1000;
  return interpolate(frame, [inicio * fps, fim * fps], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
};

// A spoken word with its time in seconds, as in the transcription's palavras.json.
// `fimDeFrase`: a sentence ends on this word, so the caption group closes on it.
export type Word = {texto: string; inicio: number; fimDeFrase?: boolean};

// Where each caption position sits, as a fraction of the frame height.
const CAPTION_EDGE = {superior: 14, inferior: 22};
const CAPTION_POSITION = {
  superior: {top: `${CAPTION_EDGE.superior}%`}, centro: {top: '50%', transform: 'translateY(-50%)'}, inferior: {bottom: `${CAPTION_EDGE.inferior}%`},
} as const;
const CAPTION_LINE_HEIGHT = 1.2;
const CAPTION_RESERVED_LINES = 2;
const CAPTION_SIDE = 0.08;
// The outline's full width in em; half of it is outside the letter.
const CAPTION_OUTLINE = 0.135;

const measuringCanvas = () => document.createElement('canvas').getContext('2d');

const CAPTION_WORD_GAP = 0.25;
// A caption made smaller stops just short of the room, so a rounding never pushes a word to a new line.
const CAPTION_FIT = 0.99;

// How wide the longer line is when the words, in order, are split in two lines at the best place.
const widthInTwoLines = (widths: number[], gap: number) => {
  const lineOf = (line: number[]) => line.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, line.length - 1);
  return Math.min(...widths.map((_, split) => Math.max(lineOf(widths.slice(0, split)), lineOf(widths.slice(split)))));
};

// The caption's size, made smaller only when it does not fit: a word is never broken and never leaves
// the frame, and with `emDuasLinhas` the group never takes a third line, which captionBand does not
// reserve. `words` is the whole group, said or not yet, so the size holds while it is spoken.
const sizeThatFits = (words: string[], fonte: Font, size: number, room: number, emDuasLinhas: boolean) => {
  const canvas = measuringCanvas();
  if (!canvas) return size;
  canvas.font = `${fonte.peso} ${size}px ${fontStyle(fonte).fontFamily}`;
  const widths = words.map((word) => canvas.measureText(word).width);
  const needed = (emDuasLinhas ? widthInTwoLines(widths, size * CAPTION_WORD_GAP) : Math.max(...widths)) + size * CAPTION_OUTLINE;
  return needed > room ? (size * room * CAPTION_FIT) / needed : size;
};

export const captionBand = (kit: Kit, width: number, height: number): {from: number; to: number} | null => {
  const {legendas} = kit;
  if (!legendas.ativas || legendas.posicao === 'centro') return null;
  const reserved = scaleToFrame(legendas.tamanho, width, height) * CAPTION_LINE_HEIGHT * CAPTION_RESERVED_LINES;
  if (legendas.posicao === 'superior') {
    const from = (height * CAPTION_EDGE.superior) / 100;
    return {from, to: from + reserved};
  }
  const to = height - (height * CAPTION_EDGE.inferior) / 100;
  return {from: to - reserved, to};
};

// The Projeto's caption style: groups of `palavrasPorVez` words. With the style
// "palavra-destacada" (the default) the word being spoken takes the highlight color; any
// other style shows the group in one color. No word appears before it is said.
// `sombra` lays a soft dark shadow under the words, for captions over photographs, and the Kit's
// `contorno` draws a line around each letter, which keeps them readable over any picture.
export const KitCaptions: React.FC<{kit: Kit; palavras: Word[]; sombra?: boolean}> = ({kit, palavras, sombra = false}) => {
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const {legendas, tipografia} = kit;
  const agora = frame / fps;
  const faladas = palavras.filter((palavra) => palavra.inicio <= agora);
  if (!legendas.ativas || faladas.length === 0) return null;

  const atual = faladas.length - 1;
  // A group holds `palavrasPorVez` words and never runs past the end of a sentence.
  let inicioDoGrupo = 0;
  for (let i = 1; i <= atual; i += 1) {
    if (i - inicioDoGrupo >= legendas.palavrasPorVez || faladas[i - 1].fimDeFrase) inicioDoGrupo = i;
  }
  const grupo = faladas.slice(inicioDoGrupo);
  const destacar = legendas.estilo === 'palavra-destacada' && legendas.destaque !== null;
  const fonte = tipografia[legendas.fonte];
  const escrita = ({texto}: Word) => (legendas.caixaAlta ? texto.toLocaleUpperCase('pt-BR') : texto);
  const escritas = grupo.map(escrita);
  const seguintes = palavras.slice(inicioDoGrupo, inicioDoGrupo + legendas.palavrasPorVez);
  const fimDaFrase = seguintes.findIndex(({fimDeFrase}) => fimDeFrase);
  const grupoInteiro = (fimDaFrase === -1 ? seguintes : seguintes.slice(0, fimDaFrase + 1)).map(escrita);
  const fontSize = sizeThatFits(grupoInteiro, fonte, scaleToFrame(legendas.tamanho, width, height), width * (1 - 2 * CAPTION_SIDE), Boolean(legendas.contorno));
  return (
    <AbsoluteFill>
      <div
        style={{
          position: 'absolute', left: `${CAPTION_SIDE * 100}%`, right: `${CAPTION_SIDE * 100}%`, ...CAPTION_POSITION[legendas.posicao],
          display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: `${CAPTION_WORD_GAP}em`,
          // Outlined captions keep their lines close, inside the room captionBand reserves.
          rowGap: legendas.contorno ? 0 : '0.25em',
          ...fontStyle(fonte),
          fontSize,
          color: legendas.cor,
          lineHeight: CAPTION_LINE_HEIGHT,
          ...(sombra ? {textShadow: '0 0.06em 0.12em rgba(0,0,0,0.9), 0 0 0.35em rgba(0,0,0,0.6)'} : {}),
          ...(legendas.contorno ? {WebkitTextStroke: `${CAPTION_OUTLINE}em ${legendas.contorno}`, paintOrder: 'stroke fill'} : {}),
        }}
      >
        {grupo.map((palavra, i) => (
          <span
            key={`${palavra.inicio}-${i}`}
            style={{color: destacar && inicioDoGrupo + i === atual ? legendas.destaque ?? legendas.cor : legendas.cor}}
          >
            {escritas[i]}
          </span>
        ))}
      </div>
    </AbsoluteFill>
  );
};

// Deprecated aliases: the helpers were Portuguese before they were renamed to English. They keep
// a Vídeo composition written against the old names compiling; new code uses the names above.
// Removed in a later breaking release, once every Estúdio has refreshed its shared code.
/** @deprecated Use `fontStyle`. */
export const estiloDaFonte = fontStyle;
/** @deprecated Use `useKitFonts`. */
export const useFontesDoKit = useKitFonts;
/** @deprecated Use `useKitEntrance`. */
export const useEntradaDoKit = useKitEntrance;
/** @deprecated Use `Word`. */
export type Palavra = Word;
/** @deprecated Use `KitCaptions`. */
export const LegendaDoKit = KitCaptions;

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
// A font without a file is used by its family name, as installed on the computer.
export const useKitFonts = (kit: Kit, projeto: string) => {
  const [espera] = useState(() => delayRender('Carregando as fontes do Kit de marca'));
  useEffect(() => {
    const comArquivo = [kit.tipografia.titulo, kit.tipografia.texto].filter((fonte) => projeto && fonte.arquivo);
    Promise.all(
      comArquivo.map(async (fonte) => {
        const url = projectFile(projeto, fonte.arquivo as string);
        const face = new FontFace(fonte.familia, `url("${url}")`, {weight: String(fonte.peso)});
        document.fonts.add(await face.load());
      }),
    )
      .then(() => continueRender(espera))
      .catch((erro) => cancelRender(erro));
  }, [espera, kit, projeto]);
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
// `sombra` lays a soft dark shadow under the words, for captions over photographs.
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
  return (
    <AbsoluteFill>
      <div
        style={{
          position: 'absolute', left: '8%', right: '8%', ...CAPTION_POSITION[legendas.posicao],
          display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.25em',
          ...fontStyle(tipografia[legendas.fonte]),
          fontSize: scaleToFrame(legendas.tamanho, width, height),
          color: legendas.cor,
          textTransform: legendas.caixaAlta ? 'uppercase' : 'none',
          lineHeight: CAPTION_LINE_HEIGHT,
          ...(sombra ? {textShadow: '0 0.06em 0.12em rgba(0,0,0,0.9), 0 0 0.35em rgba(0,0,0,0.6)'} : {}),
        }}
      >
        {grupo.map((palavra, i) => (
          <span
            key={`${palavra.inicio}-${i}`}
            style={{color: destacar && inicioDoGrupo + i === atual ? legendas.destaque ?? legendas.cor : legendas.cor}}
          >
            {palavra.texto}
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

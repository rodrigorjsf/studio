import React from 'react';
import {AbsoluteFill, Img, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {Video} from '@remotion/media';
import {DEFAULT_KIT, DIMENSIONS, Formato, Kit, KitProps, calculateKitMetadata, scaleToFrame, titleColorOn} from './kit';
import {KitCaptions, Word, captionBand, fontStyle, useKitEntrance, useKitFonts} from './marca';

export const NARRADO_FPS = 30;

const KEN_BURNS_ZOOM = 0.08;
const KEN_BURNS_DRIFT = 0.02;
const CARD_DRIFT = 0.03;
const CARD_GLOW_ALPHA = '40';
const FREE_AREA_TOP = 250 / 1920;
const FREE_AREA_BOTTOM = 420 / 1920;
const GLYPH_WIDTH = 0.65;
const LINE_HEIGHT = 1.1;
const WRAP_LOSS = 1.15;
const CARD_BAR_SPACE = 42;
const CLIP_FILE = /\.(mp4|mov|webm)$/i;

export type NarradoScene = {
  tipo: 'arquivo' | 'ia' | 'cartao';
  inicio: number;
  fim: number;
  visual?: string;
  ativo?: string;
  texto?: string;
};

export type NarradoProps = KitProps & {
  video: string;
  duracao?: number;
  cenas?: NarradoScene[];
  legenda?: Word[];
};

type TranscribedWord = {w: string; s: number; e: number};

const videoJson = async <T,>(projeto: string, video: string, arquivo: string, signal?: AbortSignal): Promise<T> => {
  const response = await fetch(staticFile(`${projeto}/videos/${video}/${arquivo}`), {signal});
  if (!response.ok) throw new Error(`Arquivo do Vídeo não encontrado: projetos/${projeto}/videos/${video}/${arquivo}`);
  return (await response.json()) as T;
};

const narradoMetadataIn = (formato: Formato) => async <P extends NarradoProps>(parameters: Parameters<typeof calculateKitMetadata<P>>[0]) => {
  const {props, abortSignal} = parameters;
  const base = await calculateKitMetadata<P>(parameters);
  const duracao = props.duracao ?? (await videoJson<{duracaoSeg: number}>(props.projeto, props.video, 'narracao/narracao.json', abortSignal)).duracaoSeg;
  const cenas = props.cenas ?? (await videoJson<{cenas: NarradoScene[]}>(props.projeto, props.video, 'plano.json', abortSignal)).cenas;
  const legenda = props.legenda
    ?? (await videoJson<TranscribedWord[]>(props.projeto, props.video, 'transcricao/palavras.json', abortSignal)).map(({w, s}) => ({texto: w, inicio: s}));
  return {
    ...base,
    ...DIMENSIONS[formato],
    fps: NARRADO_FPS,
    durationInFrames: Math.max(1, Math.round(duracao * NARRADO_FPS)),
    props: {...base.props, duracao, cenas, legenda},
  };
};

export const calculateNarradoMetadata = narradoMetadataIn('16:9');

export const calculateNarradoCurtoMetadata = narradoMetadataIn('9:16');

const fitFontSize = (characters: number, boxWidth: number, boxHeight: number) =>
  Math.sqrt((boxWidth * boxHeight) / (Math.max(1, characters) * GLYPH_WIDTH * LINE_HEIGHT * WRAP_LOSS));

const KenBurns: React.FC<{index: number; children: React.ReactNode}> = ({index, children}) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const progress = interpolate(frame, [0, durationInFrames], [0, 1], {extrapolateRight: 'clamp'});
  const direction = index % 2 === 0 ? 1 : -1;
  const scale = 1 + KEN_BURNS_ZOOM * progress;
  const shift = direction * KEN_BURNS_DRIFT * (progress - 0.5) * 100;
  return <AbsoluteFill style={{overflow: 'hidden'}}><AbsoluteFill style={{transform: `translateX(${shift}%) scale(${scale})`}}>{children}</AbsoluteFill></AbsoluteFill>;
};

const Card: React.FC<{kit: Kit; texto: string}> = ({kit, texto}) => {
  const frame = useCurrentFrame();
  const {width, height, durationInFrames} = useVideoConfig();
  const entrance = useKitEntrance(kit, 0);
  const px = (size: number) => scaleToFrame(size, width, height);
  const progress = interpolate(frame, [0, durationInFrames], [0, 1], {extrapolateRight: 'clamp'});
  const drift = 1 + CARD_DRIFT * progress;
  const glowAt = 15 + 70 * progress;
  const glow = `radial-gradient(circle at ${glowAt}% 50%, ${kit.cores.destaque}${CARD_GLOW_ALPHA}, ${kit.cores.fundo}00 65%)`;
  const vertical = height > width;
  const captions = vertical ? captionBand(kit, width, height) : null;
  const clearTop = vertical ? height * FREE_AREA_TOP : 0;
  const clearBottom = vertical ? height * FREE_AREA_BOTTOM : 0;
  const top = captions && captions.to < height / 2 ? Math.max(clearTop, captions.to) : clearTop;
  const bottom = captions && captions.from > height / 2 ? Math.max(clearBottom, height - captions.from) : clearBottom;
  const titleSize = vertical
    ? Math.min(px(kit.tipografia.escala.titulo), fitFontSize([...texto].length, width * 0.8, (height - top - bottom) / (1 + CARD_DRIFT) - px(CARD_BAR_SPACE)))
    : px(kit.tipografia.escala.titulo);
  return (
    <AbsoluteFill style={{background: kit.cores.fundo}}>
      <AbsoluteFill style={{background: glow}} />
      <div style={{position: 'absolute', left: 0, right: 0, top, bottom, display: 'flex', justifyContent: 'center', alignItems: 'center'}}>
        <div
          style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: px(28), maxWidth: '80%',
            opacity: entrance, transform: `translateY(${(1 - entrance) * px(24)}px) scale(${drift})`,
          }}
        >
          <div style={{...fontStyle(kit.tipografia.titulo), fontSize: titleSize, color: titleColorOn(kit.cores), lineHeight: LINE_HEIGHT, textAlign: 'center'}}>
            {texto}
          </div>
          <div style={{width: px(160), height: px(14), background: kit.cores.destaque}} />
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Footage: React.FC<{projeto: string; video: string; ativo: string; index: number}> = ({projeto, video, ativo, index}) => {
  const src = staticFile(`${projeto}/videos/${video}/${ativo}`);
  const fill: React.CSSProperties = {width: '100%', height: '100%', objectFit: 'cover'};
  if (CLIP_FILE.test(ativo)) return <Video src={src} muted objectFit="cover" style={fill} />;
  return <KenBurns index={index}><Img src={src} style={fill} /></KenBurns>;
};

const Shot: React.FC<{cena: NarradoScene; index: number; projeto: string; video: string; kit: Kit}> = ({cena, index, projeto, video, kit}) => {
  if (cena.tipo === 'cartao') return <Card kit={kit} texto={cena.texto ?? ''} />;
  if (!cena.ativo) throw new Error(`A cena ${index + 1} (${cena.tipo}, ${cena.inicio} s) ainda não tem o ativo que ela mostra`);
  return <Footage projeto={projeto} video={video} ativo={cena.ativo} index={index} />;
};

export const Narrado: React.FC<NarradoProps> = ({projeto, video, cenas = [], legenda = [], kit = DEFAULT_KIT}) => {
  useKitFonts(kit, projeto);
  const {fps} = useVideoConfig();
  return (
    <AbsoluteFill style={{background: kit.cores.fundo}}>
      {cenas.map((cena, index) => {
        const from = Math.round(cena.inicio * fps);
        return (
          <Sequence key={`${cena.inicio}-${index}`} from={from} durationInFrames={Math.max(1, Math.round(cena.fim * fps) - from)}>
            <Shot cena={cena} index={index} projeto={projeto} video={video} kit={kit} />
          </Sequence>
        );
      })}
      <KitCaptions kit={kit} palavras={legenda} />
    </AbsoluteFill>
  );
};

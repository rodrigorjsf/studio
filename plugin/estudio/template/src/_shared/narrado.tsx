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
const FREE_MARGIN = 0.06;
const BLUR_PX = 40;
const BLUR_BRIGHTNESS = 0.45;
const BLUR_SCALE = 1.15;
const SCRIM_ALPHA = 'B3';
const VIGNETTE_ALPHA = '99';

export const ENQUADRAMENTO_FILE = 'construcao/enquadramento.json';

export type Enquadramento = {
  modo?: 'cobrir' | 'inteiro';
  foco?: [number, number];
  ate?: [number, number];
  zoom?: number;
  area?: 'quadro' | 'livre';
  fundo?: 'kit' | 'desfocado';
  clarear?: boolean;
  escurecer?: number;
  tom?: boolean;
};

export type Tom = {brilho: number; saturacao: number; azul: number};

export type Enquadramentos = {tom?: Tom; cenas?: Record<string, Enquadramento>};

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
  enquadramento?: Enquadramentos;
};

type TranscribedWord = {w: string; s: number; e: number};

const videoJson = async <T,>(projeto: string, video: string, arquivo: string, signal?: AbortSignal): Promise<T> => {
  const response = await fetch(staticFile(`${projeto}/videos/${video}/${arquivo}`), {signal});
  if (!response.ok) throw new Error(`Arquivo do Vídeo não encontrado: projetos/${projeto}/videos/${video}/${arquivo}`);
  return (await response.json()) as T;
};

const optionalVideoJson = async <T,>(projeto: string, video: string, arquivo: string, signal?: AbortSignal): Promise<T | null> => {
  const response = await fetch(staticFile(`${projeto}/videos/${video}/${arquivo}`), {signal});
  return response.ok ? ((await response.json()) as T) : null;
};

const narradoMetadataIn = (formato: Formato) => async <P extends NarradoProps>(parameters: Parameters<typeof calculateKitMetadata<P>>[0]) => {
  const {props, abortSignal} = parameters;
  const base = await calculateKitMetadata<P>(parameters);
  const duracao = props.duracao ?? (await videoJson<{duracaoSeg: number}>(props.projeto, props.video, 'narracao/narracao.json', abortSignal)).duracaoSeg;
  const cenas = props.cenas ?? (await videoJson<{cenas: NarradoScene[]}>(props.projeto, props.video, 'plano.json', abortSignal)).cenas;
  const legenda = props.legenda
    ?? (await videoJson<TranscribedWord[]>(props.projeto, props.video, 'transcricao/palavras.json', abortSignal)).map(({w, s}) => ({texto: w, inicio: s}));
  const enquadramento = props.enquadramento ?? (await optionalVideoJson<Enquadramentos>(props.projeto, props.video, ENQUADRAMENTO_FILE, abortSignal)) ?? {};
  return {
    ...base,
    ...DIMENSIONS[formato],
    fps: NARRADO_FPS,
    durationInFrames: Math.max(1, Math.round(duracao * NARRADO_FPS)),
    props: {...base.props, duracao, cenas, legenda, enquadramento},
  };
};

export const calculateNarradoMetadata = narradoMetadataIn('16:9');

export const calculateNarradoCurtoMetadata = narradoMetadataIn('9:16');

const fitFontSize = (characters: number, boxWidth: number, boxHeight: number) =>
  Math.sqrt((boxWidth * boxHeight) / (Math.max(1, characters) * GLYPH_WIDTH * LINE_HEIGHT * WRAP_LOSS));

const useProgress = () => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return interpolate(frame, [0, durationInFrames], [0, 1], {extrapolateRight: 'clamp'});
};

const KenBurns: React.FC<{index: number; zoom?: number; drift?: boolean; children: React.ReactNode}> = ({index, zoom = KEN_BURNS_ZOOM, drift = true, children}) => {
  const progress = useProgress();
  const direction = index % 2 === 0 ? 1 : -1;
  const driftWidth = drift ? KEN_BURNS_DRIFT : 0;
  const scale = 1 + driftWidth + zoom * progress;
  const shift = direction * driftWidth * (progress - 0.5) * 100;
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

const Grade: React.FC<{kit: Kit; tom?: Tom; escurecer?: number}> = ({kit, tom, escurecer = 0}) => {
  const progress = useProgress();
  const {fundo, destaque} = kit.cores;
  return (
    <>
      {tom ? <AbsoluteFill style={{background: destaque, mixBlendMode: 'multiply', opacity: tom.azul}} /> : null}
      {tom ? <AbsoluteFill style={{background: `radial-gradient(ellipse at 50% 45%, ${fundo}00 55%, ${fundo}${VIGNETTE_ALPHA} 100%)`}} /> : null}
      {tom ? <AbsoluteFill style={{background: `linear-gradient(to bottom, ${fundo}00 45%, ${fundo}${SCRIM_ALPHA} 100%)`}} /> : null}
      {escurecer > 0 ? <AbsoluteFill style={{background: fundo, opacity: escurecer * progress}} /> : null}
    </>
  );
};

const Whole: React.FC<{kit: Kit; src: string; quadro: Enquadramento; filter?: string}> = ({kit, src, quadro, filter}) => {
  const progress = useProgress();
  const {width, height} = useVideoConfig();
  const band = captionBand(kit, width, height);
  const margin = height * FREE_MARGIN;
  const livre = quadro.area === 'livre';
  const top = livre ? (band && band.from < height / 2 ? band.to + margin : margin) : 0;
  const bottom = livre ? (band && band.from > height / 2 ? height - band.from + margin : margin) : 0;
  const side = livre ? width * FREE_MARGIN : 0;
  const scale = 1 + (quadro.zoom ?? KEN_BURNS_ZOOM) * progress;
  const blurred = quadro.fundo === 'desfocado';
  return (
    <AbsoluteFill style={{background: kit.cores.fundo}}>
      {blurred
        ? <Img src={src} style={{width: '100%', height: '100%', objectFit: 'cover', filter: `blur(${BLUR_PX}px) brightness(${BLUR_BRIGHTNESS})`, transform: `scale(${BLUR_SCALE})`}} />
        : null}
      <div style={{position: 'absolute', top, bottom, left: side, right: side, transform: `scale(${scale})`, mixBlendMode: quadro.clarear && !blurred ? 'lighten' : 'normal'}}>
        <Img src={src} style={{width: '100%', height: '100%', objectFit: 'contain', filter}} />
      </div>
    </AbsoluteFill>
  );
};

type FootageProps = {projeto: string; video: string; ativo: string; index: number; kit: Kit; quadro: Enquadramento; tom?: Tom};

const Footage: React.FC<FootageProps> = ({projeto, video, ativo, index, kit, quadro, tom}) => {
  const progress = useProgress();
  const src = staticFile(`${projeto}/videos/${video}/${ativo}`);
  const graded = quadro.tom === false ? undefined : tom;
  const filter = graded ? `brightness(${graded.brilho}) saturate(${graded.saturacao})` : undefined;
  const [x, y] = quadro.foco ?? [50, 50];
  const [toX, toY] = quadro.ate ?? [x, y];
  const objectPosition = `${x + (toX - x) * progress}% ${y + (toY - y) * progress}%`;
  const fill: React.CSSProperties = {width: '100%', height: '100%', objectFit: 'cover', objectPosition, filter};
  const picture = CLIP_FILE.test(ativo)
    ? <Video src={src} muted objectFit="cover" style={fill} />
    : quadro.modo === 'inteiro'
      ? <Whole kit={kit} src={src} quadro={quadro} filter={filter} />
      : <KenBurns index={index} zoom={quadro.zoom} drift={!quadro.ate}><Img src={src} style={fill} /></KenBurns>;
  return (
    <AbsoluteFill style={{background: kit.cores.fundo}}>
      {picture}
      <Grade kit={kit} tom={graded} escurecer={quadro.escurecer} />
    </AbsoluteFill>
  );
};

type ShotProps = {cena: NarradoScene; index: number; projeto: string; video: string; kit: Kit; enquadramento: Enquadramentos};

const Shot: React.FC<ShotProps> = ({cena, index, projeto, video, kit, enquadramento}) => {
  if (cena.tipo === 'cartao') return <Card kit={kit} texto={cena.texto ?? ''} />;
  if (!cena.ativo) throw new Error(`A cena ${index + 1} (${cena.tipo}, ${cena.inicio} s) ainda não tem o ativo que ela mostra`);
  const quadro = enquadramento.cenas?.[String(index + 1)] ?? {};
  return <Footage projeto={projeto} video={video} ativo={cena.ativo} index={index} kit={kit} quadro={quadro} tom={enquadramento.tom} />;
};

const FadeIn: React.FC<{frames: number; children: React.ReactNode}> = ({frames, children}) => {
  const frame = useCurrentFrame();
  const opacity = frames > 0 ? interpolate(frame, [0, frames], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}) : 1;
  return <AbsoluteFill style={{opacity}}>{children}</AbsoluteFill>;
};

export const isFusao = (transicao: string) => transicao.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().startsWith('fus');

export const Narrado: React.FC<NarradoProps> = ({projeto, video, cenas = [], legenda = [], kit = DEFAULT_KIT, enquadramento = {}}) => {
  useKitFonts(kit, projeto);
  const {fps, durationInFrames} = useVideoConfig();
  const fade = isFusao(kit.movimento.transicao) ? Math.round((kit.movimento.entradaMs / 1000) * fps) : 0;
  return (
    <AbsoluteFill style={{background: kit.cores.fundo}}>
      {cenas.map((cena, index) => {
        const from = Math.round(cena.inicio * fps);
        const last = index === cenas.length - 1;
        const end = last ? Math.round(cena.fim * fps) : Math.min(durationInFrames, Math.round(cena.fim * fps) + fade);
        return (
          <Sequence key={`${cena.inicio}-${index}`} from={from} durationInFrames={Math.max(1, end - from)}>
            <FadeIn frames={index === 0 ? 0 : fade}>
              <Shot cena={cena} index={index} projeto={projeto} video={video} kit={kit} enquadramento={enquadramento} />
            </FadeIn>
          </Sequence>
        );
      })}
      <KitCaptions kit={kit} palavras={legenda} />
    </AbsoluteFill>
  );
};

import React, {useEffect, useState} from 'react';
import {AbsoluteFill, Easing, Img, cancelRender, continueRender, delayRender, interpolate, random, useCurrentFrame, useVideoConfig} from 'remotion';
import {Kit, scaleToFrame} from './kit';
import {fontStyle} from './marca';
import {countedParts} from './texto-narrado';

// The motion language of a Narrado Vídeo. Each shot carries a mood (`clima`) the Motion designer
// reads from the script, and the mood picks how the camera moves over the photo and how the shot
// arrives: a calm passage drifts and dissolves, tension pushes in slowly out of black, a revelation
// pulls back through a burst of light, an impact lands on a flash with a jolt. Every choice can be
// set on its own per shot, and a shot with none of these fields moves as it always did.

// How many frames the shot being drawn lasts. Inside a Sequence, useVideoConfig still answers the
// whole Vídeo's length, so every move timed on it crawled over the full 27 minutes instead of over
// the shot: each shot's Sequence states its own length here.
const DuracaoDoPlano = React.createContext<number | null>(null);

export const PlanoDe: React.FC<{frames: number; children: React.ReactNode}> = ({frames, children}) => (
  <DuracaoDoPlano.Provider value={frames}>{children}</DuracaoDoPlano.Provider>
);

export const useShotFrames = () => {
  const own = React.useContext(DuracaoDoPlano);
  const {durationInFrames} = useVideoConfig();
  return own ?? durationInFrames;
};

export type Clima = 'calmo' | 'tensao' | 'revelacao' | 'impacto';
export type Camera = 'deriva' | 'aproximar' | 'afastar' | 'panoramica' | 'parado' | 'tremor';
export type Entrada = 'corte' | 'fusao' | 'preto' | 'flash' | 'desfoque' | 'luz' | 'deslize';
export type EstiloDoCartao = 'titulo' | 'carimbo' | 'numero' | 'dossie';
export type Textura = {grao?: number; poeira?: boolean; tremulacao?: boolean};

export type Rotulo = {titulo: string; linha?: string};

export type Movimento = {
  clima?: Clima;
  rotulo?: Rotulo;
  destaque?: string[];
  camera?: Camera;
  entrada?: Entrada;
  cartao?: EstiloDoCartao;
  desenhar?: boolean;
};

const CLIMA: Record<Clima, {camera: Camera; entrada: Entrada}> = {
  calmo: {camera: 'deriva', entrada: 'fusao'},
  tensao: {camera: 'aproximar', entrada: 'preto'},
  revelacao: {camera: 'afastar', entrada: 'luz'},
  impacto: {camera: 'tremor', entrada: 'flash'},
};

const ENTRADAS: Entrada[] = ['corte', 'fusao', 'preto', 'flash', 'desfoque', 'luz', 'deslize'];
const CAMERAS: Camera[] = ['deriva', 'aproximar', 'afastar', 'panoramica', 'parado', 'tremor'];

// Frames of each arrival at 30 fps. A dissolve keeps the Kit's own length.
const ENTRADA_FRAMES: Record<Exclude<Entrada, 'corte' | 'fusao'>, number> = {preto: 12, flash: 9, desfoque: 12, luz: 18, deslize: 9};
// Arrivals that draw the new shot over the end of the previous one; the others meet it at the cut.
const OVERLAPPING: Entrada[] = ['fusao', 'desfoque', 'luz', 'deslize'];
const FLASH_OUT_FRAMES = 2;

export const entradaOf = (quadro: Movimento, fusaoDoKit: boolean): Entrada => {
  if (quadro.entrada && ENTRADAS.includes(quadro.entrada)) return quadro.entrada;
  if (quadro.clima && CLIMA[quadro.clima]) return CLIMA[quadro.clima].entrada;
  return fusaoDoKit ? 'fusao' : 'corte';
};

export const cameraOf = (quadro: Movimento): Camera | null => {
  if (quadro.camera && CAMERAS.includes(quadro.camera)) return quadro.camera;
  return quadro.clima && CLIMA[quadro.clima] ? CLIMA[quadro.clima].camera : null;
};

export const entradaFrames = (entrada: Entrada, fusaoFrames: number) => {
  if (entrada === 'corte') return 0;
  if (entrada === 'fusao') return fusaoFrames;
  return ENTRADA_FRAMES[entrada];
};

// How many frames the previous shot keeps playing under this arrival.
export const overlapOf = (entrada: Entrada, fusaoFrames: number) => (OVERLAPPING.includes(entrada) ? entradaFrames(entrada, fusaoFrames) : 0);

// An exponential easing stops a thousandth short of its end, so past the last frame the end itself is given.
const ramp = (frame: number, frames: number, from: number, to: number, easing = Easing.out(Easing.cubic)) =>
  frames > 0 && frame < frames ? interpolate(frame, [0, frames], [from, to], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing}) : to;

// The arrival of a shot, drawn over the first frames of its Sequence.
export const Chegada: React.FC<{entrada: Entrada; frames: number; index: number; kit: Kit; children: React.ReactNode}> = ({entrada, frames, index, kit, children}) => {
  const frame = useCurrentFrame();
  const {width} = useVideoConfig();
  if (entrada === 'corte' || frames <= 0) return <AbsoluteFill>{children}</AbsoluteFill>;
  if (entrada === 'fusao') return <AbsoluteFill style={{opacity: ramp(frame, frames, 0, 1, Easing.linear)}}>{children}</AbsoluteFill>;
  if (entrada === 'desfoque') {
    const blur = ramp(frame, frames, scaleToFrame(28, width, width), 0);
    return <AbsoluteFill style={{opacity: ramp(frame, frames, 0, 1), filter: blur > 0.1 ? `blur(${blur}px)` : undefined, transform: `scale(${ramp(frame, frames, 1.08, 1)})`}}>{children}</AbsoluteFill>;
  }
  if (entrada === 'deslize') {
    const side = index % 2 === 0 ? 1 : -1;
    const shift = ramp(frame, frames, 100 * side, 0, Easing.out(Easing.exp));
    const blur = Math.abs(shift) / 100 * scaleToFrame(24, width, width);
    return <AbsoluteFill style={{transform: `translateX(${shift}%)`, filter: blur > 0.1 ? `blur(${blur}px)` : undefined}}>{children}</AbsoluteFill>;
  }
  if (entrada === 'luz') {
    const glow = interpolate(frame, [0, frames * 0.35, frames], [0, 0.85, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
    const sweep = ramp(frame, frames, -20, 120, Easing.inOut(Easing.cubic));
    return (
      <AbsoluteFill>
        <AbsoluteFill style={{opacity: ramp(frame, frames * 0.6, 0, 1, Easing.linear)}}>{children}</AbsoluteFill>
        <AbsoluteFill style={{opacity: glow, mixBlendMode: 'screen', background: `radial-gradient(ellipse 60% 90% at ${sweep}% 50%, #FFF4E0 0%, ${kit.cores.destaque}AA 35%, #00000000 75%)`}} />
      </AbsoluteFill>
    );
  }
  if (entrada === 'preto') {
    return (
      <AbsoluteFill>
        {children}
        <AbsoluteFill style={{background: '#000000', opacity: ramp(frame, frames, 1, 0, Easing.in(Easing.quad))}} />
      </AbsoluteFill>
    );
  }
  const white = ramp(frame, frames, 1, 0, Easing.out(Easing.quad));
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{filter: white > 0.02 ? `brightness(${1 + white * 1.5})` : undefined}}>{children}</AbsoluteFill>
      <AbsoluteFill style={{background: '#FFFFFF', opacity: white}} />
    </AbsoluteFill>
  );
};

// The end of a shot that meets the next one at the cut: it fades to black before a shot that
// rises out of black, and burns to white in the last frames before a flash.
export const Saida: React.FC<{proxima: Entrada | null; frames: number; children: React.ReactNode}> = ({proxima, frames, children}) => {
  const frame = useCurrentFrame();
  const durationInFrames = useShotFrames();
  if (proxima !== 'preto' && proxima !== 'flash') return <AbsoluteFill>{children}</AbsoluteFill>;
  const length = proxima === 'preto' ? frames : FLASH_OUT_FRAMES;
  const amount = interpolate(frame, [durationInFrames - length, durationInFrames], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.quad)});
  return (
    <AbsoluteFill>
      {children}
      <AbsoluteFill style={{background: proxima === 'flash' ? '#FFFFFF' : '#000000', opacity: amount}} />
    </AbsoluteFill>
  );
};

// The closing of the Vídeo, over the picture and the captions: nothing is darkened before its first
// frame, and its last one is black. The scripts own its length (fim-do-render.mjs): 0 draws none.
export const Fechamento: React.FC<{frames: number}> = ({frames}) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  if (frames <= 0) return null;
  const last = durationInFrames - 1;
  return <AbsoluteFill style={{background: '#000000', opacity: interpolate(frame, [last - frames, last], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.quad)})}} />;
};

const CAMERA_ZOOM: Record<Exclude<Camera, 'deriva'>, number> = {aproximar: 0.16, afastar: 0.22, panoramica: 0.12, parado: 0.02, tremor: 0.1};
const PAN_SHIFT = 4;
const SHAKE_SECONDS = 0.6;
const SHAKE_PERCENT = 1.6;
const SHAKE_DEGREES = 0.6;

// The camera over a photo that fills the frame, for every camera but the old drift.
export const Camara: React.FC<{camera: Exclude<Camera, 'deriva'>; index: number; zoom?: number; children: React.ReactNode}> = ({camera, index, zoom, children}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const durationInFrames = useShotFrames();
  const amount = zoom ?? CAMERA_ZOOM[camera];
  const progress = interpolate(frame, [0, durationInFrames], [0, 1], {extrapolateRight: 'clamp', easing: Easing.inOut(Easing.sin)});
  let scale = 1 + amount * progress;
  let x = 0;
  let y = 0;
  let rotate = 0;
  if (camera === 'afastar') scale = 1 + amount * (1 - interpolate(frame, [0, durationInFrames], [0, 1], {extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic)}));
  if (camera === 'panoramica') {
    scale = 1 + amount;
    x = (index % 2 === 0 ? 1 : -1) * PAN_SHIFT * (progress * 2 - 1);
  }
  if (camera === 'parado') scale = 1 + amount * progress;
  if (camera === 'tremor') {
    scale = 1.04 + amount * progress;
    const decay = Math.max(0, 1 - frame / (SHAKE_SECONDS * fps));
    x = (random(`x-${index}-${frame}`) * 2 - 1) * SHAKE_PERCENT * decay;
    y = (random(`y-${index}-${frame}`) * 2 - 1) * SHAKE_PERCENT * decay;
    rotate = (random(`r-${index}-${frame}`) * 2 - 1) * SHAKE_DEGREES * decay;
  }
  return (
    <AbsoluteFill style={{overflow: 'hidden'}}>
      <AbsoluteFill style={{transform: `translate(${x}%, ${y}%) rotate(${rotate}deg) scale(${scale})`}}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};

// Tension darkens the edges of the frame and lets them breathe slowly.
export const Pulso: React.FC<{clima?: Clima; fundo: string}> = ({clima, fundo}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (clima !== 'tensao') return null;
  const breath = 0.55 + 0.25 * Math.sin((frame / fps) * Math.PI * 0.5);
  return <AbsoluteFill style={{background: `radial-gradient(ellipse at 50% 50%, ${fundo}00 45%, ${fundo}F0 100%)`, opacity: breath}} />;
};

const GRAIN_VARIANTS = 8;

// Film over the whole Vídeo: grain that changes every frame, a faint flicker of the light, and now
// and then a speck of dust or a scratch, as on an archive reel.
export const Pelicula: React.FC<{textura?: Textura}> = ({textura}) => {
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  if (!textura) return null;
  const grao = Math.min(1, Math.max(0, textura.grao ?? 0));
  const flicker = textura.tremulacao ? 0.015 + random(`flicker-${frame}`) * 0.035 : 0;
  const specks = textura.poeira
    ? Array.from({length: 3}, (_, n) => n).filter((n) => random(`speck-${frame}-${n}`) < 0.35).map((n) => ({
      x: random(`speck-x-${frame}-${n}`) * width,
      y: random(`speck-y-${frame}-${n}`) * height,
      r: 1 + random(`speck-r-${frame}-${n}`) * scaleToFrame(3, width, height),
      light: random(`speck-l-${frame}-${n}`) < 0.5,
    }))
    : [];
  const scratch = textura.poeira && random(`scratch-${frame}`) < 0.04 ? random(`scratch-x-${frame}`) * width : null;
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      {grao > 0 ? (
        <svg width={width} height={height} viewBox={`0 0 ${Math.round(width / 3)} ${Math.round(height / 3)}`} preserveAspectRatio="none" style={{position: 'absolute', inset: 0, opacity: grao * 0.22, mixBlendMode: 'overlay'}}>
          <filter id={`grao-${frame % GRAIN_VARIANTS}`}>
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} seed={frame % GRAIN_VARIANTS} />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width="100%" height="100%" filter={`url(#grao-${frame % GRAIN_VARIANTS})`} />
        </svg>
      ) : null}
      {flicker > 0 ? <AbsoluteFill style={{background: '#000000', opacity: flicker}} /> : null}
      {specks.length > 0 || scratch !== null ? (
        <svg width={width} height={height} style={{position: 'absolute', inset: 0, opacity: 0.55}}>
          {specks.map(({x, y, r, light}, n) => <circle key={n} cx={x} cy={y} r={r} fill={light ? '#F2EFE6' : '#111111'} />)}
          {scratch !== null ? <line x1={scratch} y1={0} x2={scratch + width * 0.004} y2={height} stroke="#F2EFE6" strokeWidth={1.2} opacity={0.6} /> : null}
        </svg>
      ) : null}
    </AbsoluteFill>
  );
};

// A number in a card's text, written as the script writes it: "50,9 TBq", "1.300 pessoas", "19 g".
const COUNT_SECONDS = 1.4;


const TYPE_CHARACTERS_PER_SECOND = 30;

// The cards that are more than a title: a date stamped on the file, a number that counts up to its
// value, a line typed out as in a report. The stamp and the counter draw their text at the Kit's
// title size, as a title card does, so the brand check holds them to the same type.
export const CartaoAnimado: React.FC<{kit: Kit; texto: string; estilo: Exclude<EstiloDoCartao, 'titulo'>; titleSize: number; titleColor: string}> = ({kit, texto, estilo, titleSize, titleColor}) => {
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const durationInFrames = useShotFrames();
  const px = (size: number) => scaleToFrame(size, width, height);
  if (estilo === 'carimbo') {
    const landing = ramp(frame, 7, 0, 1, Easing.in(Easing.quad));
    const jolt = frame >= 7 && frame < 11 ? (random(`stamp-${frame}`) * 2 - 1) * px(4) : 0;
    return (
      <div style={{
        ...fontStyle(kit.tipografia.titulo), fontSize: titleSize, color: kit.cores.destaque, textTransform: 'uppercase', letterSpacing: '0.08em', lineHeight: 1.1, whiteSpace: 'pre-line',
        border: `${px(8)}px solid ${kit.cores.destaque}`, padding: `${px(18)}px ${px(36)}px`, textAlign: 'center', maxWidth: '75%',
        opacity: landing, transform: `translate(${jolt}px, ${jolt / 2}px) rotate(-6deg) scale(${2.2 - 1.2 * landing})`,
        mixBlendMode: 'screen',
      }}
      >
        {texto}
      </div>
    );
  }
  if (estilo === 'numero') {
    const counting = ramp(frame, Math.min(COUNT_SECONDS * fps, durationInFrames * 0.5), 0, 1, Easing.out(Easing.cubic));
    return (
      <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: px(28), maxWidth: '80%'}}>
        <div style={{...fontStyle(kit.tipografia.titulo), fontSize: titleSize, color: titleColor, lineHeight: 1.1, textAlign: 'center', whiteSpace: 'pre-line'}}>
          {(() => {
            // The figure counts up inside the room its final value takes, so the card keeps its
            // lines while the number grows.
            const [antes, numero, depois] = countedParts(texto, counting);
            const [, final] = countedParts(texto, 1);
            return (
              <>
                {antes}
                <span style={{display: 'inline-grid', fontVariantNumeric: 'tabular-nums'}}>
                  <span aria-hidden style={{gridArea: '1 / 1', visibility: 'hidden'}}>{final}</span>
                  <span style={{gridArea: '1 / 1', justifySelf: 'center'}}>{numero}</span>
                </span>
                {depois}
              </>
            );
          })()}
        </div>
        <div style={{width: px(160) + px(260) * counting, height: px(14), background: kit.cores.destaque}} />
      </div>
    );
  }
  const characters = [...texto];
  const typed = Math.min(characters.length, Math.floor((frame / fps) * TYPE_CHARACTERS_PER_SECOND));
  const caret = typed < characters.length || Math.floor(frame / (fps / 2)) % 2 === 0;
  return (
    <div style={{display: 'flex', gap: px(32), alignItems: 'stretch', maxWidth: '78%'}}>
      <div style={{width: px(10), background: kit.cores.destaque, transform: `scaleY(${ramp(frame, 10, 0, 1)})`, transformOrigin: 'top'}} />
      <div style={{...fontStyle(kit.tipografia.texto), fontSize: titleSize * 0.62, color: titleColor, lineHeight: 1.3, textAlign: 'left', whiteSpace: 'pre-line'}}>
        {characters.slice(0, typed).join('')}
        <span style={{opacity: caret ? 1 : 0, color: kit.cores.destaque}}>▌</span>
      </div>
    </div>
  );
};

const DRAWN_SHAPES = 'path, line, polyline, polygon, circle, ellipse, rect';
const DRAW_SHARE = 0.65;
const FILL_SHARE = 0.2;

export const drawnSvg = (svgText: string, progress: number) => {
  const document = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const shapes = [...document.querySelectorAll(DRAWN_SHAPES)];
  const step = shapes.length > 0 ? DRAW_SHARE / shapes.length : 0;
  shapes.forEach((shape, n) => {
    const own = Math.min(1, Math.max(0, (progress - n * step * 0.7) / (step * 1.6)));
    shape.setAttribute('pathLength', '1');
    shape.setAttribute('stroke-dasharray', '1');
    shape.setAttribute('stroke-dashoffset', String(1 - own));
    const filled = Math.min(1, Math.max(0, (progress - DRAW_SHARE) / FILL_SHARE));
    const original = shape.getAttribute('fill-opacity');
    shape.setAttribute('fill-opacity', String(filled * (original === null ? 1 : Number(original))));
  });
  return new XMLSerializer().serializeToString(document);
};

// A vector diagram drawn line by line, then filled: the studio's own clean drawing in place of a
// small scan stretched over the frame.
export const DesenhoVetorial: React.FC<{src: string; fundo: string}> = ({src, fundo}) => {
  const frame = useCurrentFrame();
  const durationInFrames = useShotFrames();
  const [svg, setSvg] = useState<string | null>(null);
  const [handle] = useState(() => delayRender(`Lendo o desenho ${src}`));
  useEffect(() => {
    fetch(src)
      .then((response) => {
        if (!response.ok) throw new Error(`Desenho não encontrado: ${src}`);
        return response.text();
      })
      .then((text) => {
        setSvg(text);
        continueRender(handle);
      })
      .catch((error) => cancelRender(error));
  }, [src, handle]);
  if (!svg) return null;
  const progress = interpolate(frame, [0, durationInFrames * 0.85], [0, 1], {extrapolateRight: 'clamp', easing: Easing.inOut(Easing.quad)});
  const drawn = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawnSvg(svg, progress))}`;
  const scale = 1 + 0.05 * interpolate(frame, [0, durationInFrames], [0, 1]);
  return (
    <AbsoluteFill style={{background: fundo, justifyContent: 'center', alignItems: 'center'}}>
      <Img src={drawn} style={{width: '86%', height: '86%', objectFit: 'contain', transform: `scale(${scale})`}} />
    </AbsoluteFill>
  );
};

const WORD_STAGGER_FRAMES = 3;
const WORD_RISE_FRAMES = 14;

const fold = (word: string) => word.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

// A title as a film's titles enter: each word rises out of its own mask, sharpening as it lands,
// one after the other; the letters close in slowly while it holds; a word she marks as the key
// one is painted in the accent, with a highlight that sweeps under it once the line is in.
const TITLE_TRACKING_EM = 0.04;

export const TituloAnimado: React.FC<{kit: Kit; texto: string; fontSize: number; color: string; destaque?: string[]; lineHeight: number}> = ({kit, texto, fontSize, color, destaque = [], lineHeight}) => {
  const frame = useCurrentFrame();
  const durationInFrames = useShotFrames();
  const {width, height} = useVideoConfig();
  const px = (size: number) => scaleToFrame(size, width, height);
  // Each line of the card keeps its own line; the words still enter one after the other.
  const lines = texto.split(/\r?\n/).map((line) => line.split(/\s+/).filter(Boolean)).filter((line) => line.length > 0);
  const words = lines.flat();
  const keys = new Set(destaque.map(fold));
  const landed = words.length * WORD_STAGGER_FRAMES + WORD_RISE_FRAMES;
  // The words tighten over the shot, but the title is laid out once at its widest tracking: each
  // word keeps the room it takes at TITLE_TRACKING_EM, so no line breaks anew halfway through.
  const tracking = interpolate(frame, [0, durationInFrames], [TITLE_TRACKING_EM, 0.0], {extrapolateRight: 'clamp'});
  const bar = ramp(frame - landed + 6, 16, 0, 1, Easing.out(Easing.exp));
  return (
    <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: px(28), maxWidth: '80%'}}>
      <div style={{...fontStyle(kit.tipografia.titulo), fontSize, color, lineHeight, textAlign: 'center', letterSpacing: `${TITLE_TRACKING_EM}em`}}>
        {lines.map((line, row) => (
          <div key={row}>
            {line.map((word, column) => {
          const n = lines.slice(0, row).reduce((sum, previous) => sum + previous.length, 0) + column;
          const local = frame - n * WORD_STAGGER_FRAMES;
          const rise = ramp(local, WORD_RISE_FRAMES, 1, 0, Easing.out(Easing.exp));
          const key = keys.has(fold(word));
          const sweep = key ? ramp(frame - landed, 12, 0, 1, Easing.inOut(Easing.cubic)) : 0;
          return (
            <React.Fragment key={n}>
            {column > 0 ? ' ' : null}
            <span style={{display: 'inline-grid', overflow: 'hidden', verticalAlign: 'top', padding: `0.04em ${px(6)}px 0.18em`, margin: `-0.04em ${-px(6)}px -0.18em`}}>
              <span aria-hidden style={{gridArea: '1 / 1', visibility: 'hidden'}}>{word}</span>
              <span style={{
                gridArea: '1 / 1', justifySelf: 'center', letterSpacing: `${tracking}em`,
                display: 'inline-block', transform: `translateY(${rise * 100}%)`, opacity: 1 - rise, filter: rise > 0.02 ? `blur(${rise * px(10)}px)` : undefined,
                color: key ? kit.cores.destaque : color,
                backgroundImage: key ? `linear-gradient(${kit.cores.destaque}33, ${kit.cores.destaque}33)` : undefined,
                backgroundRepeat: 'no-repeat', backgroundPosition: '0 88%', backgroundSize: `${sweep * 100}% 28%`,
              }}
              >
                {word}
              </span>
            </span>
            </React.Fragment>
          );
            })}
          </div>
        ))}
      </div>
      <div style={{width: px(160), height: px(14), background: kit.cores.destaque, transform: `scaleX(${bar})`, transformOrigin: 'left'}} />
    </div>
  );
};

const LABEL_IN_FRAMES = 16;
const LABEL_OUT_FRAMES = 12;
const LABEL_TYPE_PER_SECOND = 24;

// In a vertical frame the apps draw their own buttons over the top 13%: the label sits under them,
// and its line is drawn at the Kit's body size, since a phone shows the frame small.
export const LABEL_TOP_SHARE = {horizontal: 0.08, vertical: 0.15};
const LABEL_LINE_SIZE = 32;

// A documentary label over a photo: a place and a date, in the top left corner, clear of the
// captions. A bar wipes in, the title slides out from behind it, the line under it is typed, and
// all of it leaves before the shot ends.
export const RotuloDeLugar: React.FC<{kit: Kit; rotulo: Rotulo}> = ({kit, rotulo}) => {
  const frame = useCurrentFrame();
  const durationInFrames = useShotFrames();
  const {fps, width, height} = useVideoConfig();
  const px = (size: number) => scaleToFrame(size, width, height);
  const bar = ramp(frame - 4, 10, 0, 1, Easing.out(Easing.exp));
  const slide = ramp(frame - 8, LABEL_IN_FRAMES, 1, 0, Easing.out(Easing.exp));
  const linha = rotulo.linha ?? '';
  const typed = Math.max(0, Math.floor(((frame - 8 - LABEL_IN_FRAMES) / fps) * LABEL_TYPE_PER_SECOND));
  const leaving = interpolate(frame, [durationInFrames - LABEL_OUT_FRAMES - 6, durationInFrames - 6], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const vertical = height > width;
  const top = height * (vertical ? LABEL_TOP_SHARE.vertical : LABEL_TOP_SHARE.horizontal);
  const lineSize = vertical ? Math.max(LABEL_LINE_SIZE, kit.tipografia.escala.corpo) : LABEL_LINE_SIZE;
  return (
    <div style={{position: 'absolute', left: width * 0.06, top, display: 'flex', gap: px(18), opacity: leaving}}>
      <div style={{width: px(8), background: kit.cores.destaque, transform: `scaleY(${bar})`, transformOrigin: 'top'}} />
      <div style={{display: 'flex', flexDirection: 'column', gap: px(6), overflow: 'hidden'}}>
        <div style={{...fontStyle(kit.tipografia.titulo), fontSize: px(54), color: '#FFFFFF', textTransform: 'uppercase', letterSpacing: '0.06em', transform: `translateX(${-slide * 110}%)`, textShadow: `0 ${px(2)}px ${px(12)}px #000000AA`}}>
          {rotulo.titulo}
        </div>
        {linha ? (
          <div style={{...fontStyle(kit.tipografia.texto), fontSize: px(lineSize), color: '#E8E4DA', letterSpacing: '0.04em', textShadow: `0 ${px(2)}px ${px(10)}px #000000AA`, minHeight: px(40)}}>
            {[...linha].slice(0, typed).join('')}
          </div>
        ) : null}
      </div>
    </div>
  );
};

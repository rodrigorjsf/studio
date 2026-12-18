import React from 'react';
import {Img} from 'remotion';
import {ThumbnailStyle} from './kit';

export const THUMBNAIL_SIZE = {width: 1280, height: 720};

export type Detail = {x: number; y: number};
export type Size = {width: number; height: number};
export type Zone = {x: number; y: number; largura: number; altura: number};
export type Placement = 'bottom' | 'top';

export type SceneProps = {
  style: ThumbnailStyle;
  art: string;
  artSize: Size;
  detail: Detail | null;
};

const SCRIM_STRONG = 'd6';
const SCRIM_SOFT = '99';
const SCRIM_NONE = '00';
const MAP_VEIL = '4d';
const CARD_SHADOW = 'cc';
const CARD_CENTER = {x: 0.68, y: 0.5};
const CARD_SPACE = {width: 0.56, height: 0.86};
const CARD_BORDER = 8;
const CARD_SHADOW_BLUR = 40;
const CARD_SHADOW_SPREAD = 8;
const BACKDROP_BLUR = 24;
const BACKDROP_BRIGHTNESS = 0.45;
const BACKDROP_SCALE = 1.12;
const BEFORE_BRIGHTNESS = 0.8;
const DIVIDER_WIDTH = 12;
const BADGE_RADIUS = 40;
const BADGE_STROKE = 6;
const ARROW = '-12,-20 -12,20 20,0';
const RING_RADIUS = 64;
const RING_STROKE = 10;
const RING_OUTLINE = 16;
const DOT_RADIUS = 14;

export const DETAIL_LAYOUTS = ['documento', 'mapa'];

export const placementOf = (layout: string): Placement => (layout === 'objeto-gigante' ? 'top' : 'bottom');

export const textZoneOf = (layout: string, style: ThumbnailStyle): Zone => {
  const area = style.areaEscura;
  return placementOf(layout) === 'top' ? {...area, y: 1 - area.y - area.altura} : area;
};

const FullArt: React.FC<{art: string}> = ({art}) => (
  <Img src={art} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
);

const Scrim: React.FC<{layout: string; style: ThumbnailStyle}> = ({layout, style}) => {
  const zone = textZoneOf(layout, style);
  const {escuro} = style.cores;
  const corner = placementOf(layout) === 'top' ? '0%' : '100%';
  return (
    <div
      style={{
        position: 'absolute',
        left: `${zone.x * 100}%`,
        top: `${zone.y * 100}%`,
        width: `${zone.largura * 100}%`,
        height: `${zone.altura * 100}%`,
        background: `radial-gradient(ellipse 100% 100% at 0% ${corner}, ${escuro}${SCRIM_STRONG} 0%, ${escuro}${SCRIM_SOFT} 45%, ${escuro}${SCRIM_NONE} 100%)`,
      }}
    />
  );
};

const Ring: React.FC<{x: number; y: number; style: ThumbnailStyle; withDot?: boolean}> = ({x, y, style, withDot = false}) => (
  <svg width={1} height={1} style={{position: 'absolute', left: x, top: y, overflow: 'visible'}}>
    <circle r={RING_RADIUS} fill="none" stroke={style.cores.escuro} strokeWidth={RING_OUTLINE} />
    <circle r={RING_RADIUS} fill="none" stroke={style.cores.destaque} strokeWidth={RING_STROKE} />
    {withDot ? <circle r={DOT_RADIUS} fill={style.cores.destaque} /> : null}
  </svg>
);

const Collage: React.FC<SceneProps> = ({style, art}) => (
  <>
    <FullArt art={art} />
    <Scrim layout="colagem" style={style} />
  </>
);

const GiantObject: React.FC<SceneProps> = ({style, art}) => (
  <>
    <FullArt art={art} />
    <Scrim layout="objeto-gigante" style={style} />
  </>
);

const BeforeAfter: React.FC<SceneProps> = ({style, art}) => {
  const {destaque, escuro} = style.cores;
  const middle = {x: THUMBNAIL_SIZE.width / 2, y: THUMBNAIL_SIZE.height / 2};
  return (
    <>
      <FullArt art={art} />
      <div style={{position: 'absolute', left: 0, top: 0, width: '50%', height: '100%', overflow: 'hidden', filter: `grayscale(1) brightness(${BEFORE_BRIGHTNESS})`}}>
        <Img src={art} style={{width: THUMBNAIL_SIZE.width, height: THUMBNAIL_SIZE.height, maxWidth: 'none', objectFit: 'cover'}} />
      </div>
      <Scrim layout="antes-e-depois" style={style} />
      <div style={{position: 'absolute', left: middle.x - DIVIDER_WIDTH / 2, top: 0, width: DIVIDER_WIDTH, height: '100%', background: destaque}} />
      <svg width={1} height={1} style={{position: 'absolute', left: middle.x, top: middle.y, overflow: 'visible'}}>
        <circle r={BADGE_RADIUS} fill={destaque} stroke={escuro} strokeWidth={BADGE_STROKE} />
        <polygon points={ARROW} fill={escuro} />
      </svg>
    </>
  );
};

const DocumentCircled: React.FC<SceneProps> = ({style, art, artSize, detail}) => {
  const {width, height} = THUMBNAIL_SIZE;
  const scale = Math.min((CARD_SPACE.width * width) / artSize.width, (CARD_SPACE.height * height) / artSize.height);
  const card = {width: artSize.width * scale, height: artSize.height * scale};
  const {claro, escuro} = style.cores;
  return (
    <>
      <Img
        src={art}
        style={{width: '100%', height: '100%', objectFit: 'cover', filter: `blur(${BACKDROP_BLUR}px) brightness(${BACKDROP_BRIGHTNESS})`, transform: `scale(${BACKDROP_SCALE})`}}
      />
      <Scrim layout="documento" style={style} />
      <div
        style={{
          position: 'absolute',
          left: CARD_CENTER.x * width - card.width / 2 - CARD_BORDER,
          top: CARD_CENTER.y * height - card.height / 2 - CARD_BORDER,
          width: card.width,
          height: card.height,
          border: `${CARD_BORDER}px solid ${claro}`,
          boxShadow: `0 0 ${CARD_SHADOW_BLUR}px ${CARD_SHADOW_SPREAD}px ${escuro}${CARD_SHADOW}`,
          transform: `rotate(${style.inclinacao}deg)`,
        }}
      >
        <Img src={art} style={{width: card.width, height: card.height, display: 'block'}} />
        {detail ? <Ring x={detail.x * card.width} y={detail.y * card.height} style={style} /> : null}
      </div>
    </>
  );
};

const MapMarked: React.FC<SceneProps> = ({style, art, detail}) => (
  <>
    <FullArt art={art} />
    <div style={{position: 'absolute', inset: 0, background: `${style.cores.escuro}${MAP_VEIL}`}} />
    <Scrim layout="mapa" style={style} />
    {detail ? <Ring x={detail.x * THUMBNAIL_SIZE.width} y={detail.y * THUMBNAIL_SIZE.height} style={style} withDot /> : null}
  </>
);

export const SCENES: Record<string, React.FC<SceneProps>> = {
  colagem: Collage,
  'objeto-gigante': GiantObject,
  'antes-e-depois': BeforeAfter,
  documento: DocumentCircled,
  mapa: MapMarked,
};

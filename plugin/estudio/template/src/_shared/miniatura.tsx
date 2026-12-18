import React, {useEffect, useState} from 'react';
import {AbsoluteFill, cancelRender, continueRender, delayRender, Img, staticFile, CalculateMetadataFunction} from 'remotion';
import {DEFAULT_KIT, Font, KitProps, ThumbnailStyle, loadKit, projectFile} from './kit';

export const THUMBNAIL_SIZE = {width: 1280, height: 720};
export const THUMBNAIL_FPS = 30;
export const THUMBNAIL_DOES_NOT_FIT = 'text-does-not-fit';

const FIRST_LINE_SIZE = 118;
const SECOND_LINE_SIZE = 132;
const OUTLINE_WIDTH = 10;
const LINE_GAP = 8;
const SAFE_MARGIN = 14;
const ANCHOR_INSET = 10;
const SCRIM_STRONG = 'd6';
const SCRIM_SOFT = '99';
const SCRIM_NONE = '00';

export type MiniaturaProps = KitProps & {
  video: string;
  arte: string;
  layout: string;
  linhas: string[];
};

type Ink = {
  advance: number;
  left: number;
  right: number;
  ascent: number;
  descent: number;
  fontAscent: number;
  fontDescent: number;
};

type Rect = {x0: number; y0: number; x1: number; y1: number};

type Drawing = {
  anchor: {x: number; y: number};
  box: Rect;
  firstBaseline: number;
  secondBaseline: number;
  textX: number;
};

export const calculateMiniaturaMetadata: CalculateMetadataFunction<MiniaturaProps> = async ({props, abortSignal}) => {
  const kit = await loadKit(props.projeto, abortSignal, props.video);
  return {...THUMBNAIL_SIZE, props: {...props, kit}};
};

const fontFamilyOf = (font: Font) => `"${font.familia}", system-ui, sans-serif`;

const loadFont = async (font: Font, projeto: string) => {
  if (projeto && font.arquivo) {
    const face = new FontFace(font.familia, `url("${projectFile(projeto, font.arquivo)}")`, {weight: String(font.peso)});
    document.fonts.add(await face.load());
  }
  await document.fonts.load(`${font.peso} 100px ${fontFamilyOf(font)}`);
};

const measure = (context: CanvasRenderingContext2D, text: string, font: Font, size: number): Ink => {
  context.font = `${font.peso} ${size}px ${fontFamilyOf(font)}`;
  const metrics = context.measureText(text);
  return {
    advance: metrics.width,
    left: metrics.actualBoundingBoxLeft,
    right: metrics.actualBoundingBoxRight,
    ascent: metrics.actualBoundingBoxAscent,
    descent: metrics.actualBoundingBoxDescent,
    fontAscent: metrics.fontBoundingBoxAscent,
    fontDescent: metrics.fontBoundingBoxDescent,
  };
};

const rotated = (rect: Rect, anchor: {x: number; y: number}, degrees: number) => {
  const angle = (degrees * Math.PI) / 180;
  return [[rect.x0, rect.y0], [rect.x1, rect.y0], [rect.x0, rect.y1], [rect.x1, rect.y1]].map(([x, y]) => ({
    x: anchor.x + x * Math.cos(angle) - y * Math.sin(angle),
    y: anchor.y + x * Math.sin(angle) + y * Math.cos(angle),
  }));
};

const overflowOf = (rects: Rect[], drawing: Drawing, style: ThumbnailStyle) => {
  const margin = style.moldura + SAFE_MARGIN;
  const corners = rects.flatMap((rect) => rotated(rect, drawing.anchor, style.inclinacao));
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  return [
    ['left', margin - Math.min(...xs)],
    ['right', Math.max(...xs) - (THUMBNAIL_SIZE.width - margin)],
    ['top', margin - Math.min(...ys)],
    ['bottom', Math.max(...ys) - (THUMBNAIL_SIZE.height - margin)],
  ].filter(([, past]) => (past as number) > 0) as [string, number][];
};

const collageDrawing = (lines: string[], style: ThumbnailStyle): Drawing => {
  const context = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
  const first = measure(context, lines[0], style.fonte, FIRST_LINE_SIZE);
  const second = measure(context, lines[1], style.fonte, SECOND_LINE_SIZE);
  const {margemX, margemY} = style.caixa;
  const boxHeight = second.fontAscent + second.fontDescent + 2 * margemY;
  const box: Rect = {x0: 0, y0: -boxHeight, x1: second.advance + 2 * margemX, y1: 0};
  const firstBaseline = -(boxHeight + LINE_GAP + first.fontDescent);
  const secondBaseline = -(margemY + second.fontDescent);
  const outline = OUTLINE_WIDTH / 2;
  const firstInk: Rect = {
    x0: margemX - first.left - outline,
    y0: firstBaseline - first.ascent - outline,
    x1: margemX + first.right + outline,
    y1: firstBaseline + first.descent + outline,
  };
  const secondInk: Rect = {
    x0: margemX - second.left, y0: secondBaseline - second.ascent, x1: margemX + second.right, y1: secondBaseline + second.descent,
  };
  const area = style.areaEscura;
  const margin = style.moldura + SAFE_MARGIN;
  const anchor = {
    x: area.x * THUMBNAIL_SIZE.width + margin + ANCHOR_INSET,
    y: (area.y + area.altura) * THUMBNAIL_SIZE.height - margin - ANCHOR_INSET,
  };
  const drawing = {anchor, box, firstBaseline, secondBaseline, textX: margemX};
  const overflow = overflowOf([box, firstInk, secondInk], drawing, style);
  if (overflow.length > 0) {
    const where = overflow.map(([side, past]) => `${Math.ceil(past)} px past the ${side}`).join(', ');
    throw new Error(`${THUMBNAIL_DOES_NOT_FIT}: the phrase "${lines.join(' ')}" reaches ${where} of the safe area (${margin} px from each edge of the frame)`);
  }
  return drawing;
};

export const Miniatura: React.FC<MiniaturaProps> = ({projeto, video, arte, linhas, kit = DEFAULT_KIT}) => {
  const style = kit.canal?.miniatura;
  const [waiting] = useState(() => delayRender('Drawing the thumbnail text'));
  const [drawing, setDrawing] = useState<Drawing | null>(null);

  useEffect(() => {
    if (!style) {
      cancelRender(new Error('no-thumbnail-style: the Kit has no canal.miniatura'));
      return;
    }
    loadFont(style.fonte, projeto)
      .then(() => setDrawing(collageDrawing(linhas, style)))
      .catch((error) => cancelRender(error));
  }, [style, projeto, linhas]);

  useEffect(() => {
    if (drawing) continueRender(waiting);
  }, [drawing, waiting]);

  if (!style) return null;
  const {cores, areaEscura, moldura, caixa} = style;
  const family = fontFamilyOf(style.fonte);
  return (
    <AbsoluteFill>
      <Img src={staticFile(`${projeto}/videos/${video}/${arte}`)} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
      <div
        style={{
          position: 'absolute',
          left: `${areaEscura.x * 100}%`,
          top: `${areaEscura.y * 100}%`,
          width: `${areaEscura.largura * 100}%`,
          height: `${areaEscura.altura * 100}%`,
          background: `radial-gradient(ellipse farthest-corner at 0% 100%, ${cores.escuro}${SCRIM_STRONG} 0%, ${cores.escuro}${SCRIM_SOFT} 45%, ${cores.escuro}${SCRIM_NONE} 100%)`,
        }}
      />
      {drawing ? (
        <svg width={THUMBNAIL_SIZE.width} height={THUMBNAIL_SIZE.height} style={{position: 'absolute', left: 0, top: 0}}>
          <g transform={`translate(${drawing.anchor.x} ${drawing.anchor.y}) rotate(${style.inclinacao})`}>
            <rect x={drawing.box.x0} y={drawing.box.y0} width={drawing.box.x1 - drawing.box.x0} height={drawing.box.y1 - drawing.box.y0} fill={cores.destaque} />
            <text x={caixa.margemX} y={drawing.secondBaseline} fontFamily={family} fontWeight={style.fonte.peso} fontSize={SECOND_LINE_SIZE} fill={cores.escuro}>
              {linhas[1]}
            </text>
            <text
              x={caixa.margemX}
              y={drawing.firstBaseline}
              fontFamily={family}
              fontWeight={style.fonte.peso}
              fontSize={FIRST_LINE_SIZE}
              fill={cores.claro}
              stroke={cores.escuro}
              strokeWidth={OUTLINE_WIDTH}
              strokeLinejoin="round"
              paintOrder="stroke"
            >
              {linhas[0]}
            </text>
          </g>
        </svg>
      ) : null}
      <div style={{position: 'absolute', inset: 0, boxSizing: 'border-box', border: `${moldura}px solid ${cores.destaque}`}} />
    </AbsoluteFill>
  );
};

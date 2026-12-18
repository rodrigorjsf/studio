import React, {useEffect, useState} from 'react';
import {AbsoluteFill, cancelRender, continueRender, delayRender, staticFile, CalculateMetadataFunction} from 'remotion';
import {DEFAULT_KIT, Font, KitProps, ThumbnailStyle, loadKit, projectFile} from './kit';
import {DETAIL_LAYOUTS, Detail, Placement, SCENES, Size, THUMBNAIL_SIZE, Zone, placementOf, textZoneOf} from './miniatura-layouts';

export {THUMBNAIL_SIZE};
export const THUMBNAIL_FPS = 30;
export const THUMBNAIL_DOES_NOT_FIT = 'text-does-not-fit';

const FIRST_LINE_SIZE = 118;
const SECOND_LINE_SIZE = 132;
const OUTLINE_WIDTH = 10;
const LINE_GAP = 8;
const SAFE_MARGIN = 14;
const ANCHOR_INSET = 10;

export type MiniaturaProps = KitProps & {
  video: string;
  arte: string;
  layout: string;
  linhas: string[];
  detalhe?: Detail;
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
};

type Ready = {drawing: Drawing; artSize: Size};

export const calculateMiniaturaMetadata: CalculateMetadataFunction<MiniaturaProps> = async ({props, abortSignal}) => {
  const kit = await loadKit(props.projeto, abortSignal, props.video);
  return {...THUMBNAIL_SIZE, props: {...props, kit}};
};

const artSizeOf = (source: string) => new Promise<Size>((resolve, reject) => {
  const image = new window.Image();
  image.onload = () => resolve({width: image.naturalWidth, height: image.naturalHeight});
  image.onerror = () => reject(new Error(`the art ${source} could not be read`));
  image.src = source;
});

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

const phraseDrawing = (lines: string[], style: ThumbnailStyle, placement: Placement, zone: Zone): Drawing => {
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
  const margin = style.moldura + SAFE_MARGIN;
  const rects = [box, firstInk, secondInk];
  const highest = Math.min(...rects.flatMap((rect) => rotated(rect, {x: 0, y: 0}, style.inclinacao)).map((corner) => corner.y));
  const anchor = {
    x: zone.x * THUMBNAIL_SIZE.width + margin + ANCHOR_INSET,
    y: placement === 'top'
      ? zone.y * THUMBNAIL_SIZE.height + margin + ANCHOR_INSET - highest
      : (zone.y + zone.altura) * THUMBNAIL_SIZE.height - margin - ANCHOR_INSET,
  };
  const drawing = {anchor, box, firstBaseline, secondBaseline};
  const overflow = overflowOf(rects, drawing, style);
  if (overflow.length > 0) {
    const where = overflow.map(([side, past]) => `${Math.ceil(past)} px past the ${side}`).join(', ');
    throw new Error(`${THUMBNAIL_DOES_NOT_FIT}: the phrase "${lines.join(' ')}" reaches ${where} of the safe area (${margin} px from each edge of the frame)`);
  }
  return drawing;
};

export const Miniatura: React.FC<MiniaturaProps> = ({projeto, video, arte, layout, linhas, detalhe, kit = DEFAULT_KIT}) => {
  const style = kit.canal?.miniatura;
  const [waiting] = useState(() => delayRender('Drawing the thumbnail'));
  const [ready, setReady] = useState<Ready | null>(null);
  const art = staticFile(video ? `${projeto}/videos/${video}/${arte}` : `${projeto}/${arte}`);

  useEffect(() => {
    if (!style) {
      cancelRender(new Error('no-thumbnail-style: the Kit has no canal.miniatura'));
      return;
    }
    if (!Object.hasOwn(SCENES, layout)) {
      cancelRender(new Error(`unknown-layout: the template draws no layout named "${layout}"`));
      return;
    }
    if (DETAIL_LAYOUTS.includes(layout) && !detalhe) {
      cancelRender(new Error(`no-detail: the layout "${layout}" circles a detail, and the request names none`));
      return;
    }
    Promise.all([loadFont(style.fonte, projeto), artSizeOf(art)])
      .then(([, artSize]) => setReady({artSize, drawing: phraseDrawing(linhas, style, placementOf(layout), textZoneOf(layout, style))}))
      .catch((error) => cancelRender(error));
  }, [style, projeto, linhas, layout, detalhe, art]);

  useEffect(() => {
    if (ready) continueRender(waiting);
  }, [ready, waiting]);

  if (!style || !Object.hasOwn(SCENES, layout)) return null;
  const Scene = SCENES[layout];
  const {cores, moldura, caixa} = style;
  const family = fontFamilyOf(style.fonte);
  const drawing = ready?.drawing;
  return (
    <AbsoluteFill>
      {ready ? <Scene style={style} art={art} artSize={ready.artSize} detail={detalhe ?? null} /> : null}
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

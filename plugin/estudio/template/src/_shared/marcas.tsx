import React from 'react';
import {Easing, interpolate, random, useCurrentFrame, useVideoConfig} from 'remotion';
import {Gatilho, useQuadroDaDeixa} from './deixas';
import {Kit, contrastRatio, scaleToFrame} from './kit';
import {fontStyle} from './marca';

// Marks a hand draws over a picture as the narration names what is in it: a circle around the thing,
// an arrow to it, a line along a height, a strike over what no longer serves, a highlighter over a
// written line, a word beside it. Each
// lands on its own word and stays on its point of the picture while the camera moves.

type Ponto = [number, number];
type Base = {gatilho?: Gatilho};
export type Marca = Base & (
  | {tipo: 'circulo'; em: Ponto; raio: number | Ponto}
  | {tipo: 'seta' | 'linha' | 'risco'; de: Ponto; ate: Ponto}
  | {tipo: 'grifo'; de: Ponto; ate: Ponto; grossura?: number}
  | {tipo: 'texto'; em: Ponto; texto: string}
);
// A point of the frame in percent, as pixels where that point of the picture stands now.
export type NoQuadro = (ponto: Ponto, preso?: Ponto) => Ponto;

const STROKE = 9;
const HALO = 7;
const HALO_ALPHA = 0.45;
const DRAW_FRAMES = {circulo: 15, seta: 12, linha: 14, risco: 8, grifo: 16};
const HIGHLIGHTER = '#FFE14D';
// In percent of the height of what it is drawn on.
export const HIGHLIGHT_WIDTH = 5;
const TEXT_FRAMES = 9;
const TEXT_SIZE = 58;
const TEXT_LETTER = 0.55;
const TEXT_MARGIN = 0.03;
const WOBBLE = 0.05;
const HEAD_LENGTH = 34;
const HEAD_OPENING = 0.5;

const drawn = (frame: number, start: number, frames: number) => interpolate(frame, [start, start + frames], [0, 1], {
  extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic),
});

const point = ([x, y]: Ponto) => `${x.toFixed(1)} ${y.toFixed(1)}`;

// A circle a hand draws: a little open, a little uneven, closing past where it started.
const circlePath = ([x, y]: Ponto, [rx, ry]: Ponto, seed: string) => {
  const turns = 1.06;
  const steps = 28;
  const start = -2.2;
  return Array.from({length: steps + 1}, (_, n) => {
    const angle = start + (n / steps) * turns * Math.PI * 2;
    const reach = 1 + WOBBLE * Math.sin(angle * 1.7 + random(seed) * 6) + 0.05 * (n / steps);
    return `${n === 0 ? 'M' : 'L'} ${point([x + Math.cos(angle) * rx * reach, y + Math.sin(angle) * ry * reach])}`;
  }).join(' ');
};

const curveBetween = (from: Ponto, to: Ponto, bend: number): {path: string; angle: number} => {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const control: Ponto = [(from[0] + to[0]) / 2 - dy * bend, (from[1] + to[1]) / 2 + dx * bend];
  return {path: `M ${point(from)} Q ${point(control)} ${point(to)}`, angle: Math.atan2(to[1] - control[1], to[0] - control[0])};
};

const headPath = (tip: Ponto, angle: number, length: number) => {
  const side = (turn: number): Ponto => [tip[0] - Math.cos(angle + turn) * length, tip[1] - Math.sin(angle + turn) * length];
  return `M ${point(side(HEAD_OPENING))} L ${point(tip)} L ${point(side(-HEAD_OPENING))}`;
};

const Traco: React.FC<{d: string; amount: number; cor: string; largura: number}> = ({d, amount, cor, largura}) => {
  if (amount <= 0) return null;
  const stroke = {d, pathLength: 1, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round', strokeDasharray: '1 1.2', strokeDashoffset: 1 - amount} as const;
  return (
    <>
      <path {...stroke} stroke="#000000" strokeOpacity={HALO_ALPHA} strokeWidth={largura + (HALO * largura) / STROKE} />
      <path {...stroke} stroke={cor} strokeWidth={largura} />
    </>
  );
};

const middle = (de: Ponto, ate: Ponto): Ponto => [(de[0] + ate[0]) / 2, (de[1] + ate[1]) / 2];

const Riscada: React.FC<{marca: Marca; seed: string; noQuadro: NoQuadro; cor: string}> = ({marca, seed, noQuadro, cor}) => {
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const inicio = useQuadroDaDeixa()(marca.gatilho);
  const px = (size: number) => scaleToFrame(size, width, height);
  if (marca.tipo === 'texto' || marca.tipo === 'grifo') return null;
  const amount = drawn(frame, inicio, DRAW_FRAMES[marca.tipo]);
  if (marca.tipo === 'circulo') {
    const [rx, ry] = typeof marca.raio === 'number' ? [marca.raio, (marca.raio * width) / height] : marca.raio;
    return <Traco d={circlePath(noQuadro(marca.em), [(rx / 100) * width, (ry / 100) * height], seed)} amount={amount} cor={cor} largura={px(STROKE)} />;
  }
  if (marca.tipo === 'seta') {
    const tip = noQuadro(marca.ate);
    const {path, angle} = curveBetween(noQuadro(marca.de, marca.ate), tip, 0.14);
    return (
      <>
        <Traco d={path} amount={amount} cor={cor} largura={px(STROKE)} />
        <Traco d={headPath(tip, angle, px(HEAD_LENGTH))} amount={drawn(frame, inicio + DRAW_FRAMES.seta - 2, 5)} cor={cor} largura={px(STROKE)} />
      </>
    );
  }
  const centre = middle(marca.de, marca.ate);
  const {path} = curveBetween(noQuadro(marca.de, centre), noQuadro(marca.ate, centre), marca.tipo === 'risco' ? 0.03 : 0);
  return <Traco d={path} amount={amount} cor={cor} largura={px(STROKE) * (marca.tipo === 'risco' ? 1.6 : 1)} />;
};

// The highlighter is laid under the ink of the page: it multiplies, so the letters stay black.
const Grifada: React.FC<{marca: Extract<Marca, {tipo: 'grifo'}>; noQuadro: NoQuadro}> = ({marca, noQuadro}) => {
  const frame = useCurrentFrame();
  const {height} = useVideoConfig();
  const amount = drawn(frame, useQuadroDaDeixa()(marca.gatilho), DRAW_FRAMES.grifo);
  if (amount <= 0) return null;
  const {path} = curveBetween(noQuadro(marca.de), noQuadro(marca.ate), 0.004);
  return <path d={path} pathLength={1} fill="none" stroke={HIGHLIGHTER} strokeWidth={((marca.grossura ?? HIGHLIGHT_WIDTH) / 100) * height} strokeDasharray="1 1.2" strokeDashoffset={1 - amount} />;
};

export const inkOn = (kit: Kit) => [kit.cores.texto, kit.cores.primaria, kit.cores.fundo, '#FFFFFF']
  .reduce((best, cor) => (contrastRatio(cor, kit.cores.destaque) > contrastRatio(best, kit.cores.destaque) ? cor : best));

const Escrita: React.FC<{marca: Extract<Marca, {tipo: 'texto'}>; seed: string; noQuadro: NoQuadro; kit: Kit}> = ({marca, seed, noQuadro, kit}) => {
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const inicio = useQuadroDaDeixa()(marca.gatilho);
  const px = (size: number) => scaleToFrame(size, width, height);
  const amount = interpolate(frame, [inicio, inicio + TEXT_FRAMES], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(1.6))});
  if (frame < inicio) return null;
  const [at, y] = noQuadro(marca.em);
  const half = ([...marca.texto].length * px(TEXT_SIZE) * TEXT_LETTER + px(40)) / 2 + width * TEXT_MARGIN;
  const x = half * 2 >= width ? width / 2 : Math.max(half, Math.min(width - half, at));
  return (
    <div style={{position: 'absolute', left: x, top: y, transform: `translate(-50%, -50%) rotate(${(random(seed) * 2 - 1) * 1.6}deg) scale(${0.7 + 0.3 * amount})`, opacity: Math.min(1, amount * 1.4),
      background: kit.cores.destaque, color: inkOn(kit), padding: `${px(6)}px ${px(20)}px ${px(10)}px`, whiteSpace: 'nowrap', ...fontStyle(kit.tipografia.titulo), fontSize: px(TEXT_SIZE), lineHeight: 1.1}}
    >
      {marca.texto}
    </div>
  );
};

export const Marcas: React.FC<{marcas: Marca[]; kit: Kit; index: number; noQuadro: NoQuadro}> = ({marcas, kit, index, noQuadro}) => {
  const {width, height} = useVideoConfig();
  return (
    <>
      <svg viewBox={`0 0 ${width} ${height}`} style={{position: 'absolute', inset: 0, width: '100%', height: '100%', mixBlendMode: 'multiply'}}>
        {marcas.map((marca, n) => (marca.tipo === 'grifo' ? <Grifada key={n} marca={marca} noQuadro={noQuadro} /> : null))}
      </svg>
      <svg viewBox={`0 0 ${width} ${height}`} style={{position: 'absolute', inset: 0, width: '100%', height: '100%'}}>
        {marcas.map((marca, n) => <Riscada key={n} marca={marca} seed={`marca-${index}-${n}`} noQuadro={noQuadro} cor={kit.cores.destaque} />)}
      </svg>
      {marcas.map((marca, n) => (marca.tipo === 'texto' ? <Escrita key={n} marca={marca} seed={`marca-${index}-${n}`} noQuadro={noQuadro} kit={kit} /> : null))}
    </>
  );
};

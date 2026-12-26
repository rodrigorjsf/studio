import React, {useEffect, useState} from 'react';
import {AbsoluteFill, Easing, Img, interpolate, random, useCurrentFrame, useDelayRender, useVideoConfig} from 'remotion';
import {useSegundoDoVideo} from './deixas';
import {Kit, scaleToFrame} from './kit';
import {fontStyle} from './marca';
import {HIGHLIGHT_WIDTH, Marca, Marcas} from './marcas';
import {useShotFrames} from './movimento';

// The collage: the pictures of consecutive shots laid one by one on the same paper table, under a
// camera that travels from one to the next with no cut. A picture lies there as a print, or cut out
// with scissors around its subject (`recorte`). The hand that lays them moves pose by pose; the
// camera does not.

type Ponto = [number, number];
// `foco` is where the camera closes in, in percent of the picture, and `zoom` how much.
export type PecaDaColagem = {src: string; index: number; recorte?: Ponto[]; nome?: string; marcas?: Marca[]; foco?: Ponto; zoom?: number};
type Tamanho = {w: number; h: number};

const POSES_PER_SECOND = 12;
const TREMBLES_PER_SECOND = 5;
const TRAVEL_SECONDS = 0.75;
const LANDING_SECONDS = 0.35;
const PUSH_IN = 0.05;
const CLOSE_IN_SECONDS = 1.3;
const CLOSE_IN_ZOOM = 1.6;
const IN_SIGHT = 2;
const TABLE = '#9CA3A8';
const SHEETS = ['#E8EAE8', '#D8DDE0', '#F0EEE8'];
// The crease a folded sheet keeps, across a share of it.
const crease = (angle: number, at: number) => `linear-gradient(${angle}deg, transparent ${at - 0.9}%, rgba(28, 37, 48, 0.2) ${at}%, rgba(255, 255, 255, 0.6) ${at + 0.35}%, transparent ${at + 1.2}%)`;
const PRINT = '#F8F8F5';
const TYPED = '#24262A';
const SHADOW = 'drop-shadow(0 10px 12px rgba(18, 24, 32, 0.42)) drop-shadow(0 2px 2px rgba(18, 24, 32, 0.4))';
const travel = Easing.inOut(Easing.cubic);
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

// Paper with its grain, as one tile that moves with the table.
const TILE = 640;
// How far from what the camera looks at the table is painted, in frames: its turn is under one degree.
const REACH = 0.62;
const PAPER_TILE = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640">
<filter id="g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.42 0.38" numOctaves="3" seed="7" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0.12  0 0 0 0 0.15  0 0 0 0 0.19  0.62 0 0 0 -0.2"/></filter>
<filter id="m" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.0125" numOctaves="3" seed="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0.1  0 0 0 0 0.13  0 0 0 0 0.17  0.5 0 0 0 -0.2"/></filter>
<rect width="640" height="640" filter="url(#m)"/><rect width="640" height="640" filter="url(#g)"/></svg>`)}`;

const jitter = (seed: string, reach: number) => (random(seed) - 0.5) * 2 * reach;
const between = (a: number, b: number, k: number) => a + (b - a) * k;

// The outline of a sheet torn by hand, in percent of the sheet.
const torn = (seed: string, depth: number) => {
  const across = 24;
  const down = 14;
  const edge = (side: string, n: number) => depth * random(`${seed}${side}${n}`);
  const top = Array.from({length: across + 1}, (_, n) => [(n / across) * 100, edge('a', n)]);
  const right = Array.from({length: down - 1}, (_, n) => [100 - edge('b', n), ((n + 1) / down) * 100]);
  const bottom = Array.from({length: across + 1}, (_, n) => [100 - (n / across) * 100, 100 - edge('c', n)]);
  const left = Array.from({length: down - 1}, (_, n) => [edge('d', n), 100 - ((n + 1) / down) * 100]);
  return `polygon(${[...top, ...right, ...bottom, ...left].map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`).join(',')})`;
};

const opened = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error(`A foto ${src} não foi encontrada`));
  image.src = src;
});

// The grain is worked out once and kept as pixels: as a drawing, the browser would redo it at every zoom.
const paintedTile = async () => {
  const canvas = document.createElement('canvas');
  canvas.width = TILE;
  canvas.height = TILE;
  canvas.getContext('2d')?.drawImage(await opened(PAPER_TILE), 0, 0, TILE, TILE);
  return `url("${canvas.toDataURL()}")`;
};

type Materiais = {sizes: Map<string, Tamanho>; papel: string};
const useMateriais = (srcs: string[]): Materiais | null => {
  const [materials, setMaterials] = useState<Materiais | null>(null);
  const {delayRender, continueRender, cancelRender} = useDelayRender();
  const [handle] = useState(() => delayRender('Medindo as fotos da colagem'));
  const key = srcs.join('\n');
  useEffect(() => {
    let live = true;
    const measure = async (src: string): Promise<[string, Tamanho]> => {
      const image = await opened(src);
      return [src, {w: image.naturalWidth, h: image.naturalHeight}];
    };
    Promise.all([paintedTile(), ...key.split('\n').map(measure)] as const).then(([papel, ...entries]) => { if (live) setMaterials({papel, sizes: new Map(entries)}); }).catch(cancelRender);
    return () => { live = false; };
  }, [key, cancelRender]);
  useEffect(() => { if (materials) continueRender(handle); }, [materials, continueRender, handle]);
  return materials;
};

// What of the picture lies on the table, in shares of the picture: all of it, or the box around a cut-out.
const cropOf = (recorte?: Ponto[]) => {
  if (!recorte) return {x: 0, y: 0, w: 1, h: 1};
  const [xs, ys] = [recorte.map(([x]) => x / 100), recorte.map(([, y]) => y / 100)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return {x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y};
};

type Mesa = {width: number; height: number};
// Where the n-th picture lies: the table runs along the long side of the frame.
const placeOf = (n: number, {width, height}: Mesa): Ponto => (width >= height
  ? [n * width * 0.74, (n % 2 === 0 ? -1 : 1) * height * 0.035]
  : [(n % 2 === 0 ? -1 : 1) * width * 0.025, n * height * 0.6]);

type Deitada = {peca: PecaDaColagem; n: number; centro: Ponto; w: number; h: number; giro: number; crop: ReturnType<typeof cropOf>; foto: Tamanho; borda: number};

const laid = (peca: PecaDaColagem, n: number, size: Tamanho, mesa: Mesa, borda: number): Deitada => {
  const crop = cropOf(peca.recorte);
  const wide = mesa.width >= mesa.height;
  const [roomW, roomH] = peca.recorte ? [wide ? 0.7 : 0.88, wide ? 0.84 : 0.56] : [wide ? 0.62 : 0.86, wide ? 0.72 : 0.5];
  const natural = {w: size.w * crop.w, h: size.h * crop.h};
  const scale = Math.min((mesa.width * roomW) / natural.w, (mesa.height * roomH) / natural.h);
  return {
    peca, n, crop, borda, centro: placeOf(n, mesa), w: natural.w * scale, h: natural.h * scale, foto: {w: size.w * scale, h: size.h * scale},
    giro: jitter(`giro${peca.index}`, peca.recorte ? 0.8 : 2.2) + (n % 2 === 0 ? -0.7 : 0.7),
  };
};

const Folha: React.FC<{d: Deitada; mesa: Mesa; papel: string}> = ({d, mesa, papel}) => {
  const seed = `folha${d.peca.index}`;
  const [w, h] = [Math.max(d.w * 1.24, mesa.width * 0.5), Math.max(d.h * 1.16, mesa.height * 0.46)];
  const [x, y] = [d.centro[0] + jitter(`${seed}x`, w * 0.05), d.centro[1] + jitter(`${seed}y`, h * 0.03)];
  return (
    <div style={{position: 'absolute', left: x - w / 2, top: y - h / 2, width: w, height: h, transform: `rotate(${jitter(`${seed}r`, 3.2) - d.giro}deg)`, filter: SHADOW}}>
      <div style={{position: 'absolute', inset: 0, background: `${crease(90, 30 + 40 * random(`${seed}v`))}, ${crease(180, 30 + 40 * random(`${seed}h`))}, ${papel}, ${SHEETS[d.n % SHEETS.length]}`, clipPath: torn(seed, 1.3)}} />
    </div>
  );
};

const Foto: React.FC<{d: Deitada}> = ({d}) => {
  const {peca, w, h, crop, foto, borda} = d;
  const picture = <Img src={peca.src} style={{position: 'absolute', left: -crop.x * foto.w, top: -crop.y * foto.h, width: foto.w, height: foto.h, maxWidth: 'none'}} />;
  if (!peca.recorte) return <div style={{position: 'absolute', inset: -borda, background: PRINT}}><div style={{position: 'absolute', inset: borda, overflow: 'hidden'}}>{picture}</div></div>;
  const outline = peca.recorte.map(([x, y]): Ponto => [(x / 100 - crop.x) * foto.w, (y / 100 - crop.y) * foto.h]);
  const points = outline.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <>
      <svg viewBox={`0 0 ${w} ${h}`} style={{position: 'absolute', inset: 0, width: w, height: h, overflow: 'visible'}}>
        <polygon points={points} fill={PRINT} stroke={PRINT} strokeWidth={borda * 1.3} strokeLinejoin="round" />
      </svg>
      <div style={{position: 'absolute', inset: 0, clipPath: `polygon(${outline.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(',')})`}}>{picture}</div>
    </>
  );
};

const Etiqueta: React.FC<{texto: string; d: Deitada; kit: Kit; escala: (size: number) => number; letras: number}> = ({texto, d, kit, escala, letras}) => (
  <div style={{position: 'absolute', left: '50%', top: d.h + d.borda * (d.peca.recorte ? 0.2 : 0.55), transform: `translateX(-50%) rotate(${jitter(`nome${d.peca.index}`, 1.4)}deg)`, background: PRINT, color: TYPED, whiteSpace: 'nowrap',
    padding: `${escala(5)}px ${escala(22)}px ${escala(8)}px`, filter: 'drop-shadow(0 3px 4px rgba(18, 24, 32, 0.4))', ...fontStyle(kit.tipografia.titulo), fontSize: escala(48), lineHeight: 1.15}}
  >
    {[...texto].map((letra, n) => <span key={n} style={{opacity: n < letras ? 1 : 0}}>{letra}</span>)}
  </div>
);

const Alfinete: React.FC<{cor: string; size: number}> = ({cor, size}) => (
  <div style={{width: size, height: size, borderRadius: '50%', background: `radial-gradient(circle at 36% 32%, #FFFFFFCC 0 12%, ${cor} 34%, ${cor} 62%, #00000066 100%)`, boxShadow: `${size * 0.18}px ${size * 0.35}px ${size * 0.3}px rgba(18, 24, 32, 0.5)`}} />
);

const pinOf = ({centro, h, borda}: Deitada): Ponto => [centro[0], centro[1] - h / 2 - borda * 0.4];

type Olhar = {em: Ponto; zoom: number; roll: number};
const glide = (a: Olhar, b: Olhar, k: number): Olhar => ({em: [between(a.em[0], b.em[0], k), between(a.em[1], b.em[1], k)], zoom: a.zoom * (b.zoom / a.zoom) ** k, roll: between(a.roll, b.roll, k)});

// A point of a picture, in percent of it, where it lies on the table.
const onTable = (d: Deitada, giro: number, [x, y]: Ponto): Ponto => {
  const angle = (giro * Math.PI) / 180;
  const [dx, dy] = [(x / 100 - d.crop.x) * d.foto.w - d.w / 2, (y / 100 - d.crop.y) * d.foto.h - d.h / 2];
  return [d.centro[0] + dx * Math.cos(angle) - dy * Math.sin(angle), d.centro[1] + dx * Math.sin(angle) + dy * Math.cos(angle)];
};

const rollOf = (n: number) => jitter(`mesa${n}`, 0.7);
const arrivalOn = (d: Deitada): Olhar => ({em: d.centro, zoom: 1, roll: rollOf(d.n)});
const closeOn = (d: Deitada): Olhar => ({em: d.peca.foco ? onTable(d, d.giro, d.peca.foco) : d.centro, zoom: d.peca.zoom ?? (d.peca.foco ? CLOSE_IN_ZOOM : 1), roll: rollOf(d.n)});
const pushed = (olhar: Olhar, hold: number): Olhar => ({...olhar, zoom: olhar.zoom * (1 + PUSH_IN * hold)});

// `pecas` are the shots of this table, in order, and `atual` the one being laid. The sheet of the
// next one already waits at the side, so nothing appears when its shot begins.
export const Colagem: React.FC<{pecas: PecaDaColagem[]; atual: number; kit: Kit}> = ({pecas, atual, kit}) => {
  const mesa = useVideoConfig();
  const {width, height, fps} = mesa;
  const frame = useCurrentFrame();
  const shotFrames = useShotFrames();
  const segundo = useSegundoDoVideo();
  const materials = useMateriais(pecas.map(({src}) => src));
  if (!materials) return null;
  const {sizes, papel} = materials;
  const escala = (size: number) => scaleToFrame(size, width, height);
  const agora = frame / fps;
  const pose = Math.floor(agora * POSES_PER_SECOND) / POSES_PER_SECOND;
  const beat = Math.floor(segundo * TREMBLES_PER_SECOND);
  const last = atual;
  const wide = width >= height;
  const lying = pecas.map((peca, n) => laid(peca, n, sizes.get(peca.src) as Tamanho, mesa, escala(24)));
  const first = last === 0;
  const travelling = first ? 0 : TRAVEL_SECONDS;
  const starts = travelling * 0.45;

  // Every shot starts where the one before it stopped, so the viewer sees one camera and no cut.
  const shotSeconds = shotFrames / fps;
  const hold = interpolate(agora, [travelling, Math.max(shotSeconds, travelling + 0.1)], [0, 1], clamp);
  const arrived = first ? arrivalOn(lying[last]) : glide(pushed(closeOn(lying[last - 1]), 1), arrivalOn(lying[last]), travel(interpolate(agora, [0, TRAVEL_SECONDS], [0, 1], clamp)));
  const closing = travelling + LANDING_SECONDS;
  const closeness = travel(interpolate(agora, [closing, Math.max(closing + 0.1, Math.min(shotSeconds, closing + CLOSE_IN_SECONDS))], [0, 1], clamp));
  const olhar = pushed(glide(arrived, closeOn(lying[last]), closeness), hold);
  const {zoom, roll} = olhar;
  const [olharX, olharY] = olhar.em;
  const meio: Ponto = [width / 2, height * (wide ? 0.485 : 0.43)];
  const [cos, sin] = [Math.cos((roll * Math.PI) / 180), Math.sin((roll * Math.PI) / 180)];
  const onFrame = ([x, y]: Ponto): Ponto => {
    const [dx, dy] = [(x - olharX) * zoom, (y - olharY) * zoom];
    return [meio[0] + dx * cos - dy * sin, meio[1] + dx * sin + dy * cos];
  };

  const landing = Easing.out(Easing.back(1.15))(interpolate(pose, [starts, starts + LANDING_SECONDS], [0, 1], clamp));
  const landed = pose >= starts;
  const typed = Math.floor(interpolate(agora, [starts + LANDING_SECONDS, starts + LANDING_SECONDS + 0.7], [0, 60], clamp));
  const sheets = lying.filter(({n}) => last - n <= IN_SIGHT && n <= last + 1);
  const near = sheets.filter(({n}) => n <= last);
  const thread = interpolate(agora, [0.05, TRAVEL_SECONDS], [0, 1], clamp);
  const turnOf = ({n, giro, peca}: Deitada) => giro + jitter(`treme${peca.index}${beat}`, 0.12) - (n === last ? 8 * (1 - landing) : 0);

  // The thread that ties each picture to the one before it: over the prints that lie side by side,
  // under them where the table runs down the frame.
  const fios = near.slice(1).map((d) => {
      const [a, b] = [pinOf(lying[d.n - 1]), pinOf(d)];
      const k = d.n === last ? thread : 1;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return <div key={`fio${d.peca.index}`} style={{position: 'absolute', left: a[0], top: a[1] - escala(2.5), width: length * k, height: escala(5), background: kit.cores.destaque, transformOrigin: '0 50%', transform: `rotate(${Math.atan2(b[1] - a[1], b[0] - a[0])}rad)`, boxShadow: `0 ${escala(7)}px ${escala(5)}px rgba(18, 24, 32, 0.35)`}} />;
    });

  return (
    <AbsoluteFill style={{background: TABLE, overflow: 'hidden'}}>
      <div style={{position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `translate(${meio[0]}px, ${meio[1]}px) rotate(${roll}deg) scale(${zoom}) translate(${-olharX}px, ${-olharY}px)`}}>
        <div style={{position: 'absolute', left: Math.floor((olharX - width * REACH) / TILE) * TILE, top: Math.floor((olharY - height * REACH) / TILE) * TILE, width: width * REACH * 2 + TILE, height: height * REACH * 2 + TILE, background: papel}} />
        {sheets.map((d) => <Folha key={`folha${d.peca.index}`} d={d} mesa={mesa} papel={papel} />)}
        {wide ? null : fios}
        {near.map((d) => (d.n < last || landed ? (
          <div key={d.peca.index} style={{position: 'absolute', left: d.centro[0] - d.w / 2, top: d.centro[1] - d.h / 2, width: d.w, height: d.h, filter: SHADOW,
            transform: `translateY(${d.n === last ? -height * 0.22 * (1 - landing) : 0}px) rotate(${turnOf(d)}deg) scale(${d.n === last ? 1 + 0.24 * (1 - landing) : 1})`}}
          >
            <Foto d={d} />
            {d.peca.nome && (d.n < last || typed > 0) ? <Etiqueta texto={d.peca.nome} d={d} kit={kit} escala={escala} letras={d.n === last ? typed : Number.POSITIVE_INFINITY} /> : null}
          </div>
        ) : null))}
        {wide ? fios : null}
        {near.map((d) => (d.n < last || pose >= starts + LANDING_SECONDS * 0.6 ? (
          <div key={`alfinete${d.peca.index}`} style={{position: 'absolute', left: pinOf(d)[0], top: pinOf(d)[1], transform: 'translate(-50%, -50%)'}}><Alfinete cor={kit.cores.destaque} size={escala(34)} /></div>
        ) : null))}
      </div>
      {near.map((d) => (d.peca.marcas && (d.n < last || landed) ? <MarcasDaFoto key={`marcas${d.peca.index}`} d={d} giro={turnOf(d)} onFrame={onFrame} zoom={zoom} mesa={mesa} kit={kit} /> : null))}
      <AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 46%, rgba(20, 26, 34, 0) 58%, rgba(20, 26, 34, 0.42) 100%)'}} />
    </AbsoluteFill>
  );
};

// A mark is measured on the picture itself, in percent of it, and drawn over the table at its own weight.
const MarcasDaFoto: React.FC<{d: Deitada; giro: number; onFrame: (ponto: Ponto) => Ponto; zoom: number; mesa: Mesa; kit: Kit}> = ({d, giro, onFrame, zoom, mesa, kit}) => {
  const [byWidth, byHeight] = [(d.foto.w * zoom) / mesa.width, (d.foto.h * zoom) / mesa.height];
  const sized = (d.peca.marcas ?? []).map((marca): Marca => (marca.tipo === 'circulo'
    ? {...marca, raio: typeof marca.raio === 'number' ? marca.raio * byWidth : [marca.raio[0] * byWidth, marca.raio[1] * byHeight]}
    : marca.tipo === 'grifo' ? {...marca, grossura: (marca.grossura ?? HIGHLIGHT_WIDTH) * byHeight} : marca));
  return <Marcas marcas={sized} kit={kit} index={d.peca.index} noQuadro={(ponto) => onFrame(onTable(d, giro, ponto))} />;
};

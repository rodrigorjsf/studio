import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {cancelRender, continueRender, delayRender, random, useCurrentFrame, useVideoConfig} from 'remotion';
import type {Camera} from './movimento';

// The living photo: a still picture seen by a camera that really moves. A depth map of the picture
// (near white, far black, drawn on her computer) says how far each point is, so near things slide
// more than far ones, and in an AI image fire, smoke or water can keep moving. It is drawn pixel by
// pixel on a canvas, so it needs no graphics card and gives the same frame on every computer.

export type Vivo = {tipo: 'fogo' | 'fumaca' | 'agua'; em: [number, number]; raio: number | [number, number]};

// How far the camera travels sideways between the nearest and the farthest point (`lado`, a share
// of the width) and how much more the nearest point grows (`fundo`), from the shot's start to its end.
type Percurso = {lado: number; fundo: number};
const PERCURSO: Record<Camera, Percurso> = {
  deriva: {lado: 0.05, fundo: 0.02}, aproximar: {lado: 0.022, fundo: 0.09}, afastar: {lado: 0.022, fundo: -0.09},
  panoramica: {lado: 0.055, fundo: 0}, parado: {lado: 0.018, fundo: 0}, tremor: {lado: 0.02, fundo: 0.06},
};
const LIFT = 0.35;
const MIDDLE_DEPTH = 0.5;
// The room around the frame the near points borrow while they slide. `foco` can leave it all on one
// side: past its own edge the photo repeats its last pixels.
export const FOLGA = 1.05;

const CELL = 4;
const TORN_PIXELS = 3;
const MAP_SOFTNESS = 3;
const DEPTH_STEPS = 16;
const DEPTH_REFINEMENTS = 5;

type Ponto = [number, number];
type Mapa = {largura: number; altura: number; valores: Float32Array};
type Lida = {foto: HTMLImageElement; mapa: Mapa | null};

const loaded = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error(`Imagem não encontrada: ${src}`));
  image.src = src;
});

const pixelsOf = (image: HTMLImageElement, width: number, height: number, x = 0, y = 0, drawnWidth = width, drawnHeight = height) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', {willReadFrequently: true});
  if (!context) throw new Error('O navegador não abriu um canvas 2D');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, x, y, drawnWidth, drawnHeight);
  return context.getImageData(0, 0, width, height).data;
};

type Blend = (from: number, to: number, at: (n: number) => number) => number;
const sweep = (source: Float32Array, columns: number, rows: number, reach: number, isAcross: boolean, blend: Blend) => {
  const target = new Float32Array(source.length);
  const last = (isAcross ? columns : rows) - 1;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const place = isAcross ? column : row;
      target[row * columns + column] = blend(Math.max(0, place - reach), Math.min(last, place + reach), (n) => source[isAcross ? row * columns + n : n * columns + column]);
    }
  }
  return target;
};
const strongest: Blend = (from, to, at) => {
  let value = 0;
  for (let n = from; n <= to; n += 1) value = Math.max(value, at(n));
  return value;
};
const average: Blend = (from, to, at) => {
  let sum = 0;
  for (let n = from; n <= to; n += 1) sum += at(n);
  return sum / (to - from + 1);
};

const around = (source: Float32Array, columns: number, rows: number, reach: number, blend: Blend) => (
  sweep(sweep(source, columns, rows, reach, true, blend), columns, rows, reach, false, blend)
);

const mapaOf = (image: HTMLImageElement): Mapa => {
  const {naturalWidth: largura, naturalHeight: altura} = image;
  const data = pixelsOf(image, largura, altura);
  const valores = new Float32Array(largura * altura);
  for (let n = 0; n < valores.length; n += 1) valores[n] = data[n * 4] / 255;
  // The map comes with hard steps at every outline; a soft one slides without a ragged edge.
  return {largura, altura, valores: around(valores, largura, altura, MAP_SOFTNESS, average)};
};

const useLida = (src: string, mapaSrc: string | null) => {
  const [lida, setLida] = useState<Lida | null>(null);
  const [handle] = useState(() => delayRender(`Lendo a foto ${src}`));
  useEffect(() => {
    Promise.all([loaded(src), mapaSrc ? loaded(mapaSrc).then(mapaOf) : null])
      .then(([foto, mapa]) => {
        setLida({foto, mapa});
        continueRender(handle);
      })
      .catch((error) => cancelRender(error));
  }, [src, mapaSrc, handle]);
  return lida;
};

const clamp = (value: number, from: number, to: number) => Math.min(to, Math.max(from, value));
const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

// Where the photo sits when it fills the frame: its drawn size and its top left corner.
type Lugar = {x: number; y: number; largura: number; altura: number};
const lugarOf = (foto: HTMLImageElement, width: number, height: number, [px, py]: [number, number]): Lugar => {
  const scale = Math.max(width / foto.naturalWidth, height / foto.naturalHeight) * FOLGA;
  const largura = foto.naturalWidth * scale;
  const altura = foto.naturalHeight * scale;
  return {x: (width - largura) * (px / 100), y: (height - altura) * (py / 100), largura, altura};
};

const depthAt = (mapa: Mapa, u: number, v: number) => {
  const x = clamp(u * mapa.largura - 0.5, 0, mapa.largura - 1.001);
  const y = clamp(v * mapa.altura - 0.5, 0, mapa.altura - 1.001);
  const column = Math.floor(x);
  const row = Math.floor(y);
  const across = x - column;
  const down = y - row;
  const at = row * mapa.largura + column;
  const {valores} = mapa;
  const upper = valores[at] * (1 - across) + valores[at + 1] * across;
  const lower = valores[at + mapa.largura] * (1 - across) + valores[at + mapa.largura + 1] * across;
  return upper * (1 - down) + lower * down;
};

// The camera's place in its path at a moment of the shot, from -1 (start) to 1 (end).
type Passo = {x: number; y: number; fundo: number};
export const passoDaCamera = (camera: Camera, progress: number, index: number, forca: number): Passo => {
  const {lado, fundo} = PERCURSO[camera];
  const side = index % 2 === 0 ? 1 : -1;
  const along = progress * 2 - 1;
  return {x: side * lado * along * 0.5 * forca, y: -lado * LIFT * along * 0.5 * forca, fundo: fundo * progress * forca};
};

// How far a point of depth `d` stands from its place in the still photo, in pixels of the frame.
const desvioDe = (d: number, x: number, y: number, passo: Passo, width: number, height: number): [number, number] => {
  const near = d - MIDDLE_DEPTH;
  return [near * (passo.x * width + passo.fundo * (x - width / 2)), near * (passo.y * width + passo.fundo * (y - height / 2))];
};

const hash = (x: number, y: number) => {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value);
};
const noise = (x: number, y: number) => {
  const column = Math.floor(x);
  const row = Math.floor(y);
  const across = smooth(0, 1, x - column);
  const down = smooth(0, 1, y - row);
  const upper = hash(column, row) * (1 - across) + hash(column + 1, row) * across;
  const lower = hash(column, row + 1) * (1 - across) + hash(column + 1, row + 1) * across;
  return upper * (1 - down) + lower * down;
};
const clouds = (x: number, y: number) => noise(x, y) * 0.55 + noise(x * 2.03 + 7.1, y * 2.03 + 7.1) * 0.3 + noise(x * 4.1 + 3.7, y * 4.1 + 1.3) * 0.15;

// How much each part of the photo holds still: hard edges (a rail, a step, a face) are solid and stay,
// soft parts are smoke or sky and may drift. One value for each CELL of the kept pixels, from 0 to 1.
const SOFT_EDGE = 0.045;
const HARD_EDGE = 0.11;
const SOLID_REACH = 7;
const SOLID_FADE = 5;
type Firmeza = {colunas: number; linhas: number; valores: Float32Array};

const firmezaOf = (pixels: Uint8ClampedArray, largura: number, altura: number): Firmeza => {
  const colunas = Math.floor(largura / CELL);
  const linhas = Math.floor(altura / CELL);
  const light = new Float32Array(colunas * linhas);
  for (let y = 0; y < linhas * CELL; y += 1) {
    for (let x = 0; x < colunas * CELL; x += 1) {
      const at = (y * largura + x) * 4;
      light[Math.floor(y / CELL) * colunas + Math.floor(x / CELL)] += (pixels[at] + pixels[at + 1] + pixels[at + 2]) / (765 * CELL * CELL);
    }
  }
  const edges = light.map((value, at) => {
    const right = at % colunas < colunas - 1 ? Math.abs(light[at + 1] - value) : 0;
    const below = at + colunas < light.length ? Math.abs(light[at + colunas] - value) : 0;
    return smooth(SOFT_EDGE, HARD_EDGE, Math.max(right, below));
  });
  return {colunas, linhas, valores: around(around(edges, colunas, linhas, SOLID_REACH, strongest), colunas, linhas, SOLID_FADE, average)};
};

const firmezaEm = ({colunas, linhas, valores}: Firmeza, x: number, y: number) => (
  valores[clamp(Math.floor(y / CELL), 0, linhas - 1) * colunas + clamp(Math.floor(x / CELL), 0, colunas - 1)]
);

// What a living region does to one point: how far its picture is pulled from (dx, dy, shares of the
// width) and how much its light changes. Fire only moves
// what is warm in colour, and smoke only what is soft.
type Vida = {dx: number; dy: number; luz: number};
const vidaDe = (regiao: Vivo, x: number, y: number, t: number, warmth: number, firmness: number, aspect: number): Vida | null => {
  const [rx, ry] = typeof regiao.raio === 'number' ? [regiao.raio, regiao.raio * aspect] : regiao.raio;
  const reach = Math.hypot((x * 100 - regiao.em[0]) / rx, (y * 100 - regiao.em[1]) / ry);
  if (reach >= 1) return null;
  const amount = 1 - smooth(0.6, 1, reach);
  if (regiao.tipo === 'fogo') {
    const own = amount * smooth(0.1, 0.38, warmth);
    return {dx: own * (noise(x * 26, y * 16 + t * 2.6) - 0.5) * 0.01, dy: own * (noise(x * 22 + 5, y * 13 + t * 3.1) - 0.5) * 0.018, luz: 1 + own * (0.5 * noise(t * 7, x * 9) - 0.16)};
  }
  if (regiao.tipo === 'fumaca') {
    const loose = amount * (1 - firmness);
    const thick = clouds(x * 5 + t * 0.05, y * 4 + t * 0.3);
    return {dx: loose * (clouds(x * 7 + t * 0.1, y * 5 + t * 0.32) - 0.5) * 0.028, dy: loose * (clouds(x * 6 + 3, y * 5 + t * 0.36) - 0.5) * 0.028, luz: 1 + loose * (thick - 0.5) * 0.5};
  }
  return {dx: amount * (noise(x * 14 + t * 0.5, y * 60 + t * 0.7) - 0.5) * 0.008, dy: amount * (noise(x * 18 - t * 0.4, y * 70 + t) - 0.5) * 0.003, luz: 1 + amount * (noise(x * 30 + t, y * 90 - t * 0.8) - 0.5) * 0.12};
};

type Quadro = {pixels: Uint8ClampedArray; largura: number; altura: number; margemX: number; margemY: number; mapa: Mapa | null; lugar: Lugar; foco: Ponto; firmeza: Firmeza | null};

// The part of the photo the frame can ever need, once, at the size it is drawn.
const quadroOf = (lida: Lida, width: number, height: number, foco: [number, number], hasSmoke: boolean): Quadro => {
  const lugar = lugarOf(lida.foto, width, height, foco);
  const margemX = Math.ceil(width * 0.06);
  const margemY = Math.ceil(height * 0.06);
  const largura = width + margemX * 2;
  const altura = height + margemY * 2;
  const pixels = pixelsOf(lida.foto, largura, altura, lugar.x + margemX, lugar.y + margemY, lugar.largura, lugar.altura);
  return {pixels, largura, altura, margemX, margemY, mapa: lida.mapa, lugar, foco, firmeza: hasSmoke ? firmezaOf(pixels, largura, altura) : null};
};

// The point of the still photo seen at (x, y): of the points that slide onto it, the nearest one.
const vistoEm = (quadro: Quadro, x: number, y: number, passo: Passo, width: number, height: number): [number, number] => {
  const {mapa, lugar} = quadro;
  if (!mapa) return [x, y];
  const candidate = (d: number): [number, number] => {
    const [dx, dy] = desvioDe(d, x, y, passo, width, height);
    return [x - dx, y - dy];
  };
  const above = (d: number) => {
    const [sx, sy] = candidate(d);
    return depthAt(mapa, (sx - lugar.x) / lugar.largura, (sy - lugar.y) / lugar.altura) >= d;
  };
  let far = 0;
  let near = 1;
  for (let step = DEPTH_STEPS - 1; step >= 0; step -= 1) {
    const d = step / DEPTH_STEPS;
    if (above(d)) {
      far = d;
      break;
    }
    near = d;
  }
  for (let step = 0; step < DEPTH_REFINEMENTS; step += 1) {
    const d = (far + near) / 2;
    if (above(d)) far = d;
    else near = d;
  }
  return candidate((far + near) / 2);
};

// Where each point of the frame reads the kept pixels at one moment, and how bright it is there.
type Origem = {x: number; y: number; luz: number};
const origemDe = (quadro: Quadro, passo: Passo, vivo: Vivo[], t: number, width: number, height: number) => {
  const {pixels, largura, altura, margemX, margemY, foco, firmeza, lugar} = quadro;
  const [left, top] = [Math.max(0, Math.ceil(lugar.x + margemX)), Math.max(0, Math.ceil(lugar.y + margemY))];
  const [right, bottom] = [Math.min(largura, Math.floor(lugar.x + lugar.largura + margemX)) - 1.001, Math.min(altura, Math.floor(lugar.y + lugar.altura + margemY)) - 1.001];
  // A region is stated on the photo as it fills the frame at rest, so it is read back from there.
  const [sobraX, sobraY] = [(FOLGA - 1) * (foco[0] / 100), (FOLGA - 1) * (foco[1] / 100)];
  const warmthAt = (x: number, y: number) => {
    const at = (clamp(Math.round(y) + margemY, 0, altura - 1) * largura + clamp(Math.round(x) + margemX, 0, largura - 1)) * 4;
    return (pixels[at] - pixels[at + 2]) / 255;
  };
  return (column: number, row: number): Origem => {
    let [x, y] = vistoEm(quadro, column, row, passo, width, height);
    let luz = 1;
    for (const regiao of vivo) {
      const firmness = firmeza ? firmezaEm(firmeza, x + margemX, y + margemY) : 0;
      const vida = vidaDe(regiao, (x / width + sobraX) / FOLGA, (y / height + sobraY) / FOLGA, t, warmthAt(x, y), firmness, width / height);
      if (vida) {
        x += vida.dx * width;
        y += vida.dy * width;
        luz *= vida.luz;
      }
    }
    return {x: clamp(x + margemX, left, right), y: clamp(y + margemY, top, bottom), luz};
  };
};

const pintar = (data: Uint8ClampedArray, out: number, {pixels, largura}: Quadro, x: number, y: number, luz: number) => {
  const left = x | 0;
  const top = y | 0;
  const across = x - left;
  const down = y - top;
  const upper = (top * largura + left) * 4;
  const lower = upper + largura * 4;
  const a = (1 - across) * (1 - down) * luz;
  const b = across * (1 - down) * luz;
  const c = (1 - across) * down * luz;
  const d = across * down * luz;
  for (let part = 0; part < 3; part += 1) {
    data[out + part] = pixels[upper + part] * a + pixels[upper + part + 4] * b + pixels[lower + part] * c + pixels[lower + part + 4] * d;
  }
  data[out + 3] = 255;
};

const isTorn = (a: Origem, b: Origem, c: Origem, d: Origem) => (
  Math.abs(b.x - a.x - CELL) + Math.abs(b.y - a.y) + Math.abs(d.x - c.x - CELL) + Math.abs(d.y - c.y)
  + Math.abs(c.x - a.x) + Math.abs(c.y - a.y - CELL) + Math.abs(d.x - b.x) + Math.abs(d.y - b.y - CELL) > TORN_PIXELS
);

// The origin is worked out at the corners of each CELL and shared out inside it. Where a near thing
// covers a far one the corners do not agree, and there each pixel is worked out by itself.
const desenhar = (target: ImageData, quadro: Quadro, passo: Passo, vivo: Vivo[], t: number) => {
  const {width, height, data} = target;
  const origem = origemDe(quadro, passo, vivo, t, width, height);
  const columns = Math.ceil(width / CELL) + 1;
  const rows = Math.ceil(height / CELL) + 1;
  const corners = Array.from({length: columns * rows}, (_, at) => origem((at % columns) * CELL, Math.floor(at / columns) * CELL));
  for (let row = 0; row < rows - 1; row += 1) {
    for (let column = 0; column < columns - 1; column += 1) {
      const at = row * columns + column;
      const [a, b, c, d] = [corners[at], corners[at + 1], corners[at + columns], corners[at + columns + 1]];
      const torn = isTorn(a, b, c, d);
      const bottom = Math.min(height, (row + 1) * CELL);
      const end = Math.min(width, (column + 1) * CELL);
      for (let y = row * CELL; y < bottom; y += 1) {
        const down = y / CELL - row;
        for (let x = column * CELL; x < end; x += 1) {
          const out = (y * width + x) * 4;
          if (torn) {
            const own = origem(x, y);
            pintar(data, out, quadro, own.x, own.y, own.luz);
          } else {
            const across = x / CELL - column;
            const wa = (1 - across) * (1 - down);
            const wb = across * (1 - down);
            const wc = (1 - across) * down;
            const wd = across * down;
            pintar(data, out, quadro, a.x * wa + b.x * wb + c.x * wc + d.x * wd, a.y * wa + b.y * wb + c.y * wc + d.y * wd, a.luz * wa + b.luz * wb + c.luz * wc + d.luz * wd);
          }
        }
      }
    }
  }
};

// Where a point of the frame, as the still photo fills it, stands now: it follows its depth.
export type Acompanha = (x: number, y: number) => [number, number];

export const FotoViva: React.FC<{
  src: string; mapaSrc: string | null; foco: [number, number]; camera: Camera; index: number; progress: number; profundidade?: number; vivo?: Vivo[];
  filter?: string; sobre?: (naFoto: Acompanha, desvio: Acompanha) => React.ReactNode;
}> = ({src, mapaSrc, foco, camera, index, progress, profundidade = 1, vivo = [], filter, sobre}) => {
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const canvas = useRef<HTMLCanvasElement>(null);
  const lida = useLida(src, mapaSrc);
  const kept = useRef<{chave: string; quadro: Quadro} | null>(null);
  const chave = `${src}|${foco.join()}|${width}x${height}`;
  if (lida && kept.current?.chave !== chave) kept.current = {chave, quadro: quadroOf(lida, width, height, foco, vivo.some(({tipo}) => tipo === 'fumaca'))};
  const quadro = lida ? kept.current?.quadro ?? null : null;
  const passo = passoDaCamera(camera, progress, index, profundidade);
  useLayoutEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!quadro || !context) return;
    const target = context.createImageData(width, height);
    desenhar(target, quadro, passo, vivo, frame / fps + random(src) * 40);
    context.putImageData(target, 0, 0);
  });
  // The photo is drawn a little larger than the frame it fills at rest, around its focus.
  const sobra: Ponto = [(FOLGA - 1) * width * (foco[0] / 100), (FOLGA - 1) * height * (foco[1] / 100)];
  const naFoto: Acompanha = (x, y) => [x * FOLGA - sobra[0], y * FOLGA - sobra[1]];
  const desvio: Acompanha = (x, y) => {
    if (!quadro?.mapa) return [0, 0];
    const {lugar, mapa} = quadro;
    return desvioDe(depthAt(mapa, (x - lugar.x) / lugar.largura, (y - lugar.y) / lugar.altura), x, y, passo, width, height);
  };
  return (
    <>
      <canvas ref={canvas} width={width} height={height} style={{width: '100%', height: '100%', filter}} />
      {quadro && sobre ? sobre(naFoto, desvio) : null}
    </>
  );
};

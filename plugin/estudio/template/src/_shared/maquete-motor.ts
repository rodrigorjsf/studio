// The quick maquette's own renderer: solid pieces in metres, one sun, the sky's light held back by
// what stands near (so a building sits on the ground instead of floating), and a studio floor that
// fades into the backdrop. Drawn on the processor, sample by sample, with no graphics card and no
// package: every computer draws the same frame, and an Estúdio already created can draw it too.

export type Vec = [number, number, number];
export type Rgb = [number, number, number];
type Padrao = {andar: number; vao: number; base: number; claro: boolean; vidro: number; marcados?: [number, number]; marca?: Rgb; quanto?: number; chamas?: [number, number]};
export type Material = {cor: Rgb; brilho?: number; agua?: boolean; aceso?: number; padrao?: Padrao; manchas?: number; terra?: Rgb};
export type Malha = {
  p: number[]; // x, y, z of each vertex
  n: number[]; // normal of each vertex, read only by a smooth triangle
  t: number[]; // three vertices of each triangle
  s: number[]; // surface of each triangle
  superficies: Superficie[];
};
export type Superficie = {n: Vec; u: Vec; o: Vec; material: Material; lisa: boolean; largura: number; fina?: boolean};
export type Camera = {de: Vec; para: Vec; campo: number};
export type Luz = {sol: Vec; forca: number; ceu: number; corDoSol: Rgb; corDoCeu: Rgb};
export type Ponto = {em: Vec; cor: Rgb; forca: number; alcance: number};
export type Fumaca = {em: Vec; raio: number; cor: Rgb; densidade: number; chama?: boolean};
export type Cenario = {chao: Rgb; fundo: Rgb; perto: number; longe: number; centro: Vec; alturaDoChao: (x: number, z: number) => number; temTerreno: boolean};

export const vec = {
  mais: (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  menos: (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  vezes: (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k],
  ponto: (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cruz: (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  um: (a: Vec): Vec => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};

const SHADOW = 2048;
const RELIEF = 512;
const NEAR = 0.1;
const DIRECTIONS = 8;

// Fills a depth buffer and the triangle seen at each sample, for the rows y0 to y1.
function fill(x: Float64Array, y: Float64Array, d: Float64Array, id: number, w: number, y0: number, y1: number, depth: Float32Array, ids: Int32Array | null) {
  const top = Math.min(y[0], y[1], y[2]);
  const bottom = Math.max(y[0], y[1], y[2]);
  const from = Math.max(y0, Math.ceil(top - 0.5));
  const to = Math.min(y1 - 1, Math.floor(bottom - 0.5));
  if (from > to) return;
  const area = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]);
  if (Math.abs(area) < 1e-9) return;
  const dx = ((d[1] - d[0]) * (y[2] - y[0]) - (d[2] - d[0]) * (y[1] - y[0])) / area;
  const dy = ((d[2] - d[0]) * (x[1] - x[0]) - (d[1] - d[0]) * (x[2] - x[0])) / area;
  for (let row = from; row <= to; row += 1) {
    const cy = row + 0.5;
    let left = Infinity;
    let right = -Infinity;
    for (let e = 0; e < 3; e += 1) {
      const f = e === 2 ? 0 : e + 1;
      const ya = y[e];
      const yb = y[f];
      if ((ya <= cy) === (yb <= cy)) continue;
      const cut = x[e] + ((cy - ya) / (yb - ya)) * (x[f] - x[e]);
      if (cut < left) left = cut;
      if (cut > right) right = cut;
    }
    const a = Math.max(0, Math.ceil(left - 0.5));
    const b = Math.min(w - 1, Math.floor(right - 0.5));
    if (a > b) continue;
    let value = d[0] + (a + 0.5 - x[0]) * dx + (cy - y[0]) * dy;
    let at = (row - y0) * w + a;
    if (ids) {
      for (let c = a; c <= b; c += 1, at += 1, value += dx) if (value > depth[at]) { depth[at] = value; ids[at] = id; }
    } else {
      for (let c = a; c <= b; c += 1, at += 1, value += dx) if (value > depth[at]) depth[at] = value;
    }
  }
}

type Assado = {sombra: Float32Array; relevo: Float32Array[]; lado: Vec; alto: Vec; sol: Vec; centro: Vec; raio: number; x0: number; z0: number; passo: number};

// What does not depend on the camera: the sun's shadows and the height of things seen from above.
export function assar(malha: Malha, luz: Luz, cenario: Cenario): Assado {
  const {p, t} = malha;
  let low: Vec = [Infinity, Infinity, Infinity];
  let high: Vec = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) {
    low = [Math.min(low[0], p[i]), Math.min(low[1], p[i + 1]), Math.min(low[2], p[i + 2])];
    high = [Math.max(high[0], p[i]), Math.max(high[1], p[i + 1]), Math.max(high[2], p[i + 2])];
  }
  if (!Number.isFinite(low[0])) { low = [-10, 0, -10]; high = [10, 1, 10]; }
  const centro = vec.vezes(vec.mais(low, high), 0.5);
  const raio = Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]) / 2 + 1;
  const sol = vec.um(luz.sol);
  const lado = vec.um(vec.cruz([0, 1, 0], sol));
  const alto = vec.cruz(sol, lado);
  const sombra = new Float32Array(SHADOW * SHADOW).fill(-1e9);
  const [x, y, d] = [new Float64Array(3), new Float64Array(3), new Float64Array(3)];
  const scale = SHADOW / (2 * raio);
  for (let i = 0; i < t.length; i += 3) {
    for (let k = 0; k < 3; k += 1) {
      const v = t[i + k] * 3;
      const q: Vec = [p[v] - centro[0], p[v + 1] - centro[1], p[v + 2] - centro[2]];
      x[k] = (vec.ponto(q, lado) + raio) * scale;
      y[k] = (vec.ponto(q, alto) + raio) * scale;
      d[k] = vec.ponto(q, sol);
    }
    fill(x, y, d, 0, SHADOW, 0, SHADOW, sombra, null);
  }
  const wide = Math.max(high[0] - low[0], high[2] - low[2]) * 1.06 + 2;
  const [x0, z0, passo] = [centro[0] - wide / 2, centro[2] - wide / 2, wide / RELIEF];
  const first = new Float32Array(RELIEF * RELIEF);
  for (let j = 0; j < RELIEF; j += 1) for (let i = 0; i < RELIEF; i += 1) first[j * RELIEF + i] = cenario.temTerreno ? cenario.alturaDoChao(x0 + (i + 0.5) * passo, z0 + (j + 0.5) * passo) : 0;
  for (let i = 0; i < t.length; i += 3) {
    if (malha.superficies[malha.s[i / 3]].fina) continue; // a ladder shades the ground, it does not hide the sky from it
    for (let k = 0; k < 3; k += 1) {
      const v = t[i + k] * 3;
      x[k] = (p[v] - x0) / passo;
      y[k] = (p[v + 2] - z0) / passo;
      d[k] = p[v + 1];
    }
    fill(x, y, d, 0, RELIEF, 0, RELIEF, first, null);
  }
  const relevo = [first];
  for (let level = 1; level < 5; level += 1) {
    const before = relevo[level - 1];
    const size = RELIEF >> (level - 1);
    const half = size >> 1;
    const next = new Float32Array(half * half);
    for (let j = 0; j < half; j += 1) for (let i = 0; i < half; i += 1) {
      const at = j * 2 * size + i * 2;
      next[j * half + i] = (before[at] + before[at + 1] + before[at + size] + before[at + size + 1]) / 4;
    }
    relevo.push(next);
  }
  return {sombra, relevo, lado, alto, sol, centro, raio, x0, z0, passo};
}

const cosines = Array.from({length: DIRECTIONS}, (_, k) => [Math.cos(((k + 0.5) / DIRECTIONS) * Math.PI * 2), Math.sin(((k + 0.5) / DIRECTIONS) * Math.PI * 2)]);

// The share of the sky a point sees: in each direction, how high what stands there rises over it.
function skyOf(assado: Assado, px: number, py: number, pz: number, nx: number, ny: number, nz: number) {
  const {relevo, x0, z0, passo} = assado;
  let seen = 0;
  let weight = 0;
  for (let k = 0; k < DIRECTIONS; k += 1) {
    const [cx, cz] = cosines[k];
    const facing = nx * cx + nz * cz;
    const w = Math.max(0, ny * 0.75 + facing * 0.65 + 0.12);
    if (w <= 0) continue;
    let steep = 0;
    let reach = passo * 1.5;
    for (let level = 0; level < 5; level += 1) {
      const size = RELIEF >> level;
      const cell = passo * (1 << level);
      const gx = (px + nx * passo + cx * reach - x0) / cell - 0.5;
      const gz = (pz + nz * passo + cz * reach - z0) / cell - 0.5;
      if (gx >= 0 && gz >= 0 && gx < size - 1 && gz < size - 1) {
        const ix = gx | 0;
        const iz = gz | 0;
        const fx = gx - ix;
        const fz = gz - iz;
        const map = relevo[level];
        const at = iz * size + ix;
        const h = (map[at] * (1 - fx) + map[at + 1] * fx) * (1 - fz) + (map[at + size] * (1 - fx) + map[at + size + 1] * fx) * fz;
        const slope = (h - py) / reach;
        if (slope > steep) steep = slope;
      }
      reach *= 2.3;
    }
    seen += w * (1 - steep / Math.sqrt(1 + steep * steep));
    weight += w;
  }
  return weight > 0 ? seen / weight : 1;
}

const TAPS = [[-0.33, -0.94], [0.94, -0.33], [0.33, 0.94], [-0.94, 0.33], [-0.6, -0.3], [0.3, -0.6], [0.6, 0.3], [-0.3, 0.6], [0, 0], [-0.75, 0.75], [0.75, -0.75], [0.15, 0.3]];

function sunOf(assado: Assado, px: number, py: number, pz: number, soft: number) {
  const {sombra, lado, alto, sol, centro, raio} = assado;
  const [qx, qy, qz] = [px - centro[0], py - centro[1], pz - centro[2]];
  const scale = SHADOW / (2 * raio);
  const u = (qx * lado[0] + qy * lado[1] + qz * lado[2] + raio) * scale;
  const v = (qx * alto[0] + qy * alto[1] + qz * alto[2] + raio) * scale;
  const d = qx * sol[0] + qy * sol[1] + qz * sol[2];
  const tap = (k: number) => {
    const iu = (u + TAPS[k][0] * soft) | 0;
    const iv = (v + TAPS[k][1] * soft) | 0;
    return iu < 0 || iv < 0 || iu >= SHADOW || iv >= SHADOW || sombra[iv * SHADOW + iu] <= d ? 1 : 0;
  };
  const corners = tap(0) + tap(1) + tap(2) + tap(3);
  if (corners === 0 || corners === 4) return corners / 4;
  let lit = corners;
  for (let k = 4; k < TAPS.length; k += 1) lit += tap(k);
  return lit / TAPS.length;
}

const noise = (x: number, z: number) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };
export const manchas = (x: number, z: number) => {
  const [ix, iz] = [Math.floor(x), Math.floor(z)];
  const [fx, fz] = [x - ix, z - iz];
  const [sx, sz] = [fx * fx * (3 - 2 * fx), fz * fz * (3 - 2 * fz)];
  return (noise(ix, iz) * (1 - sx) + noise(ix + 1, iz) * sx) * (1 - sz) + (noise(ix, iz + 1) * (1 - sx) + noise(ix + 1, iz + 1) * sx) * sz;
};

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
// The share of a pixel `wide` across that falls inside the band [a, b] of a pattern of period 1.
const inside = (at: number, a: number, b: number, wide: number) => {
  if (wide >= 1) return b - a;
  const f = at - Math.floor(at);
  const half = Math.max(wide / 2, 0.004);
  return clamp((f - a) / (2 * half) + 0.5) * clamp((b - f) / (2 * half) + 0.5);
};

const CURVE = 4096;
const TONE = new Uint8ClampedArray(CURVE + 1);
const EXPOSURE = 0.62;
const SOBER = 0.24;
for (let i = 0; i <= CURVE; i += 1) {
  const v = (i / CURVE) * 4 * EXPOSURE;
  const film = clamp((v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14));
  TONE[i] = Math.round(255 * (film <= 0.0031308 ? film * 12.92 : 1.055 * film ** (1 / 2.4) - 0.055));
}
export const linear = (hex: string): Rgb => {
  const part = (at: number) => { const c = parseInt(hex.slice(at, at + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return [part(1), part(3), part(5)];
};

export type Vista = {
  largura: number; altura: number; de: Vec; frente: Vec; lado: Vec; alto: Vec; escala: number;
  projetar: (q: Vec) => [number, number, number];
};
export function vistaDe({de, para, campo}: Camera, largura: number, altura: number): Vista {
  const frente = vec.um(vec.menos(para, de));
  const lado = vec.um(vec.cruz(frente, [0, 1, 0]));
  const alto = vec.cruz(lado, frente);
  const escala = Math.min(largura, altura) / 2 / Math.tan((campo * Math.PI) / 360);
  return {
    largura, altura, de, frente, lado, alto, escala,
    projetar: (q) => {
      const r = vec.menos(q, de);
      const z = vec.ponto(r, frente);
      return [largura / 2 + (vec.ponto(r, lado) / Math.max(NEAR, z)) * escala, altura / 2 - (vec.ponto(r, alto) / Math.max(NEAR, z)) * escala, z];
    },
  };
}

type Pedido = {malha: Malha; assado: Assado; vista: Vista; luz: Luz; cenario: Cenario; pontos?: Ponto[]; fumaca?: Fumaca[]; segundo?: number; foco?: number; saida: Uint8ClampedArray};
const BAND = 64;
const FINE = 2;

export function desenhar({malha, assado, vista, luz, cenario, pontos = [], fumaca = [], segundo = 0, foco, saida}: Pedido): Float32Array {
  const {largura: W, altura: H, de, frente, lado, alto, escala} = vista;
  const {p, n, t, s, superficies} = malha;
  const fineW = W * FINE;
  const count = t.length / 3;
  const verts = p.length / 3;
  const zoom = escala * FINE;
  const vx = new Float64Array(verts);
  const vy = new Float64Array(verts);
  const vz = new Float64Array(verts);
  for (let i = 0; i < verts; i += 1) {
    const [rx, ry, rz] = [p[i * 3] - de[0], p[i * 3 + 1] - de[1], p[i * 3 + 2] - de[2]];
    vx[i] = rx * lado[0] + ry * lado[1] + rz * lado[2];
    vy[i] = rx * alto[0] + ry * alto[1] + rz * alto[2];
    vz[i] = rx * frente[0] + ry * frente[1] + rz * frente[2];
  }
  // Every triangle as it lands on the frame, cut at the near plane, kept in the bands it touches.
  const bands = Math.ceil((H * FINE) / BAND);
  const inBand: number[][] = Array.from({length: bands}, () => []);
  const flat: number[] = [];
  const owner: number[] = [];
  const cut: [number, number, number][] = [];
  for (let i = 0; i < count; i += 1) {
    cut.length = 0;
    for (let k = 0; k < 3; k += 1) {
      const a = t[i * 3 + k];
      const b = t[i * 3 + ((k + 1) % 3)];
      if (vz[a] >= NEAR) cut.push([vx[a], vy[a], vz[a]]);
      if ((vz[a] >= NEAR) !== (vz[b] >= NEAR)) {
        const f = (NEAR - vz[a]) / (vz[b] - vz[a]);
        cut.push([vx[a] + (vx[b] - vx[a]) * f, vy[a] + (vy[b] - vy[a]) * f, NEAR]);
      }
    }
    for (let k = 1; k + 1 < cut.length; k += 1) {
      let top = Infinity;
      let bottom = -Infinity;
      const at = flat.length;
      for (const [cx, cy, cz] of [cut[0], cut[k], cut[k + 1]]) {
        const sy = (H * FINE) / 2 - (cy / cz) * zoom;
        flat.push(fineW / 2 + (cx / cz) * zoom, sy, 1 / cz);
        top = Math.min(top, sy);
        bottom = Math.max(bottom, sy);
      }
      owner.push(i);
      const last = Math.min(bands - 1, Math.floor(bottom / BAND));
      for (let band = Math.max(0, Math.floor(top / BAND)); band <= last; band += 1) inBand[band].push(at);
    }
  }

  const depth = new Float32Array(fineW * BAND);
  const ids = new Int32Array(fineW * BAND);
  const far = new Float32Array(W * H);
  const [x, y, d] = [new Float64Array(3), new Float64Array(3), new Float64Array(3)];
  const out: Rgb = [0, 0, 0];
  const sun = assado.sol;
  const soft = clamp((SHADOW / (2 * assado.raio)) * 0.22, 1.2, 9);
  const lift = (2 * assado.raio) / SHADOW;
  const pixel = 1 / escala;

  let known = -1; // the sky seen from this pixel, when its neighbour already worked it out
  let sky = 1;
  const shade = (tri: number, sx: number, sy: number, iz: number) => {
    const rx = (sx - W / 2) * pixel;
    const ry = (H / 2 - sy) * pixel;
    const dx = frente[0] + lado[0] * rx + alto[0] * ry;
    const dy = frente[1] + lado[1] * rx + alto[1] * ry;
    const dz = frente[2] + lado[2] * rx + alto[2] * ry;
    let z = tri >= 0 ? 1 / iz : dy < -1e-5 ? -de[1] / dy : Infinity;
    let floor = 1;
    if (tri < 0) {
      if (!Number.isFinite(z)) { out[0] = cenario.fundo[0]; out[1] = cenario.fundo[1]; out[2] = cenario.fundo[2]; return Infinity; }
      const away = Math.hypot(de[0] + dx * z - cenario.centro[0], de[2] + dz * z - cenario.centro[2]);
      floor = 1 - smooth(cenario.perto, cenario.longe, away);
      if (floor <= 0) { out[0] = cenario.fundo[0]; out[1] = cenario.fundo[1]; out[2] = cenario.fundo[2]; return z; }
    }
    const [px, py, pz] = [de[0] + dx * z, de[1] + dy * z, de[2] + dz * z];
    const reach = Math.hypot(dx, dy, dz);
    let [nx, ny, nz] = [0, 1, 0];
    let cor = cenario.chao;
    let material: Material | null = null;
    let sup: Superficie | null = null;
    if (tri >= 0) {
      sup = superficies[s[tri]];
      material = sup.material;
      cor = material.cor;
      if (sup.lisa) {
        const [a, b, c] = [t[tri * 3] * 3, t[tri * 3 + 1] * 3, t[tri * 3 + 2] * 3];
        const [e1x, e1y, e1z, e2x, e2y, e2z] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2], p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
        const [qx, qy, qz] = [px - p[a], py - p[a + 1], pz - p[a + 2]];
        const d11 = e1x * e1x + e1y * e1y + e1z * e1z;
        const d12 = e1x * e2x + e1y * e2y + e1z * e2z;
        const d22 = e2x * e2x + e2y * e2y + e2z * e2z;
        const q1 = qx * e1x + qy * e1y + qz * e1z;
        const q2 = qx * e2x + qy * e2y + qz * e2z;
        const den = d11 * d22 - d12 * d12 || 1;
        const f = (d22 * q1 - d12 * q2) / den;
        const g = (d11 * q2 - d12 * q1) / den;
        nx = n[a] * (1 - f - g) + n[b] * f + n[c] * g;
        ny = n[a + 1] * (1 - f - g) + n[b + 1] * f + n[c + 1] * g;
        nz = n[a + 2] * (1 - f - g) + n[b + 2] * f + n[c + 2] * g;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
      } else {
        [nx, ny, nz] = sup.n;
      }
      if (nx * dx + ny * dy + nz * dz > 0) { nx = -nx; ny = -ny; nz = -nz; }
    }
    let [r, g, b] = cor;
    let gloss = material?.brilho ?? 0;
    let glow = material?.aceso ?? 0;
    let fire = 0;
    const facing = Math.max(0.12, -(nx * dx + ny * dy + nz * dz) / reach);
    const wide = (z * pixel) / facing;
    if (material?.agua) {
      const w = clamp(0.06 / (1 + wide * 3), 0, 0.06);
      nx += w * (Math.sin(px * 0.9 + segundo * 1.3) + Math.sin(px * 0.37 - pz * 0.61 + segundo * 0.9) + 0.6 * Math.sin(pz * 1.7 + px * 0.4 + segundo * 2.1));
      nz += w * (Math.sin(pz * 0.8 - segundo * 1.1) + Math.sin(px * 0.53 + pz * 0.47 + segundo * 0.7) + 0.6 * Math.sin(px * 1.9 - pz * 0.3 - segundo * 1.8));
      const l = Math.hypot(nx, ny, nz);
      nx /= l; ny /= l; nz /= l;
      gloss = 1;
    }
    if (material?.terra) {
      const bare = clamp((0.93 - Math.abs(ny)) * 6) * 0.75 + 0.25 * smooth(0.55, 0.85, manchas(px * 0.02 + 3, pz * 0.02));
      r += (material.terra[0] - r) * bare; g += (material.terra[1] - g) * bare; b += (material.terra[2] - b) * bare;
    }
    if (material?.manchas) {
      const k = 1 + material.manchas * (manchas(px * 0.35, pz * 0.35) * 0.6 + manchas(px * 1.3 + 7, pz * 1.3) * 0.4 - 0.5);
      r *= k; g *= k; b *= k;
    }
    const padrao = material?.padrao;
    if (padrao && sup && Math.abs(ny) < 0.3) {
      const along = (px - sup.o[0]) * sup.u[0] + (py - sup.o[1]) * sup.u[1] + (pz - sup.o[2]) * sup.u[2];
      const vaos = Math.max(1, Math.round(sup.largura / padrao.vao));
      const vao = sup.largura / vaos;
      const up = (py - padrao.base) / padrao.andar;
      const pane = padrao.vidro * inside(along / vao, 0.16, 0.84, wide / vao) * inside(up, 0.3, 0.84, wide / padrao.andar);
      const slab = inside(up + 0.04, 0, 0.08, wide / padrao.andar);
      const lit = padrao.claro && noise(Math.floor(along / vao) + sup.o[0], Math.floor(up) + sup.o[2]) > 0.45 ? 1 : 0;
      const head = 1 - 0.45 * inside(up, 0.72, 0.84, wide / padrao.andar);
      r = r * (1 - pane) + (0.045 + lit * 0.9) * head * pane; g = g * (1 - pane) + (0.06 + lit * 0.55) * head * pane; b = b * (1 - pane) + (0.075 + lit * 0.2) * head * pane;
      glow += lit * pane * 0.9;
      gloss = Math.max(gloss, 0.55 * pane);
      r *= 1 + slab * 0.16; g *= 1 + slab * 0.16; b *= 1 + slab * 0.16;
      if (padrao.chamas) {
        const [from, to] = padrao.chamas;
        const inFire = clamp((up - from + 1) * 4) * clamp((to - up) * 2 + 0.5);
        const soot = clamp((up - from + 0.6) * 1.5) * clamp((to + 2.5 - up) / 2.5) * smooth(0.25, 0.75, manchas(along * 0.3 + 11, py * 0.16)) * (1 - pane);
        r *= 1 - 0.72 * soot; g *= 1 - 0.76 * soot; b *= 1 - 0.8 * soot;
        const cell = Math.floor(along / vao) * 7.3 + Math.floor(up) * 3.1;
        const height = up - Math.floor(up);
        const heat = clamp(manchas(along * 1.15 + cell, py * 0.75 - segundo * 2.6 + cell) * 1.25 + 0.42 - height * 0.45 + 0.16 * Math.sin(segundo * 9 + cell)) * inFire * pane;
        r *= 1 - heat; g *= 1 - heat; b *= 1 - heat;
        fire = heat;
        gloss *= 1 - heat;
      }
      if (padrao.marcados && padrao.marca) {
        const [from, to] = padrao.marcados;
        const half = Math.max(wide / padrao.andar / 2, 0.01);
        const on = (padrao.quanto ?? 1) * clamp((up - (from - 1)) / (2 * half) + 0.5) * clamp((to - up) / (2 * half) + 0.5);
        const keep = 1 - on * (0.94 - 0.4 * pane);
        fire *= 1 - on;
        const deep = 0.72 - 0.34 * pane;
        r = r * keep + padrao.marca[0] * deep * (1 - keep); g = g * keep + padrao.marca[1] * deep * (1 - keep); b = b * keep + padrao.marca[2] * deep * (1 - keep);
        glow = glow * (1 - on) + on * 0.12;
      }
    }
    sky = known >= 0 ? known : skyOf(assado, px, py, pz, nx, ny, nz);
    const incline = nx * sun[0] + ny * sun[1] + nz * sun[2];
    const lit = incline > 0 ? sunOf(assado, px + nx * lift * 2.2 + sun[0] * lift, py + ny * lift * 2.2 + sun[1] * lift, pz + nz * lift * 2.2 + sun[2] * lift, soft) : 0;
    const direct = Math.max(0, incline) * lit * luz.forca;
    const dome = luz.ceu * sky * (0.62 + 0.38 * ny);
    const bounce = luz.ceu * 0.34 * (0.5 - 0.5 * ny) * (0.35 + 0.65 * sky) + luz.ceu * 0.05;
    let er = direct * luz.corDoSol[0] + dome * luz.corDoCeu[0] + bounce * cenario.chao[0] * 1.3;
    let eg = direct * luz.corDoSol[1] + dome * luz.corDoCeu[1] + bounce * cenario.chao[1] * 1.3;
    let eb = direct * luz.corDoSol[2] + dome * luz.corDoCeu[2] + bounce * cenario.chao[2] * 1.3;
    for (const {em, cor: c, forca, alcance} of pontos) {
      const [lx, ly, lz] = [em[0] - px, em[1] - py, em[2] - pz];
      const l2 = lx * lx + ly * ly + lz * lz;
      if (l2 > alcance * alcance) continue;
      const l = Math.sqrt(l2) || 1;
      const k = (forca * Math.max(0.12, (nx * lx + ny * ly + nz * lz) / l) * (1 - l / alcance) ** 2) / (1 + l2 * 0.06);
      er += k * c[0]; eg += k * c[1]; eb += k * c[2];
    }
    r = r * (er + glow * 2.2); g = g * (eg + glow * 2.2); b = b * (eb + glow * 2.2);
    r += fire * 2.6; g += fire * fire * 0.62; b += fire ** 4 * 0.1;
    if (gloss > 0) {
      const k = (2 * (nx * dx + ny * dy + nz * dz)) / reach;
      const [mx, my, mz] = [dx / reach - k * nx, dy / reach - k * ny, dz / reach - k * nz];
      const fresnel = gloss * (0.05 + 0.75 * (1 - facing) ** 4 + (material?.agua ? 0.06 : 0.04));
      const above = clamp(0.35 + my * 0.9);
      const glint = Math.max(0, mx * sun[0] + my * sun[1] + mz * sun[2]) ** (material?.agua ? 180 : 60) * lit * luz.forca * gloss * 1.1;
      r += fresnel * above * luz.corDoCeu[0] * luz.ceu + glint * luz.corDoSol[0];
      g += fresnel * above * luz.corDoCeu[1] * luz.ceu + glint * luz.corDoSol[1];
      b += fresnel * above * luz.corDoCeu[2] * luz.ceu + glint * luz.corDoSol[2];
    }
    if (tri >= 0 && cenario.temTerreno) {
      const away = Math.hypot(px - cenario.centro[0], pz - cenario.centro[2]);
      floor = 1 - smooth(cenario.perto, cenario.longe, away);
    }
    out[0] = r * floor + cenario.fundo[0] * (1 - floor);
    out[1] = g * floor + cenario.fundo[1] * (1 - floor);
    out[2] = b * floor + cenario.fundo[2] * (1 - floor);
    return z;
  };

  const skyAbove = new Float32Array(W);
  const surfaceAbove = new Int32Array(W).fill(-2);
  const SUB = [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]];
  for (let band = 0; band < bands; band += 1) {
    const y0 = band * BAND;
    const y1 = Math.min(H * FINE, y0 + BAND);
    depth.fill(0);
    ids.fill(-1);
    for (const at of inBand[band]) {
      for (let k = 0; k < 3; k += 1) { x[k] = flat[at + k * 3]; y[k] = flat[at + k * 3 + 1]; d[k] = flat[at + k * 3 + 2]; }
      fill(x, y, d, owner[at / 9], fineW, y0, y1, depth, ids);
    }
    for (let row = y0 / FINE; row < y1 / FINE; row += 1) {
      const line = (row * FINE - y0) * fineW;
      for (let col = 0; col < W; col += 1) {
        const a = line + col * 2;
        const [i0, i1, i2, i3] = [ids[a], ids[a + 1], ids[a + fineW], ids[a + fineW + 1]];
        const [s0, s1, s2, s3] = [i0 < 0 ? -1 : s[i0], i1 < 0 ? -1 : s[i1], i2 < 0 ? -1 : s[i2], i3 < 0 ? -1 : s[i3]];
        let r = 0;
        let g = 0;
        let b = 0;
        let z: number;
        if (s0 === s1 && s0 === s2 && s0 === s3) {
          if (row % 2 === 1 && surfaceAbove[col] === s0) known = skyAbove[col];
          else if (col % 2 === 1 && surfaceAbove[col - 1] === s0) known = skyAbove[col - 1];
          else known = -1;
          z = shade(i0, col + 0.5, row + 0.5, (depth[a] + depth[a + 1] + depth[a + fineW] + depth[a + fineW + 1]) / 4);
          known = -1;
          skyAbove[col] = sky;
          surfaceAbove[col] = s0;
          [r, g, b] = out;
        } else {
          z = Infinity;
          surfaceAbove[col] = -2;
          const four = [i0, i1, i2, i3];
          const deep = [depth[a], depth[a + 1], depth[a + fineW], depth[a + fineW + 1]];
          for (let k = 0; k < 4; k += 1) {
            z = Math.min(z, shade(four[k], col + 0.5 + SUB[k][0], row + 0.5 + SUB[k][1], deep[k]));
            r += Math.min(3, out[0]) / 4; g += Math.min(3, out[1]) / 4; b += Math.min(3, out[2]) / 4;
          }
        }
        far[row * W + col] = z;
        const o = (row * W + col) * 4;
        const grey = (0.2126 * r + 0.7152 * g + 0.0722 * b) * SOBER;
        saida[o] = TONE[(clamp((r * (1 - SOBER) + grey) / 4) * CURVE) | 0];
        saida[o + 1] = TONE[(clamp((g * (1 - SOBER) + grey) / 4) * CURVE) | 0];
        saida[o + 2] = TONE[(clamp((b * (1 - SOBER) + grey) / 4) * CURVE) | 0];
        saida[o + 3] = 255;
      }
    }
  }
  if (fumaca.length > 0) cobrirDeFumaca(fumaca, vista, far, saida);
  if (foco) desfocar(vista, far, saida, foco);
  return far;
}

// What stands well before or behind the thing looked at goes soft, as under a lens close to a model.
function desfocar(vista: Vista, far: Float32Array, saida: Uint8ClampedArray, foco: number) {
  const {largura: W, altura: H} = vista;
  const [w, h] = [Math.ceil(W / COARSE), Math.ceil(H / COARSE)];
  let small = new Float32Array(w * h * 3);
  for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) {
    for (let c = 0; c < 3; c += 1) {
      let sum = 0;
      for (const [dx, dy] of [[0, 0], [2, 0], [0, 2], [2, 2]]) sum += saida[(Math.min(H - 1, j * COARSE + dy) * W + Math.min(W - 1, i * COARSE + dx)) * 4 + c];
      small[(j * w + i) * 3 + c] = sum / 4;
    }
  }
  for (const [step, line, count, length] of [[3, w * 3, h, w], [w * 3, 3, w, h], [3, w * 3, h, w], [w * 3, 3, w, h]]) {
    const next = new Float32Array(small.length);
    for (let n = 0; n < count; n += 1) for (let c = 0; c < 3; c += 1) {
      const start = n * line + c;
      const read = (k: number) => small[start + Math.max(0, Math.min(length - 1, k)) * step];
      let sum = 0;
      for (let k = -BLUR; k <= BLUR; k += 1) sum += read(k);
      for (let k = 0; k < length; k += 1) { next[start + k * step] = sum / (2 * BLUR + 1); sum += read(k + BLUR + 1) - read(k - BLUR); }
    }
    small = next;
  }
  for (let row = 0; row < H; row += 1) {
    const gy = clamp((row + 0.5) / COARSE - 0.5, 0, h - 1.001);
    const iy = gy | 0;
    const fy = gy - iy;
    const down = iy + 1 < h ? w * 3 : 0;
    for (let col = 0; col < W; col += 1) {
      const z = far[row * W + col];
      const k = z > foco ? clamp((1 - foco / z - 0.3) * 1.6, 0, 0.8) : clamp((foco / z - 1.7) * 0.9, 0, 0.9);
      if (k <= 0.01) continue;
      const gx = clamp((col + 0.5) / COARSE - 0.5, 0, w - 1.001);
      const ix = gx | 0;
      const fx = gx - ix;
      const a = (iy * w + ix) * 3;
      const o = (row * W + col) * 4;
      for (let c = 0; c < 3; c += 1) {
        const soft = (small[a + c] * (1 - fx) + small[a + 3 + c] * fx) * (1 - fy) + (small[a + down + c] * (1 - fx) + small[a + down + 3 + c] * fx) * fy;
        saida[o + c] += (soft - saida[o + c]) * k;
      }
    }
  }
}

const COARSE = 4;
const BLUR = 2;
// Smoke, dust and flames are soft: drawn small, each puff hidden by what stands before it. A flame is a
// tall puff that narrows to its tip.
const TALL = 2.3;
function cobrirDeFumaca(fumaca: Fumaca[], vista: Vista, far: Float32Array, saida: Uint8ClampedArray) {
  const [w, h] = [Math.ceil(vista.largura / COARSE), Math.ceil(vista.altura / COARSE)];
  const soft = new Float32Array(w * h * 4);
  const placed = fumaca.map((puff) => ({puff, at: vista.projetar(puff.em)})).filter(({at}) => at[2] > NEAR * 4).sort((a, b) => b.at[2] - a.at[2]);
  for (const {puff, at: [cx, cy, z]} of placed) {
    const radius = ((puff.raio / z) * vista.escala) / COARSE;
    const high = radius * (puff.chama ? TALL : 1);
    const [mx, my] = [cx / COARSE, cy / COARSE];
    const seed = puff.em[0] * 3.1 + puff.em[2] * 1.7;
    for (let j = Math.max(0, Math.floor(my - high)); j <= Math.min(h - 1, Math.ceil(my + high)); j += 1) {
      for (let i = Math.max(0, Math.floor(mx - radius)); i <= Math.min(w - 1, Math.ceil(mx + radius)); i += 1) {
        const uy = (j + 0.5 - my) / high;
        const ux = ((i + 0.5 - mx) / radius) * (puff.chama ? 1.5 - 0.7 * uy : 1);
        const r2 = ux * ux + uy * uy;
        if (r2 >= 1) continue;
        const behind = far[Math.min(vista.altura - 1, j * COARSE + 2) * vista.largura + Math.min(vista.largura - 1, i * COARSE + 2)];
        const clear = clamp((behind - z) / (puff.raio * 0.9) + 0.35);
        if (clear <= 0) continue;
        const cloud = manchas(ux * 2.2 + seed, uy * 2.2 - seed) * 0.65 + manchas(ux * 5 - seed, uy * 5 + seed) * 0.35;
        const a = clamp((1 - r2) * (0.35 + 1.1 * cloud) * puff.densidade * clear);
        const o = (j * w + i) * 4;
        const light = puff.chama ? 1 : 0.75 + 0.6 * clamp(-uy * 0.6 - ux * 0.35 + 0.25);
        for (let c = 0; c < 3; c += 1) soft[o + c] = soft[o + c] * (1 - a) + puff.cor[c] * light * a;
        soft[o + 3] = soft[o + 3] * (1 - a) + a;
      }
    }
  }
  for (let row = 0; row < vista.altura; row += 1) {
    const gy = clamp((row + 0.5) / COARSE - 0.5, 0, h - 1.001);
    const iy = gy | 0;
    const fy = gy - iy;
    for (let col = 0; col < vista.largura; col += 1) {
      const gx = clamp((col + 0.5) / COARSE - 0.5, 0, w - 1.001);
      const ix = gx | 0;
      const fx = gx - ix;
      const a = (iy * w + ix) * 4;
      const below = iy + 1 < h ? a + w * 4 : a;
      const at = (c: number) => (soft[a + c] * (1 - fx) + soft[a + 4 + c] * fx) * (1 - fy) + (soft[below + c] * (1 - fx) + soft[below + 4 + c] * fx) * fy;
      const cover = at(3);
      const o = (row * vista.largura + col) * 4;
      const [r, g, b] = [at(0), at(1), at(2)];
      if (cover <= 0.002 && r + g + b <= 0.002) continue;
      saida[o] = saida[o] * (1 - cover) + r * 255;
      saida[o + 1] = saida[o + 1] * (1 - cover) + g * 255;
      saida[o + 2] = saida[o + 2] * (1 - cover) + b * 255;
    }
  }
}

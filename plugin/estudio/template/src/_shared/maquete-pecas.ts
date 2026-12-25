import {Cenario, Fumaca, Luz, Malha, Material, Ponto, Rgb, Superficie, Vec, linear, manchas, vec} from './maquete-motor';
import type {Estado} from './palco';

// The pieces a maquette file names, in metres: x to the right, z towards whoever looks, y up, and
// every `tamanho` as [width, depth, height]. A piece
// with no `base` stands on the ground, or on the terrain when there is one.

type Chao = [number, number];
type Comum = {id?: string; cor?: string; base?: number; giro?: number};
type Nuvem = {forma: 'fumaca' | 'fogo' | 'poeira'; em: Vec; tamanho: Vec; forca?: number};
const isNuvem = (peca: Peca): peca is Comum & Nuvem => peca.forma === 'fumaca' || peca.forma === 'fogo' || peca.forma === 'poeira';
export type Peca = Comum & (
  | {forma: 'bloco'; em: Chao; tamanho: Vec; andares?: number; janelas?: boolean | 'acesas'; vao?: number; chamas?: [number, number]}
  | {forma: 'casa'; em: Chao; tamanho: Vec; telhado?: string}
  | {forma: 'prisma'; pontos: Chao[]; altura: number}
  | {forma: 'muro'; pontos: Chao[]; altura: number; largura: number; topo?: number}
  | {forma: 'agua'; pontos: Chao[]; nivel: number}
  | {forma: 'cilindro'; em: Chao; raio: number; altura: number; topo?: number}
  | {forma: 'barra' | 'escada'; de: Vec; ate: Vec; largura: number}
  | {forma: 'caminho'; pontos: Chao[]; largura: number; sobre?: number}
  | {forma: 'arvores'; em: Chao; raio: number; quantas: number; altura?: number}
  | {forma: 'pessoas'; em: Chao; espalhar?: Chao; quantas: number}
  | {forma: 'veiculo'; tipo: 'carro' | 'caminhao' | 'onibus' | 'bombeiros'; em: Chao}
  | {forma: 'barco'; em: Chao; comprimento: number}
  | {forma: 'vizinhanca'; em?: Chao; lado: number; quadra?: number; altura?: Chao; vazio?: Vec[]; casas?: boolean}
  | Nuvem
);
export type Terreno = {lado: number; relevo?: {em: Chao; raio: number; altura: number}[]; vale?: {pontos: Chao[]; largura: number; fundo: number}; cor?: string};
export type MaqueteFile = {ambiente?: 'dia' | 'noite' | 'tarde'; sol?: [number, number]; terreno?: Terreno; pecas: Peca[]};

const CORES: Record<string, string> = {
  gesso: '#B9B2A6', branco: '#E6DDCB', concreto: '#9C968B', tijolo: '#99604A', telha: '#9A5E47', madeira: '#86684C', metal: '#8D8B86', asfalto: '#4A4844', terra: '#8C735A', lama: '#6E4B34',
  areia: '#C4B492', mata: '#69734F', vidro: '#2B3A44', preto: '#1C1B1A', vermelho: '#AF2B22', amarelo: '#CFA136', azul: '#44617C', agua: '#24424D',
};
const AMBIENTES = {
  dia: {luz: {sol: [0.75, 0.62, 0.55], forca: 2.7, ceu: 0.8, corDoSol: [1, 0.88, 0.7], corDoCeu: [0.78, 0.9, 1.12]}, chao: '#A39B8D', fundo: '#B9B2A5'},
  tarde: {luz: {sol: [0.85, 0.3, 0.42], forca: 3, ceu: 0.55, corDoSol: [1, 0.66, 0.38], corDoCeu: [0.72, 0.8, 1.15]}, chao: '#8F8474', fundo: '#A58F78'},
  noite: {luz: {sol: [0.4, 0.8, 0.45], forca: 1.0, ceu: 0.34, corDoSol: [0.78, 0.88, 1.1], corDoCeu: [0.66, 0.78, 1.04]}, chao: '#6A6C70', fundo: '#262B33'},
} as const;

export const cenarioDe = ({ambiente = 'dia', sol, terreno, pecas}: MaqueteFile): {luz: Luz; cenario: Cenario; tamanho: number} => {
  const {luz, chao, fundo} = AMBIENTES[ambiente];
  const size = terreno ? terreno.lado / 2 : Math.max(40, ...pecas.map((peca) => ('lado' in peca ? peca.lado / 2 : 'em' in peca ? Math.hypot(peca.em[0], peca.em[peca.em.length - 1]) + 20 : 0)));
  const towards = sol ? ([Math.sin((sol[0] * Math.PI) / 180) * Math.cos((sol[1] * Math.PI) / 180), Math.sin((sol[1] * Math.PI) / 180), Math.cos((sol[0] * Math.PI) / 180) * Math.cos((sol[1] * Math.PI) / 180)] as Vec) : ([...luz.sol] as Vec);
  return {
    luz: {...luz, sol: towards, corDoSol: [...luz.corDoSol], corDoCeu: [...luz.corDoCeu]},
    cenario: {chao: linear(chao), fundo: linear(fundo), perto: size * (terreno ? 0.72 : 0.9), longe: size * (terreno ? 0.98 : 1.9), centro: [0, 0, 0], alturaDoChao: alturaDe(terreno), temTerreno: Boolean(terreno)},
    tamanho: size,
  };
};

const distanceTo = (x: number, z: number, line: Chao[]) => {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i += 1) {
    const [ax, az] = line[i];
    const [dx, dz] = [line[i + 1][0] - ax, line[i + 1][1] - az];
    const f = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * f, z - az - dz * f));
  }
  return best;
};

export const alturaDe = (terreno?: Terreno) => (x: number, z: number) => {
  if (!terreno) return 0;
  let y = 0;
  for (const {em, raio, altura} of terreno.relevo ?? []) y += altura * Math.exp(-(((x - em[0]) ** 2 + (z - em[1]) ** 2) / (raio * raio)));
  const rough = terreno.lado / 26;
  y += (manchas(x / rough, z / rough) - 0.5) * terreno.lado * 0.012;
  if (terreno.vale) {
    const {pontos, largura, fundo} = terreno.vale;
    const k = Math.exp(-((distanceTo(x, z, pontos) / (largura / 2)) ** 2.4));
    y = y * (1 - k * 0.75) - fundo * k;
  }
  return y;
};

const dice = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const mixColor = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

type Lugar = {em: Vec; giro: Vec; sobe: number}; // where a piece stands, how it is turned, how much of its height is up
class Obra {
  malha: Malha = {p: [], n: [], t: [], s: [], superficies: []};

  lugar: Lugar = {em: [0, 0, 0], giro: [0, 0, 0], sobe: 1};

  fina = false;

  noMundo([x, y, z]: Vec, isPoint = true): Vec {
    const {em, giro, sobe} = this.lugar;
    let q: Vec = [x, isPoint ? y * sobe : y, z];
    for (const [axis, a, b] of [[2, 0, 1], [0, 1, 2], [1, 2, 0]] as const) {
      const angle = (giro[axis] * Math.PI) / 180;
      if (angle === 0) continue;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const [qa, qb] = [q[a], q[b]];
      q = [...q];
      q[a] = qa * c - qb * s;
      q[b] = qa * s + qb * c;
    }
    return isPoint ? vec.mais(q, em) : q;
  }

  face(points: Vec[], material: Material, largura = 1) {
    const {malha} = this;
    const world = points.map((point) => this.noMundo(point));
    const n = vec.um(vec.cruz(vec.menos(world[1], world[0]), vec.menos(world[2], world[0])));
    this.superficie({n, u: vec.um(vec.menos(world[1], world[0])), o: world[0], material, lisa: false, largura});
    const first = malha.p.length / 3;
    world.forEach((q) => { malha.p.push(...q); malha.n.push(...n); });
    for (let i = 1; i + 1 < world.length; i += 1) this.triangulo(first, first + i, first + i + 1);
  }

  superficie(superficie: Superficie) { this.malha.superficies.push({...superficie, fina: this.fina}); }

  triangulo(a: number, b: number, c: number) { this.malha.t.push(a, b, c); this.malha.s.push(this.malha.superficies.length - 1); }

  caixa([x, y, z]: Vec, [w, h, d]: Vec, material: Material, topo = material) {
    const [a, b, c, e, y1] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2, y + h];
    this.face([[a, y, e], [b, y, e], [b, y1, e], [a, y1, e]], material, w);
    this.face([[b, y, c], [a, y, c], [a, y1, c], [b, y1, c]], material, w);
    this.face([[b, y, e], [b, y, c], [b, y1, c], [b, y1, e]], material, d);
    this.face([[a, y, c], [a, y, e], [a, y1, e], [a, y1, c]], material, d);
    this.face([[a, y1, e], [b, y1, e], [b, y1, c], [a, y1, c]], topo, w);
  }

  // A round body: rings of points joined, each with the way it faces, so it is shaded round.
  torno(aneis: [number, number][], centro: Vec, material: Material, lados = 14) {
    const {malha} = this;
    this.superficie({n: [0, 1, 0], u: [1, 0, 0], o: this.noMundo(centro), material, lisa: true, largura: 1});
    const first = malha.p.length / 3;
    aneis.forEach(([raio, y], ring) => {
      const [before, after] = [aneis[Math.max(0, ring - 1)], aneis[Math.min(aneis.length - 1, ring + 1)]];
      const [slopeR, slopeY] = [after[0] - before[0], after[1] - before[1]];
      const length = Math.hypot(slopeR, slopeY) || 1;
      for (let k = 0; k < lados; k += 1) {
        const angle = (k / lados) * Math.PI * 2;
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        malha.p.push(...this.noMundo([centro[0] + c * raio, centro[1] + y, centro[2] + s * raio]));
        malha.n.push(...this.noMundo([(c * slopeY) / length, -slopeR / length, (s * slopeY) / length], false));
      }
    });
    for (let ring = 0; ring + 1 < aneis.length; ring += 1) for (let k = 0; k < lados; k += 1) {
      const [a, b] = [first + ring * lados + k, first + ring * lados + ((k + 1) % lados)];
      this.triangulo(a, b, b + lados);
      this.triangulo(a, b + lados, a + lados);
    }
  }

  barra(de: Vec, ate: Vec, largura: number, material: Material) {
    const along = vec.um(vec.menos(ate, de));
    const side = vec.um(vec.cruz(Math.abs(along[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], along));
    const other = vec.cruz(along, side);
    const corner = (from: Vec, i: number, j: number) => vec.mais(from, vec.mais(vec.vezes(side, (i * largura) / 2), vec.vezes(other, (j * largura) / 2)));
    for (const [i, j, k, l] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) this.face([corner(de, i, j), corner(de, k, l), corner(ate, k, l), corner(ate, i, j)], material);
  }
}

const cutPolygon = (points: Chao[]): [number, number, number][] => {
  const turn = points.reduce((sum, [x, z], i) => { const [nx, nz] = points[(i + 1) % points.length]; return sum + x * nz - nx * z; }, 0) > 0 ? 1 : -1;
  const left = points.map((_, i) => i);
  const triangles: [number, number, number][] = [];
  const cross = (a: Chao, b: Chao, c: Chao) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * turn;
  for (let guard = points.length * points.length; left.length > 3 && guard > 0; guard -= 1) {
    const ear = left.findIndex((_, i) => {
      const [a, b, c] = [left.at(i - 1)!, left[i], left[(i + 1) % left.length]].map((at) => points[at]);
      return cross(a, b, c) > 0 && !left.some((at) => { const q = points[at]; return q !== a && q !== b && q !== c && cross(a, b, q) >= 0 && cross(b, c, q) >= 0 && cross(c, a, q) >= 0; });
    });
    if (ear < 0) break;
    triangles.push([left.at(ear - 1)!, left[ear], left[(ear + 1) % left.length]]);
    left.splice(ear, 1);
  }
  return left.length === 3 ? [...triangles, [left[0], left[1], left[2]]] : triangles;
};

// A smooth line through the points, one point every `passo` metres or so.
export const alisada = (points: Chao[], passo: number): Chao[] => {
  if (points.length < 3) return points;
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))];
  return points.slice(0, -1).flatMap((from, i) => {
    const [a, c, d] = [at(i - 1), at(i + 1), at(i + 2)];
    const steps = Math.max(2, Math.ceil(Math.hypot(c[0] - from[0], c[1] - from[1]) / passo));
    return Array.from({length: steps + (i === points.length - 2 ? 1 : 0)}, (_, k) => {
      const t = k / steps;
      const curve = (n: 0 | 1) => 0.5 * (2 * from[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * from[n] + 4 * c[n] - d[n]) * t * t + (3 * from[n] - a[n] - 3 * c[n] + d[n]) * t ** 3);
      return [curve(0), curve(1)] as Chao;
    });
  });
};

export const cortada = (points: Chao[], share: number): Chao[] => {
  const lengths = points.slice(1).map(([x, z], i) => Math.hypot(x - points[i][0], z - points[i][1]));
  let left = lengths.reduce((sum, length) => sum + length, 0) * share;
  const kept: Chao[] = [points[0]];
  for (let i = 0; i < lengths.length && left > 0; i += 1) {
    const f = Math.min(1, left / (lengths[i] || 1));
    kept.push([points[i][0] + (points[i + 1][0] - points[i][0]) * f, points[i][1] + (points[i + 1][1] - points[i][1]) * f]);
    left -= lengths[i];
  }
  return kept;
};

export type Ancora = {centro: Vec; raio: number; topo: Vec};
export type Montagem = {malha: Malha; ancora: Map<string, Ancora>};
type EstadoDaPeca = (peca: Peca) => Estado;
// How tall something may be at a place of the ground without hiding what the camera is looking at.
export type Limite = (x: number, z: number, raio: number) => number;
type Pedido = {arquivo: MaqueteFile; estadoDaPeca: EstadoDaPeca; destaque: Rgb; limite?: Limite};

const box = ([w, d, h]: Vec): Vec => [w, h, d];

// The upright faces around an outline of the ground, each with its width.
const sidesOf = (pontos: Chao[], foot: number, top: number) => pontos.map(([x, z], i): [Vec[], number] => {
  const [nx, nz] = pontos[(i + 1) % pontos.length];
  return [[[x, foot, z], [nx, foot, nz], [nx, top, nz], [x, top, z]], Math.hypot(nx - x, nz - z)];
});

export function montar({arquivo, estadoDaPeca, destaque, limite}: Pedido): Montagem {
  const obra = new Obra();
  const ancora: Montagem['ancora'] = new Map();
  const chao = alturaDe(arquivo.terreno);
  const night = arquivo.ambiente === 'noite';
  if (arquivo.terreno) erguerTerreno(obra, arquivo.terreno, chao);

  arquivo.pecas.forEach((peca, order) => {
    const estado = estadoDaPeca(peca);
    const {presente, crescido} = estado;
    const before = obra.malha.p.length;
    const paint = (name: string, extra: Partial<Material> = {}): Material => {
      const own = name === 'destaque' ? destaque : linear(CORES[name] ?? CORES.gesso);
      const marked = estado.andares ? 0 : estado.realce;
      return {...extra, cor: mixColor(mixColor(own, linear(CORES.gesso), estado.apagado * 0.85), destaque, marked), ...(marked > 0 ? {aceso: marked * 0.18} : {})};
    };
    if (isNuvem(peca)) {
      if (peca.id) ancora.set(peca.id, {centro: vec.mais(peca.em, estado.por), raio: Math.max(...peca.tamanho) / 2, topo: vec.mais(vec.mais(peca.em, estado.por), [0, peca.tamanho[2] / 2, 0])});
      return;
    }
    if (presente <= 0.001) return;
    const where: Chao = 'em' in peca && peca.em ? [peca.em[0], peca.em[peca.em.length - 1]] : [0, 0];
    const base = peca.base ?? ('em' in peca && peca.em && peca.em.length === 2 ? chao(...where) : 0);
    obra.fina = false;
    obra.lugar = {em: vec.mais([where[0], base, where[1]], estado.por), giro: vec.mais([0, -(peca.giro ?? 0), 0], estado.giro), sobe: presente * crescido};
    const loose = () => { obra.lugar = {em: estado.por, giro: [0, 0, 0], sobe: 1}; };

    if (peca.forma === 'bloco') {
      const andares = peca.andares ?? Math.max(1, Math.round(peca.tamanho[2] / 3.2));
      const wall = paint(peca.cor ?? 'branco', peca.janelas === false ? {} : {padrao: {
        andar: (peca.tamanho[2] / andares) * obra.lugar.sobe, vao: peca.vao ?? 2.4, base: base + estado.por[1], claro: peca.janelas === 'acesas' || (night && peca.janelas !== undefined), vidro: 1 - estado.apagado * 0.75,
        ...(estado.andares ? {marcados: estado.andares, marca: destaque, quanto: estado.realce} : {}),
        ...(estado.chamas ?? peca.chamas ? {chamas: estado.chamas ?? peca.chamas} : {}),
      }});
      obra.caixa([0, 0, 0], box(peca.tamanho), wall, paint(peca.cor ?? 'branco', {}));
      if (peca.tamanho[2] > 9) obra.caixa([peca.tamanho[0] * 0.12, peca.tamanho[2], 0], [peca.tamanho[0] * 0.3, Math.min(3.4, peca.tamanho[2] * 0.08), peca.tamanho[1] * 0.35], paint(peca.cor ?? 'branco'));
    }
    if (peca.forma === 'casa') casa(obra, peca.tamanho, paint(peca.cor ?? 'branco', {padrao: {andar: peca.tamanho[2], vao: 2.6, base: base + estado.por[1], claro: night, vidro: 0.8}}), paint(peca.telhado ?? 'telha'));
    if (peca.forma === 'cilindro') {
      const top = peca.topo ?? peca.raio;
      const material = paint(peca.cor ?? 'concreto');
      obra.torno([[peca.raio, 0], [top, peca.altura]], [0, 0, 0], material, 28);
      const ring = Array.from({length: 28}, (_, k) => [Math.cos((k / 28) * Math.PI * 2) * top, peca.altura, Math.sin((k / 28) * Math.PI * 2) * top] as Vec);
      if (top > 0.05) obra.face(ring, material);
    }
    if (peca.forma === 'veiculo') veiculo(obra, peca.tipo, paint);
    if (peca.forma === 'barco') barco(obra, peca.comprimento, paint, peca.cor ?? 'branco', night, base + estado.por[1]);
    if (peca.forma === 'arvores') {
      const height = peca.altura ?? 7;
      for (let i = 0; i < peca.quantas; i += 1) {
        const [angle, far] = [dice(i, order) * Math.PI * 2, Math.sqrt(dice(i, order + 9)) * peca.raio];
        const [x, z] = [Math.cos(angle) * far, Math.sin(angle) * far];
        const h = height * (0.7 + 0.6 * dice(i, 4));
        const foot = chao(where[0] + x, where[1] + z) - base;
        obra.torno([[0, 0.25 * h], [0.24 * h, 0.4 * h], [0.27 * h, 0.62 * h], [0.17 * h, 0.88 * h], [0, h]], [x, foot, z], paint(peca.cor ?? 'mata', {manchas: 0.5}), 10);
        obra.torno([[0.035 * h, 0], [0.03 * h, 0.35 * h]], [x, foot, z], paint('madeira'), 5);
      }
    }
    if (peca.forma === 'pessoas') {
      const [w, d] = peca.espalhar ?? [6, 3];
      for (let i = 0; i < peca.quantas; i += 1) {
        const [x, z] = [(dice(i, order + 1) - 0.5) * w, (dice(i, order + 2) - 0.5) * d];
        const h = 1.62 + 0.22 * dice(i, 3);
        const foot = peca.base === undefined ? chao(where[0] + x, where[1] + z) - base : 0;
        const material = paint(peca.cor ?? 'preto');
        obra.torno([[0.13, 0], [0.2, 0.45 * h], [0.24, 0.72 * h], [0.12, 0.84 * h], [0, 0.85 * h]], [x, foot, z], material, 7);
        obra.torno([[0, 0.84 * h], [0.13, 0.9 * h], [0.12, 0.97 * h], [0, h]], [x, foot, z], material, 7);
      }
    }
    if (peca.forma === 'vizinhanca') vizinhanca(obra, peca, {where, order, chao, paint, night, por: estado.por, sobe: presente * crescido, limite});
    loose();
    if (peca.forma === 'prisma') {
      const foot = peca.base ?? Math.min(...peca.pontos.map(([x, z]) => chao(x, z)));
      const top = foot + peca.altura * presente * crescido;
      const material = paint(peca.cor ?? 'concreto');
      sidesOf(peca.pontos, foot, top).forEach(([side, width]) => obra.face(side, material, width));
      cutPolygon(peca.pontos).forEach((ear) => obra.face(ear.map((at) => [peca.pontos[at][0], top, peca.pontos[at][1]] as Vec), material));
    }
    if (peca.forma === 'agua') {
      const material = paint(peca.cor ?? 'agua', {agua: true});
      const bed = Math.min(peca.nivel, peca.base ?? Math.min(...peca.pontos.map(([x, z]) => chao(x, z))));
      const level = bed + (peca.nivel - bed) * presente * crescido;
      cutPolygon(peca.pontos).forEach((ear) => obra.face(ear.map((at) => [peca.pontos[at][0], level, peca.pontos[at][1]] as Vec), material));
      // Above its bed the water has sides, so a flood on open ground is a body and not a floating sheet.
      if (level > bed) sidesOf(peca.pontos, bed, level).forEach(([side, width]) => obra.face(side, material, width));
    }
    if (peca.forma === 'muro') muro(obra, peca, peca.base ?? Math.min(...peca.pontos.map(([x, z]) => chao(x, z))), presente * crescido, paint(peca.cor ?? 'concreto', {manchas: 0.18}));
    if (peca.forma === 'caminho') caminho(obra, peca, chao, presente * crescido, paint(peca.cor ?? 'destaque', peca.cor === 'agua' ? {agua: true} : {manchas: peca.cor ? 0.35 : 0}));
    if (peca.forma === 'barra' || peca.forma === 'escada') {
      obra.fina = true;
      const tip = vec.mais(peca.de, vec.vezes(vec.menos(peca.ate, peca.de), presente * crescido));
      const material = paint(peca.cor ?? 'metal', {brilho: 0.3});
      if (peca.forma === 'barra') obra.barra(peca.de, tip, peca.largura, material);
      else escada(obra, peca.de, tip, peca.largura, material);
      if (peca.id) ancora.set(peca.id, {centro: vec.mais(vec.vezes(vec.mais(peca.de, tip), 0.5), estado.por), raio: Math.hypot(...vec.menos(peca.ate, peca.de)) / 2, topo: vec.mais(tip, estado.por)});
    }
    if (peca.id && !ancora.has(peca.id)) ancora.set(peca.id, cercado(obra.malha.p, before));
  });
  return {malha: obra.malha, ancora};
}

// Smoke, dust and fire, which move on every frame.
export function nuvens(arquivo: MaqueteFile, estadoDaPeca: EstadoDaPeca, segundo: number): {fumaca: Fumaca[]; pontos: Ponto[]} {
  const fumaca: Fumaca[] = [];
  const pontos: Ponto[] = [];
  arquivo.pecas.forEach((peca, order) => {
    if (!isNuvem(peca)) return;
    const {presente, crescido, por} = estadoDaPeca(peca);
    if (presente > 0.001) soltar(peca, {order, segundo, quanto: presente * crescido, por, fumaca, pontos});
  });
  return {fumaca, pontos};
}

// The room a piece takes, for the camera to frame it and a name to hang on it.
function cercado(p: number[], from: number) {
  let low: Vec = [Infinity, Infinity, Infinity];
  let high: Vec = [-Infinity, -Infinity, -Infinity];
  for (let i = from; i < p.length; i += 3) {
    low = [Math.min(low[0], p[i]), Math.min(low[1], p[i + 1]), Math.min(low[2], p[i + 2])];
    high = [Math.max(high[0], p[i]), Math.max(high[1], p[i + 1]), Math.max(high[2], p[i + 2])];
  }
  const centro = vec.vezes(vec.mais(low, high), 0.5);
  return {centro, raio: Math.hypot(...vec.menos(high, low)) / 2, topo: [centro[0], high[1], centro[2]] as Vec};
}

function erguerTerreno(obra: Obra, terreno: Terreno, chao: (x: number, z: number) => number) {
  const {malha} = obra;
  const cells = 150;
  const step = terreno.lado / cells;
  obra.lugar = {em: [0, 0, 0], giro: [0, 0, 0], sobe: 1};
  obra.superficie({n: [0, 1, 0], u: [1, 0, 0], o: [0, 0, 0], material: {cor: linear(CORES[terreno.cor ?? 'mata']), manchas: 0.5, terra: linear(CORES.terra)}, lisa: true, largura: 1});
  const first = malha.p.length / 3;
  for (let j = 0; j <= cells; j += 1) for (let i = 0; i <= cells; i += 1) {
    const [x, z] = [-terreno.lado / 2 + i * step, -terreno.lado / 2 + j * step];
    malha.p.push(x, chao(x, z), z);
    malha.n.push(...vec.um([chao(x - step, z) - chao(x + step, z), 2 * step, chao(x, z - step) - chao(x, z + step)]));
  }
  for (let j = 0; j < cells; j += 1) for (let i = 0; i < cells; i += 1) {
    const at = first + j * (cells + 1) + i;
    obra.triangulo(at, at + 1, at + cells + 2);
    obra.triangulo(at, at + cells + 2, at + cells + 1);
  }
}

function casa(obra: Obra, [w, d, h]: Vec, wall: Material, roof: Material) {
  obra.caixa([0, 0, 0], [w, h, d], wall);
  const along = w >= d;
  const [length, depth] = along ? [w, d] : [d, w];
  const at = (x: number, y: number, z: number): Vec => (along ? [x, y, z] : [z, y, x]);
  const [rise, eave] = [depth * 0.32, 0.45];
  const [l, e, drop] = [length / 2 + eave, depth / 2 + eave, (rise * eave) / (depth / 2)];
  for (const side of [-1, 1]) {
    obra.face([at(-l, h - drop, side * e), at(l, h - drop, side * e), at(l, h + rise, 0), at(-l, h + rise, 0)], roof);
    obra.face([at((side * length) / 2, h, -depth / 2), at((side * length) / 2, h, depth / 2), at((side * length) / 2, h + rise, 0)], {...wall, padrao: undefined});
  }
}

type Tinta = (name: string, extra?: Partial<Material>) => Material;
const VEICULOS = {carro: ['azul', 4.2, 1.7, 1.4], caminhao: ['amarelo', 8, 2.4, 3], onibus: ['amarelo', 11, 2.5, 3.1], bombeiros: ['vermelho', 9, 2.5, 3]} as const;
function veiculo(obra: Obra, tipo: keyof typeof VEICULOS, paint: Tinta) {
  const [cor, l, w, h] = VEICULOS[tipo];
  const body = paint(cor, {brilho: 0.5});
  const glass = paint('vidro', {brilho: 0.8});
  const wheel = Math.min(0.5, h * 0.22);
  if (tipo === 'carro') { obra.caixa([0, wheel * 0.7, 0], [l, h * 0.42, w], body); obra.caixa([-0.2, wheel * 0.7 + h * 0.42, 0], [l * 0.52, h * 0.34, w * 0.88], glass, body); }
  else if (tipo === 'onibus') { obra.caixa([0, wheel, 0], [l, h * 0.42, w], body); obra.caixa([0, wheel + h * 0.42, 0], [l * 0.99, h * 0.26, w * 0.97], glass); obra.caixa([0, wheel + h * 0.68, 0], [l, h * 0.14, w], body); }
  else {
    obra.caixa([-l * 0.13, wheel, 0], [l * 0.72, h * 0.6, w], body);
    obra.caixa([l * 0.37, wheel, 0], [l * 0.25, h * 0.45, w], body);
    obra.caixa([l * 0.37, wheel + h * 0.45, 0], [l * 0.23, h * 0.32, w * 0.94], glass, body);
  }
  for (const x of tipo === 'carro' ? [-0.3, 0.3] : [-0.36, -0.2, 0.36]) for (const side of [-1, 1]) obra.caixa([x * l, 0, side * (w / 2 - 0.12)], [wheel * 1.9, wheel * 1.9, 0.34], paint('preto'));
}

function barco(obra: Obra, l: number, paint: Tinta, cor: string, night: boolean, base: number) {
  const [w, h] = [l * 0.24, l * 0.11];
  const outline = (inset: number): Chao[] => [[-0.5, -0.4], [0.18, -0.5], [0.4, -0.3], [0.5, 0], [0.4, 0.3], [0.18, 0.5], [-0.5, 0.4]].map(([x, z]) => [x * l * (1 - inset * 0.25), z * w * (1 - inset)]);
  const [low, high] = [outline(0.45), outline(0)];
  const hull = paint(cor, {brilho: 0.4});
  low.forEach((a, i) => { const n = (i + 1) % low.length; obra.face([[a[0], -h * 0.45, a[1]], [low[n][0], -h * 0.45, low[n][1]], [high[n][0], h * 0.55, high[n][1]], [high[i][0], h * 0.55, high[i][1]]], hull); });
  obra.face(low.map(([x, z]) => [x, -h * 0.45, z] as Vec), paint('vermelho'));
  obra.face(high.map(([x, z]) => [x, h * 0.55, z] as Vec), paint('madeira'));
  const cabin = (level: number): Material => paint(cor, {padrao: {andar: h * 0.8, vao: l * 0.05, base: base + h * 0.55 + level * h * 0.8, claro: night, vidro: 0.9}});
  obra.caixa([-l * 0.06, h * 0.55, 0], [l * 0.62, h * 0.8, w * 0.72], cabin(0), paint('madeira'));
  obra.caixa([l * 0.04, h * 1.35, 0], [l * 0.26, h * 0.7, w * 0.56], cabin(1), paint(cor));
}

type Bairro = {where: Chao; order: number; chao: (x: number, z: number) => number; paint: Tinta; night: boolean; por: Vec; sobe: number; limite?: Limite};
function vizinhanca(obra: Obra, peca: Extract<Peca, {forma: 'vizinhanca'}>, {where, order, chao, paint, night, por, sobe, limite}: Bairro) {
  const step = peca.quadra ?? (peca.casas ? 13 : 24);
  const [least, most] = peca.altura ?? (peca.casas ? [3, 4.5] : [8, 45]);
  const count = Math.floor(peca.lado / 2 / step);
  const cor = peca.cor ?? 'gesso';
  for (let i = -count; i <= count; i += 1) for (let j = -count; j <= count; j += 1) {
    const seed = order * 31;
    const [x, z] = [where[0] + (i + 0.4 * (dice(i + seed, j) - 0.5)) * step, where[1] + (j + 0.4 * (dice(j, i + seed) - 0.5)) * step];
    if ((peca.vazio ?? []).some(([cx, cz, raio]) => Math.hypot(x - cx, z - cz) < raio) || dice(i * 7, j * 3 + seed) > 0.94) continue;
    const [w, d] = [step * (0.5 + 0.26 * dice(i, j + 9)), step * (0.5 + 0.26 * dice(i + 4, j))];
    const base = chao(x, z) - (peca.casas ? 0.4 : 0);
    const tall = least + (most - least) * dice(i * 3 + seed, j * 7) ** 1.8;
    const room = (limite?.(x, z, Math.hypot(w, d) / 2) ?? Infinity) - base;
    if (room < least * 0.6) continue;
    const h = Math.min(tall, room);
    obra.lugar = {em: vec.mais([x, base, z], por), giro: [0, peca.casas ? (dice(i, j + 50) - 0.5) * 30 : 0, 0], sobe};
    if (peca.casas) { casa(obra, [w, d, h], paint(cor, {padrao: {andar: h, vao: 2.8, base, claro: night && dice(i, j) > 0.5, vidro: 0.6}}), paint('telha')); continue; }
    obra.caixa([0, 0, 0], [w, h, d], paint(cor, {padrao: {andar: 3.2, vao: 3, base: base + por[1], claro: night, vidro: night ? 0.7 : 0.3}}), paint(cor));
    if (dice(i, j + 77) > 0.4) obra.caixa([w * 0.15, h, 0], [w * 0.35, 2.6, d * 0.3], paint(cor));
  }
}

function muro(obra: Obra, {pontos, altura, largura, topo = largura * 0.3}: Extract<Peca, {forma: 'muro'}>, base: number, up: number, material: Material) {
  const across = pontos.map((_, i): Chao => {
    const [a, b] = [pontos[Math.max(0, i - 1)], pontos[Math.min(pontos.length - 1, i + 1)]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
  });
  const at = (i: number, half: number, y: number): Vec => [pontos[i][0] + across[i][0] * half, y, pontos[i][1] + across[i][1] * half];
  const high = base + altura * up;
  const crest = largura / 2 - ((largura - topo) / 2) * up;
  for (let i = 0; i + 1 < pontos.length; i += 1) {
    for (const side of [-1, 1]) obra.face([at(i, (side * largura) / 2, base), at(i + 1, (side * largura) / 2, base), at(i + 1, side * crest, high), at(i, side * crest, high)], material);
    obra.face([at(i, -crest, high), at(i + 1, -crest, high), at(i + 1, crest, high), at(i, crest, high)], material);
  }
  for (const i of [0, pontos.length - 1]) obra.face([at(i, -largura / 2, base), at(i, largura / 2, base), at(i, crest, high), at(i, -crest, high)], material);
}

// A strip laid on the ground: a road or a route lies flat; a flow (thicker than half a metre) swells in
// the middle, sinks into the ground at its sides and ends in a rounded front.
const SHARES = [-1, -0.86, -0.6, -0.3, 0, 0.3, 0.6, 0.86, 1];
function caminho(obra: Obra, {pontos, largura, sobre = 0.35}: Extract<Peca, {forma: 'caminho'}>, chao: (x: number, z: number) => number, share: number, material: Material) {
  const line = cortada(alisada(pontos, Math.max(1.5, largura / 8)), share);
  if (line.length < 2) return;
  const {malha} = obra;
  const flow = sobre > 0.5;
  obra.superficie({n: [0, 1, 0], u: [1, 0, 0], o: [0, 0, 0], material, lisa: true, largura: 1});
  const first = malha.p.length / 3;
  const across = SHARES.length;
  const left = line.map(() => 0);
  for (let i = line.length - 2; i >= 0; i -= 1) left[i] = left[i + 1] + Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
  line.forEach(([x, z], i) => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [ax, az] = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
    const near = Math.min(1, left[i] / (largura * 0.5));
    const round = flow ? Math.sqrt(1 - (1 - near) ** 2) : 1;
    const y = chao(x, z);
    for (const side of SHARES) {
      const swell = flow ? sobre * (1.25 * (1 - side ** 4) * (0.25 + 0.75 * round) - 0.25) : sobre;
      malha.p.push(...vec.mais([x + ax * (largura / 2) * side * round, y + swell, z + az * (largura / 2) * side * round], obra.lugar.em));
      const lean = flow ? (sobre * 5 * side ** 3) / largura : 0;
      malha.n.push(...vec.um([ax * lean, 1, az * lean]));
    }
    if (i > 0) for (let k = 0; k + 1 < across; k += 1) { const at = first + i * across + k; obra.triangulo(at - across, at - across + 1, at + 1); obra.triangulo(at - across, at + 1, at); }
  });
}

function escada(obra: Obra, de: Vec, ate: Vec, largura: number, material: Material) {
  const along = vec.menos(ate, de);
  const length = Math.hypot(...along);
  if (length < 0.1) return;
  const side = vec.vezes(vec.um(vec.cruz(along, Math.abs(along[1]) / length > 0.98 ? [0, 0, 1] : [0, 1, 0])), largura / 2);
  const rail = Math.max(0.12, largura * 0.16);
  obra.barra(vec.mais(de, side), vec.mais(ate, side), rail, material);
  obra.barra(vec.menos(de, side), vec.menos(ate, side), rail, material);
  const rungs = Math.min(70, Math.floor(length / Math.max(0.5, largura * 0.7)));
  for (let k = 1; k <= rungs; k += 1) { const at = vec.mais(de, vec.vezes(along, k / (rungs + 1))); obra.barra(vec.mais(at, side), vec.menos(at, side), rail * 0.6, material); }
}

type Solta = {order: number; segundo: number; quanto: number; por: Vec; fumaca: Fumaca[]; pontos: Ponto[]};
const NUVENS = {fumaca: {cor: [0.07, 0.065, 0.06] as Rgb, sobe: 2.6, vida: 5}, poeira: {cor: [0.42, 0.32, 0.22] as Rgb, sobe: 0.7, vida: 4}, fogo: {cor: [1, 0.4, 0.07] as Rgb, sobe: 1.5, vida: 0.9}};
function soltar(peca: Nuvem, {order, segundo, quanto, por, fumaca, pontos}: Solta) {
  const {cor, sobe, vida} = NUVENS[peca.forma];
  const [w, d, h] = peca.tamanho;
  const size = Math.max(w, d, h * 0.4);
  const fire = peca.forma === 'fogo';
  const count = Math.round((fire ? 90 : 150) * Math.min(1, quanto) * Math.min(1.4, peca.forca ?? 1));
  for (let i = 0; i < count; i += 1) {
    const age = (dice(i, order + 3) + segundo / (vida * (0.7 + 0.6 * dice(i, 6)))) % 1;
    const [x, y, z] = [(dice(i, order + 5) - 0.5) * w, (dice(i, order + 7) - 0.5) * h, (dice(i, order + 9) - 0.5) * d];
    const drift = fire ? 0 : age * size * 0.7;
    const at: Vec = vec.mais(vec.mais(peca.em, por), [x - drift, y + age * size * (fire ? 0.12 : sobe), z + drift * 0.25 * Math.sin(i)]);
    if (fire) fumaca.push({em: at, raio: size * (0.03 + 0.035 * dice(i, 8)) * (1.1 - age * 0.6), cor: age < 0.4 ? mixColor([1, 0.82, 0.38], [1, 0.45, 0.07], age / 0.4) : mixColor([1, 0.45, 0.07], [0.62, 0.1, 0.02], (age - 0.4) / 0.6), densidade: 1.15 * (1 - age) * Math.min(1, age * 6), chama: true});
    else fumaca.push({em: at, raio: size * (0.13 + age * 0.36), cor, densidade: 0.5 * Math.min(1, age * 7) * (1 - age)});
  }
  if (fire && quanto > 0) for (const k of [-0.25, 0.25]) pontos.push({em: vec.mais(vec.mais(peca.em, por), [k * w, 0, d / 2 + size * 0.25]), cor: [1, 0.4, 0.1], forca: 5 * quanto * (0.85 + 0.15 * Math.sin(segundo * 17 + k * 30)), alcance: size * 1.6});
}

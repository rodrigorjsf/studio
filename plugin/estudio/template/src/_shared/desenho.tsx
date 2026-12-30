import React, {useLayoutEffect, useRef, useState} from 'react';
import {AbsoluteFill, random, useDelayRender, useVideoConfig} from 'remotion';
import {useSegundoDoVideo} from './deixas';
import {Escritos, NoPalco} from './escritos';
import {Kit, contrastRatio} from './kit';
import type {PalcoProps} from './maquete';
import {fontStyle} from './marca';
import {Passo, PassoNoTempo, alvosDe, antesDaConta, comNumero, estadoDe, quantoDe} from './palco';

// The explanatory drawing: an SVG drawn for one idea, its parts named by `id`, that a hand draws,
// strikes, moves and counts on as the narration goes, under a camera that goes to what is said. The
// line trembles a little, as ink drawn frame by frame does, so the picture is never still.

const ROOM = 1.16;
const TREMBLES_PER_SECOND = 7.5;
const TREMBLES = 6;
// The tremble carries a point up to half of this share of the frame's height, to any side.
const TREMBLE = 1 / 240;
const SHAPES = 'path, line, polyline, polygon, rect, circle, ellipse';
const LIVING = '[data-vivo]';
const PAPER = ['#F3ECDD', '#1C1917'] as const;

type Caixa = {x: number; y: number; w: number; h: number};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

const centreOf = ({x, y, w, h}: Caixa): [number, number] => [x + w / 2, y + h / 2];
const around = (boxes: Caixa[]): Caixa => {
  const [x, y] = [Math.min(...boxes.map((box) => box.x)), Math.min(...boxes.map((box) => box.y))];
  return {x, y, w: Math.max(...boxes.map((box) => box.x + box.w)) - x, h: Math.max(...boxes.map((box) => box.y + box.h)) - y};
};
// The view that holds a box, in the shape of the frame.
const viewOf = (box: Caixa, aspect: number, zoom = 1): Caixa => {
  const h = (Math.max(box.h, box.w / aspect) * ROOM) / zoom;
  const [cx, cy] = centreOf(box);
  return {x: cx - (h * aspect) / 2, y: cy - h / 2, w: h * aspect, h};
};

// The camera breathes and drifts by these shares of its view.
const BREATH = 0.012;
const DRIFT = 0.006;
// How far past the frame the drawing is laid, in pixels: at the edge the tremble then carries in more
// of the drawing, and never the paper behind it.
const bleedOf = (height: number) => Math.ceil((height * TREMBLE) / 2) + 1;
// The share of the drawing a view may take, so that its breath, its drift and the bleed stay inside.
const keptBy = (width: number, height: number) => 1 / (1 + BREATH + 2 * DRIFT + (2 * bleedOf(height)) / Math.min(width, height));

// The drawing goes to its own edges, so the camera never passes them, but for a drawing of another
// shape than the frame (`ALIKE`), which stands on its paper in the middle of it. A view as large as
// the drawing on one side, give or take a sliver, would bare a line of paper there that comes and
// goes with the drift: it goes to the nearer of the two views with none, inside the drawing or
// clear of it. Not when the view may change size on the way (`fixa`), or the picture would jump.
type Lente = {aspect: number; cabe: number};
const ALIKE = 1.12;
const SLIVER = 1.04;
const within = (view: Caixa, whole: Caixa, {aspect, cabe}: Lente, fixa = true): Caixa => {
  const [near, far] = [whole.h, whole.w / aspect].sort((a, b) => a - b);
  const most = Math.min(view.h, (far / near < ALIKE ? near : far) * cabe);
  const isSliver = fixa && most > near * cabe && most < near * SLIVER;
  const h = isSliver ? near * (most < near ? cabe : SLIVER) : most;
  const [cx, cy] = centreOf(view);
  const hold = (centre: number, size: number, from: number, room: number) => (size / cabe >= room ? from + room / 2 : Math.max(from + (size / cabe) / 2, Math.min(from + room - (size / cabe) / 2, centre)));
  return {x: hold(cx, h * aspect, whole.x, whole.w) - (h * aspect) / 2, y: hold(cy, h, whole.y, whole.h) - h / 2, w: h * aspect, h};
};

const wave = (seed: number, second: number) => Math.sin(second * 1.7 + seed * 2.3) * 0.6 + Math.sin(second * 3.1 + seed) * 0.4;
const n1 = (value: number) => value.toFixed(1);

// Fire, smoke and water that never stop, drawn inside the rectangle the file marks for them.
const livingPath = (kind: string, {x, y, w, h}: Caixa, second: number, seed: string): {d: string; cor: string; alpha: number}[] => {
  const beat = Math.floor(second * TREMBLES_PER_SECOND);
  if (kind === 'fogo') {
    const count = Math.max(2, Math.round(w / (h * 0.55)));
    return ['#D9531E', '#F2A33A'].flatMap((cor, layer) => Array.from({length: count}, (_, i) => {
      const half = ((w / count) * 0.62) * (1 - layer * 0.42);
      const cx = x + ((i + 0.5) / count) * w;
      const foot = y + h;
      const tall = h * (0.62 + 0.45 * random(`${seed}${i}${beat}${layer}`)) * (1 - layer * 0.4);
      const lean = (random(`${seed}${i}${beat}l`) - 0.5) * half * 1.2;
      return {cor, alpha: 1, d: `M ${n1(cx - half)} ${n1(foot)} C ${n1(cx - half * 1.2)} ${n1(foot - tall * 0.5)} ${n1(cx - half * 0.2 + lean)} ${n1(foot - tall * 0.55)} ${n1(cx + lean)} ${n1(foot - tall)} C ${n1(cx + half * 0.3 + lean)} ${n1(foot - tall * 0.5)} ${n1(cx + half * 1.2)} ${n1(foot - tall * 0.45)} ${n1(cx + half)} ${n1(foot)} Z`};
    }));
  }
  if (kind === 'fumaca') {
    return Array.from({length: 26}, (_, i) => {
      const age = (random(`${seed}a${i}`) + second * 0.16) % 1;
      const radius = Math.min(w, h) * (0.1 + 0.26 * age);
      const [cx, cy] = [x + w * (0.2 + 0.6 * random(`${seed}x${i}`)) + wave(i, second) * w * 0.05, y + h * (1 - age)];
      const points = Array.from({length: 18}, (_unused, k) => { const angle = (k / 18) * Math.PI * 2; const reach = radius * (1 + 0.12 * Math.sin(angle * 3 + i + second)); return `${n1(cx + Math.cos(angle) * reach)} ${n1(cy + Math.sin(angle) * reach * 0.85)}`; });
      return {cor: '#26221F', alpha: 0.42 * (1 - age) * Math.min(1, age * 8), d: `M ${points.join(' L ')} Z`};
    });
  }
  const rows = Math.max(1, Math.round(h / 34));
  return Array.from({length: rows}, (_, row) => {
    const level = y + ((row + 0.5) / rows) * h;
    const points = Array.from({length: 41}, (_unused, k) => `${n1(x + (k / 40) * w)} ${n1(level + Math.sin(k * 0.9 + second * 1.6 + row * 1.9) * Math.min(7, h / rows / 4))}`);
    return {cor: 'none', alpha: 0.75, d: `M ${points.join(' L ')}`};
  });
};

// Ids whose state the steps touch, each with the box it takes in the drawing's own units.
type Parte = {node: SVGGraphicsElement; box: Caixa; transform: string; texto: string};

const boxIn = (svg: SVGSVGElement, node: SVGGraphicsElement): Caixa => {
  const [own, root] = [node.getScreenCTM(), svg.getScreenCTM()];
  const local = node.getBBox();
  if (!own || !root) return {x: local.x, y: local.y, w: local.width, h: local.height};
  const matrix = root.inverse().multiply(own);
  const corners = [[local.x, local.y], [local.x + local.width, local.y], [local.x, local.y + local.height], [local.x + local.width, local.y + local.height]].map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix));
  return around(corners.map(({x, y}) => ({x, y, w: 0, h: 0})));
};

const useSvg = (src: string): string | null => {
  const [text, setText] = useState<string | null>(null);
  const {delayRender, continueRender, cancelRender} = useDelayRender();
  const [handle] = useState(() => delayRender(`desenho ${src}`));
  React.useEffect(() => {
    fetch(src).then((answer) => (answer.ok ? answer.text() : Promise.reject(new Error(`O desenho ${src} não foi encontrado`)))).then((svg) => document.fonts.ready.then(() => setText(svg))).catch(cancelRender);
  }, [src, cancelRender]);
  React.useEffect(() => { if (text !== null) continueRender(handle); }, [text, continueRender, handle]);
  return text;
};

const paperOf = (kit: Kit): {papel: string; tinta: string} => {
  const [papel, tinta] = PAPER;
  return {papel, tinta: contrastRatio(kit.cores.fundo, papel) > 7 ? kit.cores.fundo : tinta};
};

export const Desenho: React.FC<PalcoProps> = (props) => {
  const text = useSvg(props.src);
  return text === null ? null : <Folha text={text} {...props} />;
};

const cameraDe = (passos: PassoNoTempo[], todos: Passo[], agora: number, whole: Caixa, lente: Lente, boxOf: (id: string) => Caixa | null): Caixa => {
  const {aspect} = lente;
  const moving = new Set(todos.filter(({acao}) => acao === 'mover').flatMap(alvosDe));
  let view = within(viewOf(whole, aspect), whole, lente);
  for (const passo of passos) {
    if (passo.acao !== 'camera' || agora < passo.inicio) continue;
    const boxes = alvosDe(passo).flatMap((id) => boxOf(id) ?? []);
    const wanted = passo.em ? viewOf({x: passo.em[0] - (passo.raio ?? whole.h / 4), y: passo.em[1] - (passo.raio ?? whole.h / 4), w: 2 * (passo.raio ?? whole.h / 4), h: 2 * (passo.raio ?? whole.h / 4)}, aspect, passo.zoom)
      : boxes.length > 0 ? viewOf(around(boxes), aspect, passo.zoom) : viewOf(whole, aspect, passo.zoom);
    // One part keeps its size wherever it goes; several, when one of them moves in the Vídeo, do not.
    const isFixed = alvosDe(passo).length < 2 || !alvosDe(passo).some((id) => moving.has(id));
    const next = within(wanted, whole, lente, isFixed);
    const k = quantoDe(passo, agora);
    const [from, to] = [centreOf(view), centreOf(next)];
    const h = view.h * (next.h / view.h) ** k;
    view = {x: mix(from[0], to[0], k) - (h * aspect) / 2, y: mix(from[1], to[1], k) - h / 2, w: h * aspect, h};
  }
  const h = view.h * (1 + BREATH * Math.sin(agora * 0.4));
  const [cx, cy] = centreOf(view);
  return {x: cx - (h * aspect) / 2 + view.w * DRIFT * Math.sin(agora * 0.31), y: cy - h / 2 + view.h * DRIFT * Math.sin(agora * 0.27 + 1), w: h * aspect, h};
};

const Folha: React.FC<PalcoProps & {text: string}> = ({text, src, kit, passos, todos, nascem}) => {
  const agora = useSegundoDoVideo();
  const {width, height} = useVideoConfig();
  const host = useRef<HTMLDivElement>(null);
  const parts = useRef<{svg: SVGSVGElement; whole: Caixa; ids: Map<string, Parte>} | null>(null);
  const [ready, setReady] = useState(false);
  const {papel, tinta} = paperOf(kit);
  const bleed = bleedOf(height);

  useLayoutEffect(() => {
    if (!host.current) return;
    host.current.innerHTML = text.slice(Math.max(0, text.indexOf('<svg')));
    const svg = host.current.querySelector('svg');
    if (!svg) throw new Error(`O desenho ${src} não tem um <svg>`);
    svg.querySelectorAll('script, foreignObject, image, style').forEach((node) => node.remove());
    const {x, y, width: w, height: h} = svg.viewBox.baseVal;
    const whole = {x, y, w: w || 1920, h: h || 1080};
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    const ids = new Map<string, Parte>();
    svg.querySelectorAll<SVGGraphicsElement>('[id]').forEach((node) => {
      if (typeof node.getBBox !== 'function') return;
      ids.set(node.id, {node, box: boxIn(svg, node), transform: node.getAttribute('transform') ?? '', texto: node.textContent ?? ''});
      shapesOf(node).forEach(readyToDraw);
    });
    parts.current = {svg, whole, ids};
    setReady(true);
  }, [text, src]);

  const moved = (id: string): Caixa | null => {
    const part = parts.current?.ids.get(id);
    if (!part) return null;
    const {por} = estadoDe(id, passos, agora);
    return {...part.box, x: part.box.x + por[0], y: part.box.y + por[1]};
  };
  const view = ready && parts.current ? cameraDe(passos, todos, agora, parts.current.whole, {aspect: width / height, cabe: keptBy(width, height)}, moved) : null;

  useLayoutEffect(() => {
    if (!parts.current || !view) return;
    const {svg, ids} = parts.current;
    const past = (view.h / height) * bleed;
    svg.setAttribute('viewBox', `${view.x - past} ${view.y - past} ${view.w + 2 * past} ${view.h + 2 * past}`);
    const touched = new Set(todos.flatMap(alvosDe));
    ids.forEach(({node, box, transform, texto}, id) => {
      if (!touched.has(id) && !nascem.has(id)) return;
      const estado = estadoDe(id, passos, agora, {conta: antesDaConta(todos, id), ...(nascem.has(id) ? {presente: 0} : {})});
      const [cx, cy] = centreOf(box);
      node.setAttribute('transform', `translate(${estado.por[0]} ${estado.por[1]}) rotate(${estado.giro[1] + estado.giro[2]} ${cx} ${cy}) ${transform}`);
      node.style.opacity = String(1 - 0.74 * estado.apagado);
      node.style.setProperty('--tinta', `color-mix(in srgb, ${kit.cores.destaque} ${Math.round(estado.realce * 100)}%, ${tinta})`);
      drawnTo(node, estado.presente * estado.crescido);
      if (estado.conta !== null) node.textContent = comNumero(texto, estado.conta);
    });
    svg.querySelectorAll<SVGRectElement>(LIVING).forEach((node, index) => livingInto(node, agora, `${src}${index}`));
  });

  const onFrame = ([x, y]: number[]): [number, number] => (view ? [((x - view.x) / view.w) * width, ((y - view.y) / view.h) * height] : [0, 0]);
  const no: NoPalco = {
    lugar: onFrame,
    parte: (id) => {
      const box = moved(id);
      if (!box || !view) return null;
      return {centro: onFrame(centreOf(box)), topo: onFrame([box.x + box.w / 2, box.y]), raio: (Math.min(box.w, box.h) / 2 / view.h) * height};
    },
  };
  const seed = Math.floor(agora * TREMBLES_PER_SECOND) % TREMBLES;
  const colours = {'--papel': papel, '--tinta': tinta, '--destaque': kit.cores.destaque, '--meio': `color-mix(in srgb, ${tinta} 46%, ${papel})`, '--claro': `color-mix(in srgb, ${tinta} 17%, ${papel})`} as React.CSSProperties;
  return (
    <AbsoluteFill style={{background: papel, overflow: 'hidden', ...colours}}>
      <svg width="0" height="0" style={{position: 'absolute'}}>
        <filter id="traco-vivo" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="2" seed={seed + 1} />
          <feDisplacementMap in="SourceGraphic" scale={height * TREMBLE} xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="papel-grao" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.55 0.5" numOctaves="3" seed="4" /><feColorMatrix values="0 0 0 0 0.24  0 0 0 0 0.19  0 0 0 0 0.12  0.55 0 0 0 -0.16" /></filter>
      </svg>
      <div ref={host} style={{position: 'absolute', inset: -bleed, filter: 'url(#traco-vivo)', ...fontStyle(kit.tipografia.titulo), fontSize: undefined}} />
      <AbsoluteFill style={{filter: 'url(#papel-grao)', opacity: 0.55, mixBlendMode: 'multiply'}} />
      <AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 48%, rgba(120, 96, 60, 0) 55%, rgba(120, 96, 60, 0.3) 100%)'}} />
      <Escritos passos={passos} agora={agora} kit={kit} no={no} />
    </AbsoluteFill>
  );
};

const shapesOf = (node: SVGGraphicsElement) => [...(node.matches(SHAPES) ? [node] : []), ...node.querySelectorAll<SVGGraphicsElement>(SHAPES)] as SVGGeometryElement[];

// A whole line is drawn as one dash of its own length; a dashed line keeps its dashes, in the units
// of the drawing, and shows as many as the hand has reached.
const DASHES = 'tracos';
function readyToDraw(shape: SVGGeometryElement) {
  if (shape.dataset[DASHES] !== undefined) return;
  const dashes = getComputedStyle(shape).strokeDasharray;
  shape.dataset[DASHES] = dashes === 'none' ? '' : dashes;
  if (dashes === 'none') shape.setAttribute('pathLength', '1');
}

const NEVER = 1e6;
const dashesUpTo = (dashes: number[], reached: number) => {
  const drawn: number[] = [];
  for (let at = 0; at < reached; at += dashes[(drawn.length - 1) % dashes.length]) drawn.push(Math.min(dashes[drawn.length % dashes.length], reached - at));
  return [...(drawn.length % 2 === 0 ? drawn.slice(0, -1) : drawn), NEVER].join(' ');
};

// Draws a part up to a share of itself: its lines one after another, then what fills them.
function drawnTo(node: SVGGraphicsElement, share: number) {
  const shapes = shapesOf(node).filter((shape) => !shape.closest(LIVING));
  const span = 1 / (1 + (shapes.length - 1) * 0.35);
  shapes.forEach((shape, order) => {
    const own = Math.max(0, Math.min(1, (share - order * 0.35 * span) / span));
    const dashes = (shape.dataset[DASHES] ?? '').split(/[\s,]+/).map(Number.parseFloat).filter((size) => size > 0);
    shape.style.strokeDasharray = own >= 1 ? '' : dashes.length > 0 ? dashesUpTo(dashes, own * shape.getTotalLength()) : '1 1.2';
    shape.style.strokeDashoffset = own >= 1 || dashes.length > 0 ? '' : String(1 - own);
    shape.style.fillOpacity = own >= 1 ? '' : String(Math.max(0, (own - 0.4) / 0.6));
    shape.style.visibility = own <= 0 ? 'hidden' : '';
  });
  const words = [...(node.matches('text') ? [node] : []), ...node.querySelectorAll<SVGGraphicsElement>('text')];
  words.forEach((word) => { word.style.opacity = share >= 1 ? '' : String(Math.max(0, (share - 0.35) / 0.65)); });
  [...(node.matches(LIVING) ? [node] : []), ...node.querySelectorAll<SVGGraphicsElement>(LIVING)].forEach((living) => { living.dataset.quanto = String(share); });
}

function livingInto(rect: SVGRectElement, second: number, seed: string) {
  const box = {x: rect.x.baseVal.value, y: rect.y.baseVal.value, w: rect.width.baseVal.value, h: rect.height.baseVal.value};
  let group = rect.nextElementSibling as SVGGElement | null;
  if (!group?.classList.contains('vivo')) {
    group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.classList.add('vivo');
    rect.after(group);
    rect.style.display = 'none';
  }
  const share = Number(rect.dataset.quanto ?? 1);
  group.setAttribute('opacity', String(share));
  group.innerHTML = livingPath(rect.dataset.vivo ?? '', box, second, seed)
    .map(({d, cor, alpha}) => (cor === 'none' ? `<path d="${d}" fill="none" stroke="var(--meio)" stroke-width="3" opacity="${alpha}" />` : `<path d="${d}" fill="${cor}" opacity="${n1(alpha * 10) === '0.0' ? 0 : alpha.toFixed(3)}" />`)).join('');
}

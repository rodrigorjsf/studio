import React, {useLayoutEffect, useMemo, useRef, useState} from 'react';
import {AbsoluteFill, useDelayRender, useVideoConfig} from 'remotion';
import {useSegundoDoVideo} from './deixas';
import {Escritos, NoPalco} from './escritos';
import {Kit} from './kit';
import {Camera, Vec, assar, desenhar, linear, vec, vistaDe} from './maquete-motor';
import {Ancora, Limite, MaqueteFile, Montagem, Peca, cenarioDe, montar, nuvens} from './maquete-pecas';
import {Estado, INICIAL, PassoNoTempo, alvosDe, estadoDe, quantoDe, segundosDe} from './palco';

// The quick maquette of a place, built from the measures of a file and seen by a camera that goes to
// whatever the narration names. It is drawn by maquete-motor.ts, the same on every computer.

const LENS = 34;
const ROOM = 1.18;
const FIRST = {giro: 28, altura: 24};
const SWAY = {giro: 2.4, altura: 0.7, longe: 0.018};
const LOWEST = 1.2;

type Olhar = {centro: Vec; longe: number; giro: number; altura: number};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const towards = (a: Olhar, b: Olhar, k: number): Olhar => ({
  centro: vec.mais(a.centro, vec.vezes(vec.menos(b.centro, a.centro), k)), longe: a.longe * (b.longe / a.longe) ** k, giro: mix(a.giro, b.giro, k), altura: mix(a.altura, b.altura, k),
});

const together = (parts: Ancora[]): {centro: Vec; raio: number} | null => {
  if (parts.length === 0) return null;
  const centro = vec.vezes(parts.reduce((sum, {centro: one}) => vec.mais(sum, one), [0, 0, 0] as Vec), 1 / parts.length);
  return {centro, raio: Math.max(...parts.map((part) => Math.hypot(...vec.menos(part.centro, centro)) + part.raio))};
};

// What the camera goes by: where every part stands whether it is there yet or not, how wide the
// place is and how high its ground.
export type Alvos = {ancora: Montagem['ancora']; tamanho: number; alturaDoChao: (x: number, z: number) => number};
const pointOf = ([x, ...rest]: number[], {alturaDoChao}: Alvos): Vec => (rest.length === 1 ? [x, alturaDoChao(x, rest[0]), rest[0]] : [x, rest[0], rest[1]]);

// The camera at this moment: each step takes it from wherever it is to its own view.
export const cameraDe = (passos: PassoNoTempo[], agora: number, alvos: Alvos): Camera => {
  const {ancora, tamanho} = alvos;
  const distance = (raio: number, zoom = 1) => ((raio * ROOM) / Math.sin((LENS * Math.PI) / 360)) / zoom;
  let olhar: Olhar = {centro: [0, tamanho * 0.08, 0], longe: distance(tamanho * 0.55), ...FIRST};
  for (const passo of passos) {
    if (passo.acao !== 'camera' || agora < passo.inicio) continue;
    const ids = alvosDe(passo);
    const seen = passo.em ? {centro: pointOf(passo.em, alvos), raio: passo.raio ?? tamanho * 0.2} : together(ids.flatMap((id) => ancora.get(id) ?? [])) ?? {centro: [0, tamanho * 0.08, 0] as Vec, raio: tamanho * 0.55};
    olhar = towards(olhar, {centro: seen.centro, longe: distance(seen.raio, passo.zoom), giro: passo.giro ?? olhar.giro, altura: passo.altura ?? olhar.altura}, quantoDe(passo, agora));
  }
  const giro = ((olhar.giro + SWAY.giro * Math.sin(agora * 0.23)) * Math.PI) / 180;
  const altura = ((olhar.altura + SWAY.altura * Math.sin(agora * 0.17 + 1)) * Math.PI) / 180;
  const longe = olhar.longe * (1 + SWAY.longe * Math.sin(agora * 0.13 + 2));
  const de = vec.mais(olhar.centro, [Math.sin(giro) * Math.cos(altura) * longe, Math.sin(altura) * longe, Math.cos(giro) * Math.cos(altura) * longe]);
  return {de: [de[0], Math.max(LOWEST, de[1]), de[2]], para: olhar.centro, campo: LENS};
};

// The neighbourhood stands around what the maquette explains and never in front of it: wherever a camera
// of the stage looks from, a neighbour in the way is lowered to below the line of sight, or left out.
const LOOKED_AT = 0.25;
const NEAR = 0.4;
const WIDE = 16 / 9;
export const semTapar = (passos: PassoNoTempo[], alvos: Alvos): Limite => {
  const seconds = passos.flatMap((passo) => (passo.acao === 'camera' ? Array.from({length: Math.ceil(segundosDe(passo) / LOOKED_AT) + 1}, (_, k) => passo.inicio + Math.min(segundosDe(passo), k * LOOKED_AT)) : []));
  const views = [0, ...seconds].map((second) => {
    const {de, para} = cameraDe(passos, second, alvos);
    const [dx, dz] = [para[0] - de[0], para[2] - de[2]];
    return {de, para, dx, dz, square: dx * dx + dz * dz || 1, raio: Math.hypot(...vec.menos(para, de)) * Math.sin((LENS * Math.PI) / 360)};
  });
  return (x, z, raio) => views.reduce((least, {de, para, dx, dz, square, raio: seen}) => {
    const along = ((x - de[0]) * dx + (z - de[2]) * dz) / square;
    const away = raio / Math.sqrt(square);
    if (along < -away || along > 1 - away) return least;
    const reach = Math.max(0, along + away);
    const aside = Math.abs((x - de[0]) * dz - (z - de[2]) * dx) / Math.sqrt(square);
    if (aside - raio > seen * reach * (along < NEAR ? WIDE : 0.85)) return least;
    return Math.min(least, de[1] + (Math.max(0, para[1] - seen) - de[1]) * reach);
  }, Infinity);
};

const built = new Map<string, Montagem & {vistas: Montagem['ancora']; assado: ReturnType<typeof assar>}>();
const KEPT = 2;

// Where the parts stand once they are there: the camera goes to a part before it rises and stays on
// it after it leaves.
const inteiras = (arquivo: MaqueteFile, estadoDaPeca: (peca: Peca) => Estado) => montar({
  arquivo: {...arquivo, pecas: arquivo.pecas.filter(({forma}) => forma !== 'vizinhanca')}, estadoDaPeca: (peca) => ({...estadoDaPeca(peca), presente: 1}), destaque: [1, 1, 1],
}).ancora;

const useArquivo = (src: string): MaqueteFile | null => {
  const [arquivo, setArquivo] = useState<MaqueteFile | null>(null);
  const {delayRender, continueRender, cancelRender} = useDelayRender();
  const [handle] = useState(() => delayRender(`maquete ${src}`));
  React.useEffect(() => {
    fetch(src).then((answer) => (answer.ok ? answer.json() : Promise.reject(new Error(`A maquete ${src} não foi encontrada`)))).then(setArquivo).catch(cancelRender);
  }, [src, cancelRender]);
  React.useEffect(() => { if (arquivo) continueRender(handle); }, [arquivo, continueRender, handle]);
  return arquivo;
};

// `passos` were taken by now; `todos` are every step of the stage in the Vídeo.
export type PalcoProps = {src: string; kit: Kit; passos: PassoNoTempo[]; todos: PassoNoTempo[]; nascem: Set<string>};

export const Maquete: React.FC<PalcoProps> = ({src, kit, passos, todos, nascem}) => {
  const arquivo = useArquivo(src);
  return arquivo ? <Cena arquivo={arquivo} src={src} kit={kit} passos={passos} todos={todos} nascem={nascem} /> : null;
};

const Cena: React.FC<PalcoProps & {arquivo: MaqueteFile}> = ({arquivo, src, kit, passos, todos, nascem}) => {
  const agora = useSegundoDoVideo();
  const {width, height} = useVideoConfig();
  const canvas = useRef<HTMLCanvasElement>(null);
  const lugar = useMemo(() => cenarioDe(arquivo), [arquivo]);
  const stateOf = (peca: Peca) => estadoDe(peca.id, passos, agora, peca.id && nascem.has(peca.id) ? {presente: 0} : {});
  const vistas = JSON.stringify(todos.filter(({acao}) => acao === 'camera'));
  const alvosDaCamera = (ancora: Montagem['ancora']): Alvos => ({ancora, tamanho: lugar.tamanho, alturaDoChao: lugar.cenario.alturaDoChao});
  const limite = useMemo(() => semTapar(JSON.parse(vistas), alvosDaCamera(inteiras(arquivo, () => INICIAL))), [arquivo, vistas, lugar]);
  const key = `${src} ${kit.cores.destaque} ${JSON.stringify(arquivo.pecas.map((peca) => (peca.id ? stateOf(peca) : 0)))}`;
  let maquete = built.get(key);
  if (!maquete) {
    const montagem = montar({arquivo, estadoDaPeca: stateOf, destaque: linear(kit.cores.destaque), limite});
    maquete = {...montagem, vistas: new Map([...montagem.ancora, ...inteiras(arquivo, stateOf)]), assado: assar(montagem.malha, lugar.luz, lugar.cenario)};
    built.set(key, maquete);
    if (built.size > KEPT) built.delete(built.keys().next().value as string);
  }
  const {malha, assado, ancora} = maquete;
  const camera = cameraDe(passos, agora, alvosDaCamera(maquete.vistas));
  const vista = vistaDe(camera, width, height);
  useLayoutEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    const image = context.createImageData(width, height);
    desenhar({malha, assado, vista, luz: lugar.luz, cenario: lugar.cenario, ...nuvens(arquivo, stateOf, agora), segundo: agora, foco: Math.hypot(...vec.menos(camera.para, camera.de)), saida: image.data});
    context.putImageData(image, 0, 0);
  });
  const onFrame = (q: Vec): [number, number] => { const [x, y] = vista.projetar(q); return [x, y]; };
  const no: NoPalco = {
    lugar: (point) => (point.length === 3 ? onFrame(point as Vec) : onFrame([point[0], lugar.cenario.alturaDoChao(point[0], point[1]), point[1]])),
    parte: (id) => {
      const part = ancora.get(id);
      if (!part) return null;
      const [, , z] = vista.projetar(part.centro);
      return {centro: onFrame(part.centro), topo: onFrame(part.topo), raio: (part.raio / z) * vista.escala};
    },
  };
  return (
    <AbsoluteFill>
      <canvas ref={canvas} width={width} height={height} style={{width: '100%', height: '100%'}} />
      <AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 48%, rgba(20, 16, 12, 0) 52%, rgba(20, 16, 12, 0.42) 100%)'}} />
      <Escritos passos={passos} agora={agora} kit={kit} no={no} />
    </AbsoluteFill>
  );
};

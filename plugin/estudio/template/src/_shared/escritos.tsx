import React from 'react';
import {Easing, interpolate, useVideoConfig} from 'remotion';
import {Kit, scaleToFrame} from './kit';
import {fontStyle} from './marca';
import {inkOn} from './marcas';
import {PassoNoTempo, alvosDe, comConta, escritosDe} from './palco';

// What is written over a drawing or a maquette as the narration says it: the name of a part, a
// measure that counts up along its line, a strike over what did not work.

type Ponto = [number, number];
export type NoPalco = {
  lugar: (lugar: number[]) => Ponto | null; // a place of the stage, in its own units
  parte: (id: string) => {centro: Ponto; topo: Ponto; raio: number} | null; // a part, as it stands now
};
type Props = {passos: PassoNoTempo[]; agora: number; kit: Kit; no: NoPalco};
const TEXT = 50;
const LINE = 8;
const MARGIN = 0.04;
const out = Easing.out(Easing.cubic);

const Placa: React.FC<{em: Ponto; texto: string; quanto: number; kit: Kit; cheia?: boolean; tamanho?: number}> = ({em, texto, quanto, kit, cheia, tamanho = TEXT}) => {
  const {width, height} = useVideoConfig();
  const px = (size: number) => scaleToFrame(size, width, height);
  const half = ([...texto].length * px(tamanho) * 0.52 + px(44)) / 2;
  const [tall, side] = [px(tamanho) * 0.75, width * MARGIN];
  const left = Math.max(side + half, Math.min(width - side - half, em[0]));
  const top = Math.max(height * MARGIN + tall, Math.min(height * (1 - MARGIN) - tall, em[1]));
  const [paper, ink] = cheia ? [kit.cores.destaque, inkOn(kit)] : ['#F4EFE6', '#1C1B1A'];
  return (
    <div style={{position: 'absolute', left, top, transform: `translate(-50%, -50%) scale(${0.8 + 0.2 * out(quanto)})`, opacity: Math.min(1, quanto * 2.5), background: paper, color: ink,
      padding: `${px(4)}px ${px(20)}px ${px(8)}px`, whiteSpace: 'nowrap', boxShadow: `0 ${px(4)}px ${px(16)}px rgba(0, 0, 0, 0.35)`, ...fontStyle(kit.tipografia.titulo), fontSize: px(tamanho), lineHeight: 1.15}}
    >
      {texto}
    </div>
  );
};

const at = ([x, y]: Ponto) => `${x.toFixed(1)} ${y.toFixed(1)}`;
const between = (a: Ponto, b: Ponto, k: number): Ponto => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

const Riscos: React.FC<{linhas: {d: string; quanto: number; cor: string; largura: number}[]}> = ({linhas}) => {
  const {width, height} = useVideoConfig();
  return (
    <svg viewBox={`0 0 ${width} ${height}`} style={{position: 'absolute', inset: 0, width: '100%', height: '100%'}}>
      {linhas.map(({d, quanto, cor, largura}, n) => (
        <path key={n} d={d} pathLength={1} fill="none" stroke={cor} strokeWidth={largura} strokeLinecap="round" strokeDasharray="1 1.2" strokeDashoffset={1 - quanto} opacity={quanto > 0 ? 1 : 0} />
      ))}
    </svg>
  );
};

export const Escritos: React.FC<Props> = ({passos, agora, kit, no}) => {
  const {width, height} = useVideoConfig();
  const px = (size: number) => scaleToFrame(size, width, height);
  const cor = kit.cores.destaque;
  const names = escritosDe(passos, ['nomear'], agora).flatMap(({passo, quanto}) => {
    const part = passo.em ? null : no.parte(alvosDe(passo)[0]);
    const foot = passo.em ? no.lugar(passo.em) : part?.topo;
    if (!foot || !passo.texto) return [];
    // Over the part, or inside its top when there is no room above it.
    const above = foot[1] - px(96) - px(TEXT) > height * MARGIN;
    const top = Math.max(foot[1], height * MARGIN);
    return [{texto: passo.texto, quanto, foot, above, plate: [foot[0], above ? foot[1] - px(96) : top + px(TEXT)] as Ponto}];
  });
  const measures = escritosDe(passos, ['medir'], agora).flatMap(({passo, quanto}) => {
    const [a, b] = [no.lugar([passo.de].flat() as number[]), no.lugar([passo.ate].flat() as number[])];
    if (!a || !b) return [];
    const tip = between(a, b, quanto);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const across: Ponto = [(-(b[1] - a[1]) / length) * px(22), ((b[0] - a[0]) / length) * px(22)];
    const tick = ([x, y]: Ponto) => `M ${at([x - across[0], y - across[1]])} L ${at([x + across[0], y + across[1]])}`;
    const upright = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]);
    const middle = between(a, b, 0.5);
    const text = comConta(passo.texto ?? '', passo.valor, quanto);
    const aside = px(40) + ([...text].length * px(TEXT * 1.3) * 0.52) / 2;
    const plate: Ponto = upright ? [middle[0] + (middle[0] > width / 2 ? aside : -aside), middle[1]] : [middle[0], middle[1] - px(70)];
    return [{text, quanto, plate, lines: [`M ${at(a)} L ${at(tip)}`, tick(a), tick(tip)]}];
  });
  const strikes = passos.filter((passo) => passo.acao === 'riscar' && agora >= passo.inicio && (passo.fica || agora < passo.fimDoPlano)).flatMap((passo) => alvosDe(passo).flatMap((id) => {
    const part = no.parte(id);
    if (!part) return [];
    const reach = Math.max(px(56), Math.min(px(170), part.raio * 0.8));
    const [x, y] = part.centro;
    const stroke = (start: number) => interpolate(agora - passo.inicio, [start, start + 0.18], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic)});
    return [{d: `M ${at([x - reach, y - reach])} L ${at([x + reach, y + reach])}`, quanto: stroke(0)}, {d: `M ${at([x + reach, y - reach])} L ${at([x - reach, y + reach])}`, quanto: stroke(0.16)}];
  }));
  return (
    <>
      <Riscos linhas={[
        ...names.filter(({above}) => above).map(({foot, plate, quanto}) => ({d: `M ${at(foot)} L ${at(plate)}`, quanto, cor, largura: px(LINE * 0.6)})),
        ...measures.flatMap(({lines, quanto}) => lines.map((d, n) => ({d, quanto: n === 0 || quanto > 0.02 ? 1 : 0, cor, largura: px(LINE)}))),
        ...strikes.map(({d, quanto}) => ({d, quanto, cor, largura: px(LINE * 2.2)})),
      ]}
      />
      {names.map(({texto, quanto, plate}, n) => <Placa key={`n${n}`} em={plate} texto={texto} quanto={quanto} kit={kit} />)}
      {measures.map(({text, quanto, plate}, n) => (text ? <Placa key={`m${n}`} em={plate} texto={text} quanto={Math.min(1, quanto * 3)} kit={kit} cheia tamanho={TEXT * 1.3} /> : null))}
    </>
  );
};

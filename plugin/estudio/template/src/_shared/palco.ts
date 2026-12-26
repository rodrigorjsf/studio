import {Easing} from 'remotion';
import type {Gatilho} from './deixas';

// A stage is a drawing or a maquette that several shots of the Vídeo share. The steps of those shots
// (`passos` in construcao/enquadramento.json) act on its parts as the narration names them, and the
// stage stays as they left it: what stands on it at a moment is worked out from every step begun by
// then, so any frame can be drawn alone.

export type Vetor = [number, number, number];
export type Passo = {
  acao: string;
  alvo?: string | string[];
  gatilho?: Gatilho;
  durante?: number;
  por?: number[];
  graus?: number;
  eixo?: 'x' | 'y' | 'z';
  ate?: number | number[];
  de?: number | number[];
  em?: number[];
  raio?: number;
  giro?: number;
  altura?: number;
  zoom?: number;
  andares?: [number, number];
  texto?: string;
  valor?: number;
  fica?: boolean;
};
// `inicio` and `fimDoPlano` in seconds of the Vídeo; `abertura` for what already stands when the stage first appears.
export type PassoNoTempo = Passo & {inicio: number; fimDoPlano: number; abertura: boolean};

const SECONDS: Record<string, number> = {camera: 1.8, surgir: 1, sumir: 0.5, mover: 1.2, girar: 1.4, crescer: 1.6, medir: 0.9, contar: 1.2, riscar: 0.45, nomear: 0.35, realcar: 0.35, apagar: 0.5, normal: 0.4, queimar: 1.8};
export const segundosDe = (passo: Passo) => passo.durante ?? SECONDS[passo.acao] ?? 0.6;
const ease = Easing.bezier(0.65, 0, 0.35, 1);

export const quantoDe = (passo: PassoNoTempo, agora: number) => {
  if (agora < passo.inicio) return 0;
  const seconds = segundosDe(passo);
  return passo.abertura || seconds <= 0 ? 1 : ease(Math.min(1, (agora - passo.inicio) / seconds));
};

export const alvosDe = (passo: Passo): string[] => (passo.alvo === undefined ? [] : [passo.alvo].flat());
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

// A number being counted, with the decimals and the size of the one it goes to.
export type Conta = {valor: number; casas: number; grande: boolean};
export type Estado = {presente: number; realce: number; apagado: number; crescido: number; por: Vetor; giro: Vetor; riscado: number; andares: [number, number] | null; chamas: [number, number] | null; conta: Conta | null};
export const INICIAL: Estado = {presente: 1, realce: 0, apagado: 0, crescido: 1, por: [0, 0, 0], giro: [0, 0, 0], riscado: 0, andares: null, chamas: null, conta: null};
const EIXOS = {x: 0, y: 1, z: 2};

const LARGE_NUMBER = 10000;
const casasDe = (value: number) => (String(value).split('.')[1] ?? '').length;
const contaDe = (from: number, to: number, k: number): Conta => ({valor: mix(from, to, k), casas: Math.max(casasDe(from), casasDe(to)), grande: Math.abs(to) >= LARGE_NUMBER});
// The way the number is written: 2,5 keeps its decimal, 12.000 its dot, and 1974 stays a year.
export const emNumero = ({valor, casas, grande}: Conta, comPonto = grande) => valor.toLocaleString('pt-BR', {minimumFractionDigits: casas, maximumFractionDigits: casas, useGrouping: comPonto});

const NUMBER = /\d[\d.]*(?:,\d+)?/;
// A counting number takes the place of the one the drawing's text holds, written as that one is.
export const comNumero = (texto: string, conta: Conta) => texto.replace(NUMBER, (written) => emNumero(conta, conta.grande || /\.\d{3}/.test(written)));
// Until its word is said, a number that will count stands where the count starts.
export const antesDaConta = (passos: Passo[], id: string): Conta | null => {
  const first = passos.find((passo) => passo.acao === 'contar' && alvosDe(passo).includes(id));
  return first ? contaDe(Number(first.de ?? 0), Number(first.ate), 0) : null;
};

const atua = (estado: Estado, passo: PassoNoTempo, k: number): Estado => {
  switch (passo.acao) {
    case 'surgir': return {...estado, presente: mix(estado.presente, 1, k)};
    case 'sumir': return {...estado, presente: mix(estado.presente, 0, k)};
    case 'realcar': return {...estado, realce: mix(estado.realce, 1, k), apagado: mix(estado.apagado, 0, k), andares: passo.andares ?? null};
    case 'apagar': return {...estado, apagado: mix(estado.apagado, 1, k), realce: mix(estado.realce, 0, k)};
    case 'normal': return {...estado, realce: mix(estado.realce, 0, k), apagado: mix(estado.apagado, 0, k), riscado: mix(estado.riscado, 0, k)};
    case 'riscar': return {...estado, riscado: mix(estado.riscado, 1, k)};
    case 'crescer': return {...estado, crescido: mix(estado.crescido, Number(passo.ate), k)};
    case 'queimar': return passo.andares ? {...estado, chamas: [passo.andares[0], mix(Math.max(passo.andares[0] - 1, estado.chamas?.[1] ?? 0), passo.andares[1], k)]} : estado;
    case 'contar': return {...estado, conta: contaDe(Number(passo.de ?? 0), Number(passo.ate), k)};
    case 'mover': return {...estado, por: estado.por.map((v, i) => v + (passo.por?.[i] ?? 0) * k) as Vetor};
    case 'girar': return {...estado, giro: estado.giro.map((v, i) => (i === EIXOS[passo.eixo ?? 'y'] ? v + (passo.graus ?? 0) * k : v)) as Vetor};
    default: return estado;
  }
};

export const estadoDe = (id: string | undefined, passos: PassoNoTempo[], agora: number, inicial: Partial<Estado> = {}): Estado => {
  let estado = {...INICIAL, ...inicial};
  if (!id) return estado;
  for (const passo of passos) if (passo.inicio <= agora && alvosDe(passo).includes(id)) estado = atua(estado, passo, quantoDe(passo, agora));
  return estado;
};

// Written over the stage: it belongs to the shot that wrote it, unless the step says it stays.
export const escritosDe = (passos: PassoNoTempo[], acoes: string[], agora: number) => passos
  .filter((passo) => acoes.includes(passo.acao) && agora >= passo.inicio && (passo.fica || agora < passo.fimDoPlano))
  .map((passo) => ({passo, quanto: quantoDe(passo, agora)}));

export const comConta = (texto: string, valor: number | undefined, quanto: number) => (valor === undefined ? texto
  : texto.replace('{n}', emNumero(contaDe(0, valor, quanto))));

type CenaDoPalco = {tipo?: string; ativo?: string; inicio: number; fim: number};
export type Fala = {s: number; e: number};

// On a maquette two numbers are a place of the ground, [x, z]; the height is said only with three.
const noChao = (passo: Passo): Passo => (passo.por?.length === 2 ? {...passo, por: [passo.por[0], 0, passo.por[1]]} : passo);

// Every step taken on this stage up to and with the shot `index`, in the order it happens. A word
// said just before its shot begins starts the step with the shot, never half way through it. A shot
// begins on a frame, which can come a little before its second: its opening steps already hold there.
export const passosDoPalco = (cenas: CenaDoPalco[], index: number, passosDe: (index: number) => Passo[], palavras: Fala[], fps: number): PassoNoTempo[] => {
  const {ativo, tipo} = cenas[index];
  const shots = cenas.map((cena, n) => ({cena, n})).filter(({cena, n}) => n <= index && cena.ativo === ativo);
  const naTela = (segundo: number) => Math.round(segundo * fps) / fps;
  return shots.flatMap(({cena, n}, order) => passosDe(n).map((passo) => ({
    ...(tipo === 'maquete' ? noChao(passo) : passo), inicio: Math.max(naTela(cena.inicio), passo.gatilho ? palavras[passo.gatilho.indice]?.s ?? 0 : 0), fimDoPlano: naTela(cena.fim), abertura: order === 0 && !passo.gatilho,
  }))).sort((a, b) => a.inicio - b.inicio);
};

// The parts that come in during the Vídeo: until the first step that brings one, it is not there.
export const nascidosDe = (cenas: CenaDoPalco[], ativo: string | undefined, passosDe: (index: number) => Passo[]): Set<string> => {
  const first = new Map<string, string>();
  cenas.forEach((cena, index) => {
    if (cena.ativo !== ativo) return;
    passosDe(index).filter(({acao}) => acao === 'surgir' || acao === 'sumir').forEach((passo) => alvosDe(passo).forEach((id) => { if (!first.has(id)) first.set(id, passo.acao); }));
  });
  return new Set([...first].filter(([, acao]) => acao === 'surgir').map(([id]) => id));
};

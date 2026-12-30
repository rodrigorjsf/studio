// The Kit de marca inside Remotion. Every composition of a Vídeo takes its colors, fonts,
// caption style, motion and Formato from the Projeto's `projetos/<projeto>/kit.json` (the
// same file the Guardião da marca reads), never from values written in the code.
//
// How a composition gets its Kit: register it with `calculateMetadata={calculateKitMetadata}`
// and the props `{projeto, formato}`. Before rendering, Remotion loads the Kit, sets the frame
// size from the Formato and hands the Kit to the component as the `kit` prop.
//   projeto: the Projeto folder name, e.g. "Minha Empresa". Empty = the default Kit.
//   formato: null = the Kit's default Formato (9:16 unless she chose otherwise);
//            "16:9" or "1:1" = a variant she asked for.
//   video:   the Vídeo folder name, when the composition belongs to one Vídeo: a Vídeo that keeps
//            its own Kit (`videos/<vídeo>/kit.json`, its Kit snapshot) follows that one.
import {CalculateMetadataFunction, staticFile} from 'remotion';
import kitPadrao from './kit-padrao.json';

export type Formato = '9:16' | '16:9' | '1:1';

export type Font = {familia: string; peso: number; arquivo: string | null};

export type ThumbnailStyle = {
  fonte: Font;
  cores: {claro: string; escuro: string; destaque: string};
  caixa: {margemX: number; margemY: number};
  moldura: number;
  inclinacao: number;
  areaEscura: {x: number; y: number; largura: number; altura: number};
  layouts: string[];
};

// The part of kit.json a composition reads. The full schema is validated by `estado`.
export type Kit = {
  formato: Formato;
  cores: {primaria: string; destaque: string; fundo: string; texto: string} & Record<string, string>;
  tipografia: {
    titulo: Font;
    texto: Font;
    escala: {titulo: number; corpo: number} & Record<string, number>;
  };
  legendas: {
    ativas: boolean;
    estilo: string;
    fonte: 'titulo' | 'texto';
    tamanho: number;
    cor: string;
    destaque: string | null;
    posicao: 'superior' | 'centro' | 'inferior';
    caixaAlta: boolean;
    palavrasPorVez: number;
    // The colour of the line drawn around each letter; absent or null draws none.
    contorno?: string | null;
  };
  movimento: {
    intensidade: 'sutil' | 'equilibrada' | 'dominante';
    ritmo: 'calmo' | 'equilibrado' | 'acelerado';
    entradaMs: number;
    transicao: string;
    recursos: string[];
  };
  ativos: {logos: string[]; fontes: string[]; cartaoFinal: string | null; outros: string[]};
  canal?: {idioma?: string; miniatura?: ThumbnailStyle};
};

export const DEFAULT_KIT = kitPadrao as Kit;

export const TITLE_CONTRAST_MIN = 3;

const channelLuminance = (hex: string) => {
  const value = parseInt(hex, 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

const luminanceOf = (color: string) => {
  const [red, green, blue] = [1, 3, 5].map((at) => channelLuminance(color.slice(at, at + 2)));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

export const contrastRatio = (one: string, other: string) => {
  const [lighter, darker] = [luminanceOf(one), luminanceOf(other)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
};

export const titleColorOn = (cores: Kit['cores'], background = cores.fundo) => {
  const primary = contrastRatio(cores.primaria, background);
  if (primary >= TITLE_CONTRAST_MIN) return cores.primaria;
  return contrastRatio(cores.texto, background) > primary ? cores.texto : cores.primaria;
};

export const DIMENSIONS: Record<Formato, {width: number; height: number}> = {
  '9:16': {width: 1080, height: 1920},
  '16:9': {width: 1920, height: 1080},
  '1:1': {width: 1080, height: 1080},
};

export type KitProps = {
  projeto: string;
  formato: Formato | null;
  video?: string;
  // Filled by calculateKitMetadata; never set it by hand.
  kit?: Kit;
};

// A file of the Projeto (an asset such as "kit/logo.png"), served from the public folder.
export const projectFile = (projeto: string, caminho: string) => staticFile(`${projeto}/${caminho}`);

export const loadKit = async (projeto: string, signal?: AbortSignal, video?: string): Promise<Kit> => {
  if (!projeto) return DEFAULT_KIT;
  if (video) {
    const doVideo = await fetch(projectFile(projeto, `videos/${video}/kit.json`), {signal});
    if (doVideo.ok) return (await doVideo.json()) as Kit;
  }
  const resposta = await fetch(projectFile(projeto, 'kit.json'), {signal});
  if (!resposta.ok) throw new Error(`Kit de marca não encontrado: projetos/${projeto}/kit.json`);
  return (await resposta.json()) as Kit;
};

export const calculateKitMetadata = async <P extends KitProps>({
  props,
  abortSignal,
}: Parameters<CalculateMetadataFunction<P>>[0]) => {
  const kit = await loadKit(props.projeto, abortSignal, props.video);
  return {...DIMENSIONS[props.formato ?? kit.formato], props: {...props, kit}};
};

export const scaleToFrame = (px: number, larguraDoQuadro: number, alturaDoQuadro: number) =>
  (px * Math.min(larguraDoQuadro, alturaDoQuadro)) / 1080;

// Deprecated aliases: the helpers were Portuguese before they were renamed to English. They keep
// a Vídeo composition written against the old names compiling; new code uses the names above.
// Removed in a later breaking release, once every Estúdio has refreshed its shared code.
/** @deprecated Use `Font`. */
export type Fonte = Font;
/** @deprecated Use `DEFAULT_KIT`. */
export const KIT_PADRAO = DEFAULT_KIT;
/** @deprecated Use `DIMENSIONS`. */
export const DIMENSOES = DIMENSIONS;
/** @deprecated Use `KitProps`. */
export type PropsDoKit = KitProps;
/** @deprecated Use `projectFile`. */
export const arquivoDoProjeto = projectFile;
/** @deprecated Use `loadKit`. */
export const carregarKit = loadKit;
/** @deprecated Use `calculateKitMetadata`. */
export const calcularMetadadosDoKit = calculateKitMetadata;
/** @deprecated Use `scaleToFrame`. */
export const tamanhoNoQuadro = scaleToFrame;

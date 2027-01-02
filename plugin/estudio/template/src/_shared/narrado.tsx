import React from 'react';
import {AbsoluteFill, Img, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {Video} from '@remotion/media';
import {DEFAULT_KIT, DIMENSIONS, Formato, Kit, KitProps, calculateKitMetadata, scaleToFrame, titleColorOn} from './kit';
import {KitCaptions, Word, captionBand, fontStyle, useKitFonts} from './marca';
import {captionWordsOf, cardTextOf} from './texto-narrado';
import {Fala, FalasDoPlano, useFalas} from './deixas';
import {Colagem, PecaDaColagem} from './colagem';
import {Convite, ConviteDoCanal, conviteFrames} from './convite';
import {Desenho} from './desenho';
import {FotoViva, Vivo} from './foto-viva';
import {Maquete} from './maquete';
import {Marca, Marcas, NoQuadro} from './marcas';
import {Tom, TomEscolhido, sombraDe, tomDaCena} from './tom';
import {
  Camara, CartaoAnimado, Chegada, Fechamento, LABEL_TOP_SHARE, RotuloDeLugar, TituloAnimado, DesenhoVetorial, Movimento, Pelicula, PlanoDe, Pulso, Saida, Textura, cameraOf, entradaFrames, entradaOf, overlapOf, useShotFrames,
} from './movimento';
import {Passo, nascidosDe, passosDoPalco} from './palco';

export const NARRADO_FPS = 30;

const KEN_BURNS_ZOOM = 0.08;
const KEN_BURNS_DRIFT = 0.02;
const CARD_DRIFT = 0.03;
const CARD_GLOW_ALPHA = '40';
const FREE_AREA_TOP = 250 / 1920;
const FREE_AREA_BOTTOM = 420 / 1920;
const GLYPH_WIDTH = 0.65;
const LINE_HEIGHT = 1.1;
const WRAP_LOSS = 1.15;
const CARD_BAR_SPACE = 42;
const CLIP_FILE = /\.(mp4|mov|webm)$/i;
const SVG_FILE = /\.svg$/i;
const FREE_MARGIN = 0.06;
const BLUR_PX = 40;
const BLUR_BRIGHTNESS = 0.45;
const BLUR_SCALE = 1.15;
const SCRIM_ALPHA = 0xb3 / 255;
const VIGNETTE_ALPHA = 0x99 / 255;
const NOTE_SIZE = 30;
const NOTE_BACKGROUND = '#000000A6';

export type {Tom} from './tom';

export const ENQUADRAMENTO_FILE = 'construcao/enquadramento.json';
export const MAPAS_FILE = 'construcao/profundidade/mapas.json';

export type Enquadramento = Movimento & {
  modo?: 'cobrir' | 'inteiro';
  foco?: [number, number];
  ate?: [number, number];
  zoom?: number;
  area?: 'quadro' | 'livre';
  fundo?: 'kit' | 'desfocado';
  clarear?: boolean;
  escurecer?: number;
  tom?: TomEscolhido | boolean;
  escala?: number;
  aviso?: string;
  marcas?: Marca[];
  vivo?: Vivo[];
  passos?: Passo[];
  profundidade?: number;
  recorte?: [number, number][];
  nome?: string;
};

// `cartoes` sets the look of every card of the Vídeo: `fundo` 'brilho' (a slow accent glow, the
// default) or 'liso' (the Kit background alone); `fonte` 'sob-titulo' (a small line under the title,
// the default) or 'rodape' (a line at the card's foot, in the text font at the Kit's body size).
export type EstiloDosCartoes = {fundo?: 'brilho' | 'liso'; fonte?: 'sob-titulo' | 'rodape'};
export type Enquadramentos = {tom?: TomEscolhido; textura?: Textura; cartoes?: EstiloDosCartoes; convite?: Convite | false; cenas?: Record<string, Enquadramento>};

export type NarradoScene = {
  tipo: 'arquivo' | 'ia' | 'animacao' | 'cartao' | 'desenho' | 'maquete';
  inicio: number;
  fim: number;
  visual?: string;
  ativo?: string;
  // The photo the shot shows, when `ativo` is the smaller copy it is drawn from.
  original?: string;
  texto?: string;
  tratamento?: 'limpo' | 'viva' | 'colagem';
};

// The depth map of each photo a living-photo shot shows, by the photo's path in the Vídeo.
export type Mapas = Record<string, {arquivo: string}>;

export type NarradoProps = KitProps & {
  video: string;
  duracao?: number;
  // The frames the last shot holds after the Narração, closing to black. Handed by the scripts.
  fechamento?: number;
  cenas?: NarradoScene[];
  legenda?: Word[];
  enquadramento?: Enquadramentos;
  palavras?: Fala[];
  mapas?: Mapas;
};

type TranscribedWord = {w: string; s: number; e: number};

const videoJson = async <T,>(projeto: string, video: string, arquivo: string, signal?: AbortSignal): Promise<T> => {
  const response = await fetch(staticFile(`${projeto}/videos/${video}/${arquivo}`), {signal});
  if (!response.ok) throw new Error(`Arquivo do Vídeo não encontrado: projetos/${projeto}/videos/${video}/${arquivo}`);
  return (await response.json()) as T;
};

const optionalVideoJson = async <T,>(projeto: string, video: string, arquivo: string, signal?: AbortSignal): Promise<T | null> => {
  const response = await fetch(staticFile(`${projeto}/videos/${video}/${arquivo}`), {signal});
  return response.ok ? ((await response.json()) as T) : null;
};

const narradoMetadataIn = (formato: Formato) => async <P extends NarradoProps>(parameters: Parameters<typeof calculateKitMetadata<P>>[0]) => {
  const {props, abortSignal} = parameters;
  const base = await calculateKitMetadata<P>(parameters);
  const duracao = props.duracao ?? (await videoJson<{duracaoSeg: number}>(props.projeto, props.video, 'narracao/narracao.json', abortSignal)).duracaoSeg;
  const cenas = props.cenas ?? (await videoJson<{cenas: NarradoScene[]}>(props.projeto, props.video, 'plano.json', abortSignal)).cenas;
  const legenda = props.legenda ?? captionWordsOf(
    await videoJson<TranscribedWord[]>(props.projeto, props.video, 'transcricao/palavras.json', abortSignal),
    (await optionalVideoJson<{trechos?: Array<{texto: string}>}>(props.projeto, props.video, 'narracao/trechos.json', abortSignal))?.trechos ?? null,
  );
  const enquadramento = props.enquadramento ?? (await optionalVideoJson<Enquadramentos>(props.projeto, props.video, ENQUADRAMENTO_FILE, abortSignal)) ?? {};
  const hasCues = Boolean(enquadramento.convite) || Object.values(enquadramento.cenas ?? {}).some((quadro) => quadro.marcas || quadro.passos);
  const palavras = props.palavras ?? (hasCues ? await optionalVideoJson<Fala[]>(props.projeto, props.video, 'transcricao/palavras.json', abortSignal) : null) ?? [];
  const isLiving = cenas.some((cena) => cena.tratamento === 'viva');
  const mapas = props.mapas ?? (isLiving ? await optionalVideoJson<{mapas: Mapas}>(props.projeto, props.video, MAPAS_FILE, abortSignal) : null)?.mapas ?? {};
  return {
    ...base,
    ...DIMENSIONS[formato],
    fps: NARRADO_FPS,
    durationInFrames: Math.max(1, Math.round(duracao * NARRADO_FPS) + (props.fechamento ?? 0)),
    props: {...base.props, duracao, cenas, legenda, enquadramento, palavras, mapas},
  };
};

export const calculateNarradoMetadata = narradoMetadataIn('16:9');

export const calculateNarradoCurtoMetadata = narradoMetadataIn('9:16');

const fitFontSize = (characters: number, boxWidth: number, boxHeight: number) =>
  Math.sqrt((boxWidth * boxHeight) / (Math.max(1, characters) * GLYPH_WIDTH * LINE_HEIGHT * WRAP_LOSS));

const useProgress = () => {
  const frame = useCurrentFrame();
  const durationInFrames = useShotFrames();
  return interpolate(frame, [0, durationInFrames], [0, 1], {extrapolateRight: 'clamp'});
};

const KenBurns: React.FC<{index: number; zoom?: number; drift?: boolean; children: React.ReactNode}> = ({index, zoom = KEN_BURNS_ZOOM, drift = true, children}) => {
  const progress = useProgress();
  const direction = index % 2 === 0 ? 1 : -1;
  const driftWidth = drift ? KEN_BURNS_DRIFT : 0;
  const scale = 1 + driftWidth + zoom * progress;
  const shift = direction * driftWidth * (progress - 0.5) * 100;
  return <AbsoluteFill style={{overflow: 'hidden'}}><AbsoluteFill style={{transform: `translateX(${shift}%) scale(${scale})`}}>{children}</AbsoluteFill></AbsoluteFill>;
};

const SOURCE_FOOT_GAP = 24;
const SOURCE_LINE_HEIGHT = 1.25;

const CardSource: React.FC<{kit: Kit; fonte: string; rodape: boolean; bottom: number}> = ({kit, fonte, rodape, bottom}) => {
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const px = (size: number) => scaleToFrame(size, width, height);
  const opacity = interpolate(frame, [8, 20], [0, rodape ? 1 : 0.85], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  if (rodape) {
    return (
      <div style={{position: 'absolute', left: '8%', right: '8%', bottom, textAlign: 'center', opacity,
        ...fontStyle(kit.tipografia.texto), fontSize: px(kit.tipografia.escala.corpo), lineHeight: SOURCE_LINE_HEIGHT, color: titleColorOn(kit.cores)}}
      >
        {fonte}
      </div>
    );
  }
  return (
    <div style={{...fontStyle(kit.tipografia.texto), fontSize: px(26), color: titleColorOn(kit.cores), letterSpacing: '0.04em', textAlign: 'center', marginTop: px(36), maxWidth: '80%', opacity}}>{fonte}</div>
  );
};

const Card: React.FC<{kit: Kit; texto: string; quadro?: Enquadramento; estilo?: EstiloDosCartoes}> = ({kit, texto: completo, quadro = {}, estilo = {}}) => {
  const {titulo: texto, fonte} = cardTextOf(completo);
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const durationInFrames = useShotFrames();
  const px = (size: number) => scaleToFrame(size, width, height);
  const progress = interpolate(frame, [0, durationInFrames], [0, 1], {extrapolateRight: 'clamp'});
  const drift = 1 + CARD_DRIFT * progress;
  const glowAt = 15 + 70 * progress;
  const glow = `radial-gradient(circle at ${glowAt}% 50%, ${kit.cores.destaque}${CARD_GLOW_ALPHA}, ${kit.cores.fundo}00 65%)`;
  const vertical = height > width;
  // The card keeps clear of the caption band in both shapes, so a long title, its bar and its source never touch the captions.
  const captions = captionBand(kit, width, height);
  const clearTop = vertical ? height * FREE_AREA_TOP : 0;
  const clearBottom = vertical ? height * FREE_AREA_BOTTOM : 0;
  const top = captions && captions.to < height / 2 ? Math.max(clearTop, captions.to) : clearTop;
  const footBottom = captions && captions.from > height / 2 ? Math.max(clearBottom, height - captions.from) : clearBottom;
  const rodape = fonte !== null && estilo.fonte === 'rodape';
  // A source at the foot sits in the true foot of a horizontal frame, centred in the room under
  // the caption band, as the Quadros de estilo draw it. Where that room is too small (a vertical
  // frame, whose foot the apps cover, or captions low in the frame) it sits just above the
  // captions and keeps its own line clear of the title above it.
  const sourceHeight = px(kit.tipografia.escala.corpo) * SOURCE_LINE_HEIGHT;
  const underCaptions = captions && captions.from > height / 2 ? height - captions.to : 0;
  const sourceUnder = rodape && !vertical && underCaptions >= sourceHeight + px(SOURCE_FOOT_GAP) * 2;
  const sourceBottom = sourceUnder ? (underCaptions - sourceHeight) / 2 : footBottom + px(SOURCE_FOOT_GAP);
  const bottom = rodape && !sourceUnder ? footBottom + px(SOURCE_FOOT_GAP * 2) + sourceHeight * 2 : footBottom;
  const titleSize = vertical
    ? Math.min(px(kit.tipografia.escala.titulo), fitFontSize([...texto].length, width * 0.8, (height - top - bottom) / (1 + CARD_DRIFT) - px(CARD_BAR_SPACE)))
    : px(kit.tipografia.escala.titulo);
  return (
    <AbsoluteFill style={{background: kit.cores.fundo}}>
      {estilo.fundo === 'liso' ? null : <AbsoluteFill style={{background: glow}} />}
      <div style={{position: 'absolute', left: 0, right: 0, top, bottom, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center'}}>
        {quadro.cartao && quadro.cartao !== 'titulo' ? (
          <div style={{display: 'flex', justifyContent: 'center', width: '100%', transform: `scale(${drift})`}}>
            <CartaoAnimado kit={kit} texto={texto} estilo={quadro.cartao} titleSize={titleSize} titleColor={titleColorOn(kit.cores)} />
          </div>
        ) : (
          <div style={{display: 'flex', justifyContent: 'center', width: '100%', transform: `scale(${drift})`}}>
            <TituloAnimado kit={kit} texto={texto} fontSize={titleSize} color={titleColorOn(kit.cores)} destaque={quadro.destaque} lineHeight={LINE_HEIGHT} />
          </div>
        )}
        {fonte && !rodape ? <CardSource kit={kit} fonte={fonte} rodape={false} bottom={0} /> : null}
      </div>
      {fonte && rodape ? <CardSource kit={kit} fonte={fonte} rodape bottom={sourceBottom} /> : null}
    </AbsoluteFill>
  );
};

const hexAlpha = (alpha: number) => Math.round(alpha * 255).toString(16).padStart(2, '0');

const Grade: React.FC<{kit: Kit; tom?: Tom; escurecer?: number}> = ({kit, tom, escurecer = 0}) => {
  const progress = useProgress();
  const {fundo, destaque} = kit.cores;
  const sombra = tom ? sombraDe(tom) : 0;
  return (
    <>
      {tom ? <AbsoluteFill style={{background: destaque, mixBlendMode: 'multiply', opacity: tom.azul}} /> : null}
      {sombra > 0 ? <AbsoluteFill style={{background: `radial-gradient(ellipse at 50% 45%, ${fundo}00 55%, ${fundo}${hexAlpha(VIGNETTE_ALPHA * sombra)} 100%)`}} /> : null}
      {sombra > 0 ? <AbsoluteFill style={{background: `linear-gradient(to bottom, ${fundo}00 45%, ${fundo}${hexAlpha(SCRIM_ALPHA * sombra)} 100%)`}} /> : null}
      {escurecer > 0 ? <AbsoluteFill style={{background: fundo, opacity: escurecer * progress}} /> : null}
    </>
  );
};

// The file a shot shows: a photo, or a clip, which plays muted.
const Media: React.FC<{src: string; clip: boolean; fit: 'cover' | 'contain'; style?: React.CSSProperties}> = ({src, clip, fit, style}) => {
  const filled: React.CSSProperties = {width: '100%', height: '100%', objectFit: fit, ...style};
  return clip ? <Video src={src} muted objectFit={fit} style={filled} /> : <Img src={src} style={filled} />;
};

// `escala` is the share of the room the picture takes, centred: footage too small to fill the
// frame is shown small and sharp. A clip moves by itself, so nothing grows it.
const Whole: React.FC<{kit: Kit; src: string; clip: boolean; quadro: Enquadramento; filter?: string}> = ({kit, src, clip, quadro, filter}) => {
  const progress = useProgress();
  const {width, height} = useVideoConfig();
  const band = captionBand(kit, width, height);
  const margin = height * FREE_MARGIN;
  const livre = quadro.area === 'livre';
  const top = livre ? (band && band.from < height / 2 ? band.to + margin : margin) : 0;
  const bottom = livre ? (band && band.from > height / 2 ? height - band.from + margin : margin) : 0;
  const side = livre ? width * FREE_MARGIN : 0;
  const scale = (quadro.escala ?? 1) * (clip ? 1 : 1 + (quadro.zoom ?? KEN_BURNS_ZOOM) * progress);
  const blurred = quadro.fundo === 'desfocado';
  return (
    <AbsoluteFill style={{background: kit.cores.fundo}}>
      {blurred
        ? <Media src={src} clip={clip} fit="cover" style={{filter: `blur(${BLUR_PX}px) brightness(${BLUR_BRIGHTNESS})`, transform: `scale(${BLUR_SCALE})`}} />
        : null}
      <div style={{position: 'absolute', top, bottom, left: side, right: side, transform: `scale(${scale})`, mixBlendMode: quadro.clarear && !blurred ? 'lighten' : 'normal'}}>
        <Media src={src} clip={clip} fit="contain" style={{filter}} />
      </div>
    </AbsoluteFill>
  );
};

// A plain note in the top right corner for the whole shot, such as "Imagem ilustrativa".
const Aviso: React.FC<{kit: Kit; texto: string}> = ({kit, texto}) => {
  const {width, height} = useVideoConfig();
  const px = (size: number) => scaleToFrame(size, width, height);
  const top = height * (height > width ? LABEL_TOP_SHARE.vertical : LABEL_TOP_SHARE.horizontal);
  return (
    <div style={{position: 'absolute', right: width * FREE_MARGIN, top, padding: `${px(8)}px ${px(16)}px`, background: NOTE_BACKGROUND, borderRadius: px(6),
      ...fontStyle(kit.tipografia.texto), fontSize: px(NOTE_SIZE), color: '#FFFFFF', letterSpacing: '0.04em'}}
    >
      {texto}
    </div>
  );
};

type FootageProps = {projeto: string; video: string; ativo: string; index: number; kit: Kit; quadro: Enquadramento; tom?: TomEscolhido; viva?: boolean; mapa?: string};

const Footage: React.FC<FootageProps> = ({projeto, video, ativo, index, kit, quadro, tom, viva, mapa}) => {
  const progress = useProgress();
  const {width, height} = useVideoConfig();
  const src = staticFile(`${projeto}/videos/${video}/${ativo}`);
  const graded = tomDaCena(quadro.tom, tom);
  const filter = graded && (graded.brilho !== 1 || graded.saturacao !== 1) ? `brightness(${graded.brilho}) saturate(${graded.saturacao})` : undefined;
  const [x, y] = quadro.foco ?? [50, 50];
  const [toX, toY] = quadro.ate ?? [x, y];
  const objectPosition = `${x + (toX - x) * progress}% ${y + (toY - y) * progress}%`;
  const fill: React.CSSProperties = {width: '100%', height: '100%', objectFit: 'cover', objectPosition, filter};
  const camera = cameraOf(quadro);
  const marksAt = (noQuadro: NoQuadro) => (quadro.marcas ? <Marcas marcas={quadro.marcas} kit={kit} index={index} noQuadro={noQuadro} /> : null);
  const pixelsAt = ([left, top]: [number, number]): [number, number] => [(left / 100) * width, (top / 100) * height];
  const still = viva ? (
    <FotoViva src={src} mapaSrc={mapa ? staticFile(`${projeto}/videos/${video}/${mapa}`) : null} foco={[x + (toX - x) * progress, y + (toY - y) * progress]}
      camera={camera ?? 'deriva'} index={index} progress={progress} profundidade={quadro.profundidade} vivo={quadro.vivo} filter={filter}
      sobre={(naFoto, desvio) => marksAt((ponto, preso) => {
        const [left, top] = naFoto(...pixelsAt(ponto));
        const [dx, dy] = desvio(...naFoto(...pixelsAt(preso ?? ponto)));
        return [left + dx, top + dy];
      })}
    />
  ) : <><Img src={src} style={fill} />{marksAt(pixelsAt)}</>;
  const photo = camera && camera !== 'deriva'
    ? <Camara camera={camera} index={index} zoom={quadro.zoom}>{still}</Camara>
    : <KenBurns index={index} zoom={quadro.zoom} drift={!quadro.ate}>{still}</KenBurns>;
  if (SVG_FILE.test(ativo) && quadro.desenhar) return <DesenhoVetorial src={src} fundo={kit.cores.fundo} />;
  const clip = CLIP_FILE.test(ativo);
  const filling = clip ? <Media src={src} clip fit="cover" style={fill} /> : photo;
  const picture = quadro.modo === 'inteiro' ? <Whole kit={kit} src={src} clip={clip} quadro={quadro} filter={filter} /> : filling;
  return (
    <AbsoluteFill style={{background: kit.cores.fundo}}>
      {picture}
      <Grade kit={kit} tom={graded} escurecer={quadro.escurecer} />
      <Pulso clima={quadro.clima} fundo={kit.cores.fundo} />
      {quadro.rotulo?.titulo ? <RotuloDeLugar kit={kit} rotulo={quadro.rotulo} /> : null}
      {quadro.aviso ? <Aviso kit={kit} texto={quadro.aviso} /> : null}
    </AbsoluteFill>
  );
};

const isPalco = (cena?: NarradoScene) => cena?.tipo === 'desenho' || cena?.tipo === 'maquete';
const isColagem = (cena?: NarradoScene) => (cena?.tipo === 'arquivo' || cena?.tipo === 'ia') && cena.tratamento === 'colagem';
// The next shot of one drawing, one maquette or one collage goes on from where the last one stopped: no cut is seen.
export const seguePalco = (cenas: NarradoScene[], index: number) => index > 0 && (isColagem(cenas[index])
  ? isColagem(cenas[index - 1])
  : isPalco(cenas[index]) && cenas[index].ativo !== undefined && cenas[index - 1].ativo === cenas[index].ativo);

const Palco: React.FC<{cenas: NarradoScene[]; index: number; projeto: string; video: string; kit: Kit; enquadramento: Enquadramentos}> = ({cenas, index, projeto, video, kit, enquadramento}) => {
  const palavras = useFalas();
  const cena = cenas[index];
  const passosDe = (n: number) => enquadramento.cenas?.[String(n + 1)]?.passos ?? [];
  const quadro = enquadramento.cenas?.[String(index + 1)] ?? {};
  const src = staticFile(`${projeto}/videos/${video}/${cena.ativo}`);
  const stage = {src, kit, passos: passosDoPalco(cenas, index, passosDe, palavras, NARRADO_FPS), todos: passosDoPalco(cenas, cenas.length - 1 - [...cenas].reverse().findIndex(({ativo}) => ativo === cena.ativo), passosDe, palavras, NARRADO_FPS), nascem: nascidosDe(cenas, cena.ativo, passosDe)};
  return (
    <AbsoluteFill>
      {cena.tipo === 'maquete' ? <Maquete {...stage} /> : <Desenho {...stage} />}
      {quadro.rotulo?.titulo ? <RotuloDeLugar kit={kit} rotulo={quadro.rotulo} /> : null}
      {quadro.aviso ? <Aviso kit={kit} texto={quadro.aviso} /> : null}
    </AbsoluteFill>
  );
};

const MesaDeColagem: React.FC<{cenas: NarradoScene[]; index: number; projeto: string; video: string; kit: Kit; enquadramento: Enquadramentos}> = ({cenas, index, projeto, video, kit, enquadramento}) => {
  let first = index;
  while (seguePalco(cenas, first)) first -= 1;
  let last = index;
  while (last + 1 < cenas.length && seguePalco(cenas, last + 1)) last += 1;
  const quadroDe = (n: number) => enquadramento.cenas?.[String(n + 1)] ?? {};
  const pecas = cenas.slice(first, last + 1).map((cena, n): PecaDaColagem => {
    const {recorte, nome, marcas, foco, zoom} = quadroDe(first + n);
    return {src: staticFile(`${projeto}/videos/${video}/${cena.ativo}`), index: first + n, recorte, nome, marcas, foco, zoom};
  });
  const quadro = quadroDe(index);
  return (
    <AbsoluteFill>
      <Colagem pecas={pecas} atual={index - first} kit={kit} />
      {quadro.rotulo?.titulo ? <RotuloDeLugar kit={kit} rotulo={quadro.rotulo} /> : null}
      {quadro.aviso ? <Aviso kit={kit} texto={quadro.aviso} /> : null}
    </AbsoluteFill>
  );
};

type ShotProps = {cenas: NarradoScene[]; index: number; projeto: string; video: string; kit: Kit; enquadramento: Enquadramentos; mapas: Mapas};

const Shot: React.FC<ShotProps> = ({cenas, index, projeto, video, kit, enquadramento, mapas}) => {
  const cena = cenas[index];
  const quadro = enquadramento.cenas?.[String(index + 1)] ?? {};
  if (cena.tipo === 'cartao') return <Card kit={kit} texto={cena.texto ?? ''} quadro={quadro} estilo={enquadramento.cartoes} />;
  if (!cena.ativo) throw new Error(`A cena ${index + 1} (${cena.tipo}, ${cena.inicio} s) ainda não tem o ativo que ela mostra`);
  if (isPalco(cena)) return <Palco cenas={cenas} index={index} projeto={projeto} video={video} kit={kit} enquadramento={enquadramento} />;
  if (isColagem(cena)) return <MesaDeColagem cenas={cenas} index={index} projeto={projeto} video={video} kit={kit} enquadramento={enquadramento} />;
  return <Footage projeto={projeto} video={video} ativo={cena.ativo} index={index} kit={kit} quadro={quadro} tom={enquadramento.tom} viva={cena.tratamento === 'viva'} mapa={mapas[cena.original ?? cena.ativo]?.arquivo} />;
};

// A Kit that names a dissolve anywhere in its transition ("fusão lenta", "corte seco e fusão lenta")
// dissolves the shots that set no arrival of their own.
export const isFusao = (transicao: string) => /\bfus/.test(transicao.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());

export const Narrado: React.FC<NarradoProps> = ({projeto, video, cenas = [], legenda = [], kit = DEFAULT_KIT, enquadramento = {}, palavras = [], mapas = {}, fechamento = 0}) => {
  useKitFonts(kit, projeto);
  const {fps, durationInFrames} = useVideoConfig();
  const fusaoDoKit = isFusao(kit.movimento.transicao);
  const fade = Math.round((kit.movimento.entradaMs / 1000) * fps);
  const convite = enquadramento.convite || null;
  const falaDoConvite = palavras[convite?.gatilho?.indice ?? -1];
  const entradas = cenas.map((_, index) => (seguePalco(cenas, index) ? 'corte' : entradaOf(enquadramento.cenas?.[String(index + 1)] ?? {}, fusaoDoKit)));
  return (
    <AbsoluteFill style={{background: kit.cores.fundo}}>
      {cenas.map((cena, index) => {
        const from = Math.round(cena.inicio * fps);
        const last = index === cenas.length - 1;
        const proxima = last ? null : entradas[index + 1];
        const end = last ? durationInFrames : proxima === null ? Math.round(cena.fim * fps) : Math.min(durationInFrames, Math.round(cena.fim * fps) + overlapOf(proxima, fade));
        const entrada = index === 0 ? 'corte' : entradas[index];
        return (
          <Sequence key={`${cena.inicio}-${index}`} from={from} durationInFrames={Math.max(1, end - from)}>
            <PlanoDe frames={Math.max(1, end - from)}>
            <Chegada entrada={entrada} frames={entradaFrames(entrada, fade)} index={index} kit={kit}>
              <Saida proxima={proxima} frames={proxima ? entradaFrames(proxima, fade) : 0}>
                <FalasDoPlano palavras={palavras} inicio={from}>
                  <Shot cenas={cenas} index={index} projeto={projeto} video={video} kit={kit} enquadramento={enquadramento} mapas={mapas} />
                </FalasDoPlano>
              </Saida>
            </Chegada>
            </PlanoDe>
          </Sequence>
        );
      })}
      <Pelicula textura={enquadramento.textura} />
      {convite && falaDoConvite ? (
        <Sequence from={Math.round(falaDoConvite.s * fps)} durationInFrames={conviteFrames(fps)}>
          <ConviteDoCanal kit={kit} lado={convite.lado} />
        </Sequence>
      ) : null}
      <KitCaptions kit={kit} palavras={legenda} sombra />
      <Fechamento frames={fechamento} />
    </AbsoluteFill>
  );
};

import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import convite from './convite.json' with {type: 'json'};
import {Gatilho} from './deixas';
import {Kit, scaleToFrame, titleColorOn} from './kit';
import {captionBand, fontStyle} from './marca';
import {inkOn} from './marcas';

// The Convite: a few seconds over the picture, once in a long Vídeo, that ask for the like, the
// subscription and the bell while the Narração goes on. Only the subscription is clicked, because it
// is what makes a channel grow (ADR 0039): a pointer comes for its button, and the like and the bell
// light up by themselves. It is drawn from the Kit's colours and font, never from YouTube's. The
// studio's scripts read the same numbers.
export type Convite = {gatilho: Gatilho; lado?: 'esquerda' | 'direita'};

const ENTER_SECONDS = 0.45;
const LEAVE_SECONDS = 0.45;
const LIGHT_SECONDS = 0.45;
const TRAVEL_SECONDS = 0.8;
const HOVER_SECONDS = 0.25;
const PRESS_SECONDS = 0.12;
const SPRING_SECONDS = 0.6;
const WIPE_SECONDS = 0.38;
const CHECK_SECONDS = 0.3;
const BURST_SECONDS = 0.55;
const GLOW_SECONDS = 1.1;
const POINTER_STAYS_SECONDS = 0.5;
const CAPTION_GAP = 28;
const PANEL_ALPHA = 'E6';
const ICON = 68;
const GAP = 28;
const PADDING = 26;
const BUTTON = {width: convite.painel.largura - PADDING * 2 - ICON * 2 - GAP * 2, height: 92, text: 44};
const POINTER = 62;
const BURST = {rays: 14, from: 14, length: 30, travel: 30, width: 6};

const PANEL = {width: convite.painel.largura, height: PADDING * 2 + BUTTON.height};
const MIDDLE = PANEL.height / 2;
const THUMB_AT = PADDING + ICON / 2;
const BUTTON_FROM = PADDING + ICON + GAP;
const BUTTON_AT = BUTTON_FROM + BUTTON.width / 2;
const BELL_AT = PANEL.width - PADDING - ICON / 2;
// Where the pointer presses: past the last letter of what the button asks, so that it hides none.
const PRESSED = {x: BUTTON_AT + 134, y: MIDDLE + 14};

const THUMB_PATH = 'M7 10.5 11 2.6c1.5 0 2.7 1.2 2.7 2.7v3.9h5.5c1.3 0 2.3 1.2 2.1 2.5l-1.2 7.6c-.2 1-1 1.7-2.1 1.7H7Z';
const CUFF_PATH = 'M2.6 10.5H7V21H2.6Z';
const BELL_PATH = 'M12 2.8c-3.6 0-6.2 2.8-6.2 6.3v4.4L3.9 17v1h16.2v-1l-1.9-3.5V9.1c0-3.5-2.6-6.3-6.2-6.3Z';
const CLAPPER_PATH = 'M9.7 19.6a2.4 2.4 0 0 0 4.6 0Z';
const POINTER_PATH = 'M5 2.5v16.2l4.1-3.8 2.7 6.3 2.9-1.2-2.7-6.2h5.6Z';
const CHECK_PATH = 'M4.5 12.5 9.7 17.7 19.5 6.8';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const {cliqueSeg: CLICK, acendeSeg: LIGHTS} = convite;

const textsOf = (idioma = 'pt') => {
  const language = idioma.split('-')[0].toLowerCase();
  return Object.hasOwn(convite.botao, language) ? convite.botao[language as keyof typeof convite.botao] : convite.botao.en;
};

const litAt = (now: number, from: number) => interpolate(now, [from, from + LIGHT_SECONDS], [0, 1], {...clamp, easing: Easing.inOut(Easing.quad)});
const sinceClick = (now: number, seconds: number, delay = 0) => interpolate(now, [CLICK + delay, CLICK + delay + seconds], [0, 1], clamp);

// The button swells under the pointer, gives way when it is pressed and springs back past its size.
const buttonScale = (now: number) => {
  const hovered = interpolate(now, [CLICK - PRESS_SECONDS - HOVER_SECONDS, CLICK - PRESS_SECONDS, CLICK], [1, 1.05, 0.88], clamp);
  if (now < CLICK) return hovered;
  const spring = sinceClick(now, SPRING_SECONDS);
  return 1 - 0.12 * Math.exp(-4.5 * spring) * Math.cos(spring * Math.PI * 3) * (1 - spring);
};

const Icon: React.FC<{at: number; lit: number; line: string; fill: string; paths: string[]}> = ({at, lit, line, fill, paths}) => (
  <svg viewBox="0 0 24 24" width={ICON} height={ICON} style={{position: 'absolute', left: at - ICON / 2, top: MIDDLE - ICON / 2, overflow: 'visible'}}>
    {paths.map((d) => <path key={d} d={d} fill={fill} fillOpacity={lit} stroke={line} strokeWidth={1.7} strokeLinejoin="round" />)}
  </svg>
);

const FACE: React.CSSProperties = {position: 'absolute', inset: 0, boxSizing: 'border-box', borderRadius: BUTTON.height / 2, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, whiteSpace: 'nowrap', lineHeight: 1};

// Two faces, one over the other: the second opens in a circle from the point that was pressed, and
// its check is drawn as a pen would.
const SubscribeButton: React.FC<{now: number; kit: Kit; panel: string; line: string}> = ({now, kit, panel, line}) => {
  const [ask, done] = textsOf(kit.canal?.idioma);
  const ink = inkOn(kit);
  const {destaque} = kit.cores;
  const opened = sinceClick(now, WIPE_SECONDS);
  const checked = interpolate(now, [CLICK + WIPE_SECONDS / 2, CLICK + WIPE_SECONDS / 2 + CHECK_SECONDS], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const [pressedX, pressedY] = [PRESSED.x - BUTTON_FROM, PRESSED.y - PADDING];
  const reach = Math.hypot(Math.max(pressedX, BUTTON.width - pressedX), Math.max(pressedY, BUTTON.height - pressedY));
  const flash = interpolate(now, [CLICK - PRESS_SECONDS, CLICK, CLICK + 0.25], [0, 0.35, 0], clamp);
  return (
    <div style={{position: 'absolute', left: BUTTON_FROM, top: PADDING, width: BUTTON.width, height: BUTTON.height, transform: `scale(${buttonScale(now)})`,
      ...fontStyle(kit.tipografia.texto), fontWeight: Math.max(600, kit.tipografia.texto.peso), fontSize: BUTTON.text}}
    >
      {opened < 1 ? (
        <div style={{...FACE, background: destaque, border: `3px solid ${destaque}`, color: ink}}>
          {ask}
          <div style={{position: 'absolute', inset: -3, borderRadius: BUTTON.height / 2, background: ink, opacity: flash}} />
        </div>
      ) : null}
      {opened > 0 ? (
        <div style={{...FACE, background: panel, border: `3px solid ${line}`, color: line, clipPath: `circle(${reach * opened}px at ${pressedX}px ${pressedY}px)`}}>
          <svg viewBox="0 0 24 24" width={42} height={42}>
            <path d={CHECK_PATH} pathLength={1} fill="none" stroke={line} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 1.2" strokeDashoffset={1 - checked} opacity={checked > 0 ? 1 : 0} />
          </svg>
          {done}
        </div>
      ) : null}
    </div>
  );
};

// Short rays that leave the edge of the button all around as it is pressed.
const Burst: React.FC<{now: number; colors: [string, string]}> = ({now, colors}) => {
  const grown = interpolate(now, [CLICK, CLICK + BURST_SECONDS], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  if (grown <= 0 || grown >= 1) return null;
  const [halfWidth, halfHeight] = [BUTTON.width / 2, BUTTON.height / 2];
  return (
    <svg width={PANEL.width} height={PANEL.height} style={{position: 'absolute', inset: 0, overflow: 'visible'}}>
      {Array.from({length: BURST.rays}, (_, n) => {
        const angle = ((n + 0.5) / BURST.rays) * Math.PI * 2;
        const [x, y] = [Math.cos(angle), Math.sin(angle)];
        const edge = 1 / Math.max(Math.abs(x) / halfWidth, Math.abs(y) / halfHeight);
        const near = edge + BURST.from + BURST.travel * grown;
        const far = near + BURST.length * (1 - grown);
        return <line key={n} x1={BUTTON_AT + x * near} y1={MIDDLE + y * near} x2={BUTTON_AT + x * far} y2={MIDDLE + y * far} stroke={colors[n % 2]} strokeWidth={BURST.width} strokeLinecap="round" opacity={1 - grown ** 3} />;
      })}
    </svg>
  );
};

const Pointer: React.FC<{now: number}> = ({now}) => {
  const [comes, arrives] = [CLICK - PRESS_SECONDS - HOVER_SECONDS - TRAVEL_SECONDS, CLICK - PRESS_SECONDS - HOVER_SECONDS / 2];
  const leaves = CLICK + POINTER_STAYS_SECONDS;
  const travelled = interpolate(now, [comes, arrives], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const gone = interpolate(now, [leaves, leaves + TRAVEL_SECONDS / 2], [0, 1], {...clamp, easing: Easing.in(Easing.quad)});
  if (travelled <= 0 || gone >= 1) return null;
  // A hand moves in an arc, not along a ruler.
  const x = PRESSED.x + 210 * (1 - travelled) + 70 * Math.sin(travelled * Math.PI) + 40 * gone;
  const y = PRESSED.y + 170 * (1 - travelled) + 50 * gone;
  const press = interpolate(now, [CLICK - PRESS_SECONDS, CLICK, CLICK + 0.2], [1, 0.8, 1], clamp);
  return (
    <svg viewBox="0 0 24 24" width={POINTER} height={POINTER} style={{position: 'absolute', left: x - POINTER * 0.2, top: y - POINTER * 0.1, opacity: Math.min(1, travelled * 6) * (1 - gone), transform: `scale(${press})`, transformOrigin: '20% 10%', filter: 'drop-shadow(0 4px 6px #000000A6)'}}>
      <path d={POINTER_PATH} fill="#FFFFFF" stroke="#111111" strokeWidth={1.4} strokeLinejoin="round" />
    </svg>
  );
};

export const conviteFrames = (fps: number) => Math.round(convite.duracaoSeg * fps);

// Drawn inside its own Sequence, whose frame 0 is the word it starts on.
export const ConviteDoCanal: React.FC<{kit: Kit; lado?: Convite['lado']}> = ({kit, lado = 'esquerda'}) => {
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const now = frame / fps;
  const left = lado === 'esquerda';
  const px = (size: number) => scaleToFrame(size, width, height);
  const arrived = interpolate(now, [0, ENTER_SECONDS], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  const gone = interpolate(now, [convite.duracaoSeg - LEAVE_SECONDS, convite.duracaoSeg - 1 / fps], [0, 1], {...clamp, easing: Easing.in(Easing.cubic)});
  const shown = arrived * (1 - gone);
  const band = captionBand(kit, width, height);
  // Above the captions the Kit burns at the foot, else clear of the player's own bar and captions.
  const bottom = band && band.from > height / 2 ? height - band.from + px(CAPTION_GAP) : height * convite.painel.doPe;
  const line = titleColorOn(kit.cores);
  const {destaque, fundo} = kit.cores;
  const glow = now < CLICK ? 0 : 1 - sinceClick(now, GLOW_SECONDS);
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', bottom, [left ? 'left' : 'right']: width * convite.painel.doLado, width: PANEL.width, height: PANEL.height,
        transform: `translateX(${(left ? -1 : 1) * (1 - shown) * px(120)}px) scale(${px(1)})`, transformOrigin: left ? '0% 100%' : '100% 100%', opacity: shown}}
      >
        <div style={{position: 'absolute', inset: 0, borderRadius: 34, background: `${fundo}${PANEL_ALPHA}`, border: `2px solid ${line}33`, boxSizing: 'border-box', boxShadow: '0 10px 34px #00000073'}} />
        <div style={{position: 'absolute', inset: 0, borderRadius: 34, boxShadow: `0 0 ${20 + 24 * glow}px ${4 * glow}px ${destaque}`, opacity: 0.45 * glow}} />
        <Icon at={THUMB_AT} lit={litAt(now, LIGHTS.curtir)} line={line} fill={destaque} paths={[CUFF_PATH, THUMB_PATH]} />
        <Icon at={BELL_AT} lit={litAt(now, LIGHTS.sininho)} line={line} fill={destaque} paths={[BELL_PATH, CLAPPER_PATH]} />
        <SubscribeButton now={now} kit={kit} panel={fundo} line={line} />
        <Burst now={now} colors={[destaque, line]} />
        <Pointer now={now} />
      </div>
    </AbsoluteFill>
  );
};

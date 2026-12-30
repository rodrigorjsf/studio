import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import convite from './convite.json' with {type: 'json'};
import {Gatilho} from './deixas';
import {Kit, scaleToFrame, titleColorOn} from './kit';
import {captionBand, fontStyle} from './marca';
import {inkOn} from './marcas';

// The Convite: a few seconds over the picture, once in a long Vídeo, in which a pointer likes it,
// subscribes to the channel and turns its bell on while the Narração goes on. It is drawn from the
// Kit's colours and font, never from YouTube's. The studio's scripts read the same numbers.
export type Convite = {gatilho: Gatilho; lado?: 'esquerda' | 'direita'};

const ENTER_SECONDS = 0.45;
const LEAVE_SECONDS = 0.45;
const TRAVEL_SECONDS = 0.5;
const PRESS_SECONDS = 0.22;
const RING_SECONDS = 1.1;
const RING_TURNS = 4;
const RING_DEGREES = 20;
const FILL_SECONDS = 0.18;
// Clear of the player's own bar and captions, which cover the foot of the picture, and of the sides.
const FOOT_SHARE = 0.18;
const SIDE_SHARE = 0.05;
const CAPTION_GAP = 28;
const PANEL_ALPHA = 'E6';
const ICON = 72;
const BUTTON = {width: 312, height: 88, text: 42};
const GAP = 30;
const PADDING = 26;
const POINTER = 54;

const PANEL = {width: PADDING * 2 + ICON * 2 + GAP * 2 + BUTTON.width, height: PADDING * 2 + BUTTON.height};
const MIDDLE = PANEL.height / 2;
const THUMB_AT = PADDING + ICON / 2;
const BUTTON_AT = PADDING + ICON + GAP + BUTTON.width / 2;
const BELL_AT = PANEL.width - PADDING - ICON / 2;

const THUMB_PATH = 'M7 10.5 11 2.6c1.5 0 2.7 1.2 2.7 2.7v3.9h5.5c1.3 0 2.3 1.2 2.1 2.5l-1.2 7.6c-.2 1-1 1.7-2.1 1.7H7Z';
const CUFF_PATH = 'M2.6 10.5H7V21H2.6Z';
const BELL_PATH = 'M12 2.8c-3.6 0-6.2 2.8-6.2 6.3v4.4L3.9 17v1h16.2v-1l-1.9-3.5V9.1c0-3.5-2.6-6.3-6.2-6.3Z';
const CLAPPER_PATH = 'M9.7 19.6a2.4 2.4 0 0 0 4.6 0Z';
const POINTER_PATH = 'M5 2.5v16.2l4.1-3.8 2.7 6.3 2.9-1.2-2.7-6.2h5.6Z';
const CHECK_PATH = 'M4.5 12.5 9.7 17.7 19.5 6.8';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const {curtir, inscrever, sininho} = convite.cliques;

const textsOf = (idioma = 'pt') => {
  const language = idioma.split('-')[0].toLowerCase();
  return Object.hasOwn(convite.botao, language) ? convite.botao[language as keyof typeof convite.botao] : convite.botao.en;
};

// 1 at rest, a little smaller while the pointer presses.
const pressAt = (now: number, click: number) => interpolate(now, [click - PRESS_SECONDS / 2, click, click + PRESS_SECONDS], [1, 0.88, 1], clamp);
const filledAt = (now: number, click: number) => interpolate(now, [click, click + FILL_SECONDS], [0, 1], clamp);

const Icon: React.FC<{at: number; scale: number; turn?: number; filled: number; line: string; fill: string; paths: string[]}> = ({at, scale, turn = 0, filled, line, fill, paths}) => (
  <svg viewBox="0 0 24 24" width={ICON} height={ICON}
    style={{position: 'absolute', left: at - ICON / 2, top: MIDDLE - ICON / 2, overflow: 'visible', transform: `scale(${scale}) rotate(${turn}deg)`, transformOrigin: turn === 0 ? '50% 50%' : '50% 12%'}}
  >
    {paths.map((d) => <path key={d} d={d} fill={fill} fillOpacity={filled} stroke={line} strokeWidth={1.7} strokeLinejoin="round" />)}
  </svg>
);

// A ring that opens from where the pointer pressed.
const Ripple: React.FC<{now: number; click: number; at: number; color: string}> = ({now, click, at, color}) => {
  const grown = interpolate(now, [click, click + 0.45], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  if (grown <= 0 || grown >= 1) return null;
  const size = 40 + 110 * grown;
  return <div style={{position: 'absolute', left: at - size / 2, top: MIDDLE - size / 2, width: size, height: size, borderRadius: '50%', border: `4px solid ${color}`, opacity: 0.8 * (1 - grown)}} />;
};

const SubscribeButton: React.FC<{now: number; kit: Kit; panel: string; line: string}> = ({now, kit, panel, line}) => {
  const [ask, done] = textsOf(kit.canal?.idioma);
  const subscribed = now >= inscrever;
  const color = subscribed ? line : inkOn(kit);
  return (
    <div style={{position: 'absolute', left: BUTTON_AT - BUTTON.width / 2, top: MIDDLE - BUTTON.height / 2, width: BUTTON.width, height: BUTTON.height, boxSizing: 'border-box',
      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, borderRadius: BUTTON.height / 2, transform: `scale(${pressAt(now, inscrever)})`,
      background: subscribed ? panel : kit.cores.destaque, border: `3px solid ${subscribed ? line : kit.cores.destaque}`,
      ...fontStyle(kit.tipografia.texto), fontWeight: Math.max(600, kit.tipografia.texto.peso), fontSize: BUTTON.text, lineHeight: 1, color, whiteSpace: 'nowrap'}}
    >
      {subscribed ? <svg viewBox="0 0 24 24" width={38} height={38}><path d={CHECK_PATH} fill="none" stroke={color} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" /></svg> : null}
      {subscribed ? done : ask}
    </div>
  );
};

const Pointer: React.FC<{now: number}> = ({now}) => {
  const stops = [curtir - TRAVEL_SECONDS, curtir, inscrever - TRAVEL_SECONDS, inscrever, sininho - TRAVEL_SECONDS, sininho, sininho + TRAVEL_SECONDS];
  const eased = {...clamp, easing: Easing.inOut(Easing.cubic)};
  const x = interpolate(now, stops, [THUMB_AT + 90, THUMB_AT, THUMB_AT, BUTTON_AT + 60, BUTTON_AT + 60, BELL_AT, BELL_AT + 60], eased);
  const y = interpolate(now, stops, [PANEL.height + 60, MIDDLE + 8, MIDDLE + 8, MIDDLE + 16, MIDDLE + 16, MIDDLE + 8, PANEL.height + 60], eased);
  const opacity = interpolate(now, [stops[0], stops[0] + 0.15, sininho + 0.2, sininho + TRAVEL_SECONDS], [0, 1, 1, 0], clamp);
  const press = [curtir, inscrever, sininho].reduce((scale, click) => scale * pressAt(now, click), 1);
  return (
    <svg viewBox="0 0 24 24" width={POINTER} height={POINTER} style={{position: 'absolute', left: x - POINTER * 0.2, top: y - POINTER * 0.1, opacity, transform: `scale(${press})`, transformOrigin: '20% 10%', filter: 'drop-shadow(0 3px 5px #00000099)'}}>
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
  const bottom = band && band.from > height / 2 ? height - band.from + px(CAPTION_GAP) : height * FOOT_SHARE;
  const line = titleColorOn(kit.cores);
  const {destaque, fundo} = kit.cores;
  const ringing = interpolate(now, [sininho, sininho + RING_SECONDS], [0, 1], clamp);
  const turn = RING_DEGREES * Math.sin(ringing * RING_TURNS * Math.PI * 2) * (1 - ringing);
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', bottom, [left ? 'left' : 'right']: width * SIDE_SHARE, width: PANEL.width, height: PANEL.height,
        transform: `translateX(${(left ? -1 : 1) * (1 - shown) * px(120)}px) scale(${px(1)})`, transformOrigin: left ? '0% 100%' : '100% 100%', opacity: shown}}
      >
        <div style={{position: 'absolute', inset: 0, borderRadius: 34, background: `${fundo}${PANEL_ALPHA}`, border: `2px solid ${line}33`, boxSizing: 'border-box', boxShadow: '0 10px 34px #00000073'}} />
        <Icon at={THUMB_AT} scale={pressAt(now, curtir)} filled={filledAt(now, curtir)} line={line} fill={destaque} paths={[CUFF_PATH, THUMB_PATH]} />
        <SubscribeButton now={now} kit={kit} panel={fundo} line={line} />
        <Icon at={BELL_AT} scale={pressAt(now, sininho)} turn={turn} filled={filledAt(now, sininho)} line={line} fill={destaque} paths={[BELL_PATH, CLAPPER_PATH]} />
        <Ripple now={now} click={curtir} at={THUMB_AT} color={destaque} />
        <Ripple now={now} click={inscrever} at={BUTTON_AT + 60} color={line} />
        <Ripple now={now} click={sininho} at={BELL_AT} color={destaque} />
        <Pointer now={now} />
      </div>
    </AbsoluteFill>
  );
};

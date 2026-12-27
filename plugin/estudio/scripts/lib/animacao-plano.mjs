// What the Plano of a Narrado Vídeo says of its `animacao` shots: the short 3D clips the studio draws
// with the Blender of her computer (ADR 0035). `nivel` is how far the clip is taken: `realista` shows the
// main object or event of the Vídeo and is taken as far as this computer can, `explicativa` is a maquette
// that makes a place, a height or an order understood and may look simple.
import { isNumber } from './gatilho.mjs';
import { isText } from './valores.mjs';

export const REALISTA = 'realista';
export const EXPLICATIVA = 'explicativa';
export const NIVEIS = [REALISTA, EXPLICATIVA];
export const isAnimation = (cena) => cena?.tipo === 'animacao';

// Every second is drawn frame by frame on her graphics card, and judged frame by frame.
export const LONGEST_ANIMATION_SECONDS = 12;
// One realista shot took nine of the sixteen hours the 3D of a Vídeo cost (ADR 0036).
const MOST_REALISTIC_SHOTS = 1;
const PURPOSES_OF_EXPLICATIVA = ['situar', 'explicar'];
const MODEL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function animationShotProblem(cena) {
  if (!isAnimation(cena)) return cena?.nivel === undefined ? null : 'nivel is how far a 3D animation is taken: only an animacao shot has it';
  const {
    nivel, modelo, entende, medidas, funcao, inicio, fim,
  } = cena;
  if (!NIVEIS.includes(nivel)) return `animacao needs its nivel: ${REALISTA} (the main object or event, as real as this computer can draw it) or ${EXPLICATIVA} (a maquette that makes a place, a height or an order understood)`;
  if (typeof modelo !== 'string' || !MODEL_NAME.test(modelo)) return 'animacao needs modelo: the short name of the 3D model it uses (small letters, digits and dashes), the same for every shot of one object';
  if (!isText(entende)) return 'animacao needs entende: the one thing the viewer understands after it that no photograph shows';
  if (!Array.isArray(medidas) || medidas.length === 0 || !medidas.every(isText)) return 'animacao needs its medidas: each height, width, distance and count it is built from, one line each, with its source';
  if (nivel === EXPLICATIVA && funcao !== undefined && !PURPOSES_OF_EXPLICATIVA.includes(funcao)) return `an ${EXPLICATIVA} animacao is there to ${PURPOSES_OF_EXPLICATIVA.join(' or ')}: to ${funcao}, use a ${REALISTA} one or another look`;
  const seconds = isNumber(inicio) && isNumber(fim) ? Math.round((fim - inicio) * 1000) / 1000 : 0;
  return seconds > LONGEST_ANIMATION_SECONDS ? `an animacao lasts at most ${LONGEST_ANIMATION_SECONDS} s (this one ${Math.round(seconds * 100) / 100} s): split it, or give part of it another look` : null;
}

// A Short shows the clips its long Vídeo already drew, and only what it draws itself counts.
export function realisticShotsProblem(cenas, { curto }) {
  const isDrawnHere = ({ ativo }) => !curto || ativo === undefined;
  const numbers = cenas.flatMap((cena, index) => (isAnimation(cena) && cena.nivel === REALISTA && isDrawnHere(cena) ? [index + 1] : []));
  return numbers.length <= MOST_REALISTIC_SHOTS ? null
    : `cenas ${numbers.join(', ')} are ${REALISTA}: each takes hours of this computer and much of the plan's usage, so a Vídeo has at most ${MOST_REALISTIC_SHOTS}. Keep the moment the Vídeo is about, and make the others ${EXPLICATIVA} or another look`;
}

// What the 3D of the Vídeo adds up to, so she approves a Plano knowing it. Null when it has none.
export function animationsOf(cenas) {
  const shots = cenas.filter(isAnimation);
  if (shots.length === 0) return null;
  const countOf = (level) => shots.filter(({ nivel }) => nivel === level).length;
  const seconds = shots.reduce((sum, { inicio, fim }) => sum + (isNumber(inicio) && isNumber(fim) ? fim - inicio : 0), 0);
  return {
    realistas: countOf(REALISTA),
    explicativas: countOf(EXPLICATIVA),
    modelos: [...new Set(shots.map(({ modelo }) => modelo).filter(isText))],
    segundos: Math.round(seconds * 10) / 10,
  };
}

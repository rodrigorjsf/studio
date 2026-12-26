import { CLIP_FILE } from './layout.mjs';
import { isNumber } from './gatilho.mjs';

// What a shot is there to do for whoever watches (`funcao`), and the looks that can do it
// (ADR 0029). The look follows from the sentence, never the other way round.
export const LOOKS_OF_PURPOSE = {
  situar: ['limpo', 'viva', 'filmagem', 'maquete', 'desenho', 'animacao', 'colagem', 'cartao'],
  mostrar: ['viva', 'limpo', 'filmagem', 'animacao'],
  explicar: ['desenho', 'maquete', 'animacao', 'colagem', 'viva', 'limpo', 'filmagem', 'cartao'],
  provar: ['colagem', 'limpo', 'cartao', 'filmagem'],
  sentir: ['limpo', 'cartao', 'filmagem'],
};
export const PURPOSES = Object.keys(LOOKS_OF_PURPOSE);
// How a still picture is drawn: clean, as a living photo (depth under a moving camera), or laid on
// the paper table of a collage beside the pictures of the shots around it.
export const PICTURE_LOOKS = ['limpo', 'viva', 'colagem'];

export const LONGEST_LOOK_SECONDS = { longo: 30, curto: 15 };
export const LARGEST_LOOK_SHARE = 0.5;
export const LARGEST_CARD_SHARE = 0.1;
export const OPENING_SECONDS = 60;

// What a shot becomes when the picture it asked for does not exist: a card, which states and does not show.
const PURPOSE_OF_A_CARD = 'explicar';
export function purposeAsCard({ funcao }) {
  if (funcao === undefined) return {};
  return { funcao: LOOKS_OF_PURPOSE[funcao]?.includes('cartao') ? funcao : PURPOSE_OF_A_CARD };
}

const rounded = (value) => Math.round(value * 100) / 100;
const holdsPicture = (cena) => cena?.tipo === 'arquivo' || cena?.tipo === 'ia';
const isClip = (cena) => cena.midia === 'video' || CLIP_FILE.test(cena.ativo ?? '');

export function lookOf(cena) {
  if (!holdsPicture(cena)) return cena?.tipo ?? null;
  if (isClip(cena)) return 'filmagem';
  return cena.tratamento ?? 'limpo';
}

export const isLivingPhoto = (cena) => lookOf(cena) === 'viva';
export const isCollage = (cena) => lookOf(cena) === 'colagem';

function pictureLookProblem(cena) {
  if (cena.tratamento === undefined) return null;
  if (!holdsPicture(cena)) return 'tratamento is how a picture is drawn: only an arquivo or ia shot has it';
  if (!PICTURE_LOOKS.includes(cena.tratamento)) return `tratamento must be one of: ${PICTURE_LOOKS.join(', ')} (limpo when left out)`;
  return isClip(cena) ? 'tratamento is for a still picture: a clip moves by itself' : null;
}

function purposeProblem(cena, purposesAreStated) {
  const { funcao } = cena;
  if (funcao === undefined) return purposesAreStated ? `needs its funcao, as the other shots have: ${PURPOSES.join(', ')}` : null;
  if (!PURPOSES.includes(funcao)) return `funcao must be one of: ${PURPOSES.join(', ')}`;
  const look = lookOf(cena);
  if (funcao === 'provar' && look === 'colagem' && cena.tipo === 'ia') return 'an AI image proves nothing: on a collage that is there to provar, only a record (arquivo) is laid as evidence';
  const looks = LOOKS_OF_PURPOSE[funcao];
  return look === null || looks.includes(look) ? null : `a shot that is there to ${funcao} cannot be drawn as ${look}: use ${looks.join(', ')}${look === 'cartao' ? `, or the funcao ${PURPOSE_OF_A_CARD} when its picture was given up` : ''}`;
}

const SHORTEST_COLLAGE_SECONDS = 1.5;
// The pictures of one collage lie side by side, tied by one thread, so what is there as evidence
// never shares the table with what an AI drew; and each one needs the time to land and be seen.
function collageProblem(cenas, index) {
  if (!isCollage(cenas[index])) return null;
  let [first, last] = [index, index];
  while (isCollage(cenas[first - 1])) first -= 1;
  while (isCollage(cenas[last + 1])) last += 1;
  const { tipo, inicio, fim } = cenas[index];
  if (tipo === 'ia' && cenas.slice(first, last + 1).some(({ funcao }) => funcao === 'provar')) return 'an AI image shares this collage with a record that is there to provar, and would pass for evidence: give one of them another look, or part them with a shot of another look';
  return last > first && rounded(fim - inicio) < SHORTEST_COLLAGE_SECONDS ? `a picture of a collage lands and is seen in ${SHORTEST_COLLAGE_SECONDS} s or more: this shot lasts ${rounded(fim - inicio)} s` : null;
}

export const statesPurposes = (cenas) => cenas.some((cena) => cena?.funcao !== undefined);

export const shotLookProblem = (cenas, index, purposesAreStated) => pictureLookProblem(cenas[index]) ?? purposeProblem(cenas[index], purposesAreStated) ?? collageProblem(cenas, index);

const secondsOf = ({ inicio, fim }) => fim - inicio;

// Consecutive shots of one look, as the viewer sees them: one stretch.
export function lookStretches(cenas) {
  const stretches = [];
  cenas.forEach((cena, index) => {
    const visual = lookOf(cena);
    const last = stretches.at(-1);
    if (last?.visual === visual) Object.assign(last, { ate: index + 1, fim: cena.fim });
    else stretches.push({ visual, de: index + 1, ate: index + 1, inicio: cena.inicio, fim: cena.fim });
  });
  return stretches;
}

const shotsText = ({ de, ate }) => (de === ate ? `cena ${de}` : `cenas ${de} to ${ate}`);

function warningsOf(cenas, { stretches, porVisual, curto, total }) {
  const longest = LONGEST_LOOK_SECONDS[curto ? 'curto' : 'longo'];
  const long = stretches.filter((stretch) => secondsOf(stretch) > longest)
    .map((stretch) => `${shotsText(stretch)} keep one look (${stretch.visual}) for ${Math.round(secondsOf(stretch))} s; change it before ${longest} s`);
  const wide = Object.entries(porVisual).filter(([, share]) => share > LARGEST_LOOK_SHARE)
    .map(([visual, share]) => `${visual} takes ${Math.round(share * 100)}% of the Vídeo; no look should pass ${LARGEST_LOOK_SHARE * 100}%`);
  const cards = (porVisual.cartao ?? 0) > LARGEST_CARD_SHARE && !curto
    ? [`cards take ${Math.round(porVisual.cartao * 100)}% of the Vídeo; keep them under ${LARGEST_CARD_SHARE * 100}%, for the number or the date to remember`] : [];
  const opening = new Set(cenas.filter(({ inicio }) => inicio < OPENING_SECONDS).map(lookOf));
  const flat = opening.size === 1 && total > longest ? [`the first ${Math.min(OPENING_SECONDS, Math.round(total))} s have one look only (${[...opening][0]})`] : [];
  return [...flat, ...long, ...wide, ...cards];
}

// How the looks share the Vídeo's time, and where they stop changing. `avisos` advise and never
// refuse a Plano. Null while the shots have no purpose or no times yet.
export function looksOf(cenas, { curto = false } = {}) {
  if (!statesPurposes(cenas)) return null;
  const timed = cenas.length > 0 && cenas.every((cena) => isNumber(cena?.inicio) && isNumber(cena?.fim) && cena.fim > cena.inicio);
  if (!timed) return null;
  const total = cenas.reduce((sum, cena) => sum + secondsOf(cena), 0);
  const seconds = {};
  cenas.forEach((cena) => { seconds[lookOf(cena)] = (seconds[lookOf(cena)] ?? 0) + secondsOf(cena); });
  const porVisual = Object.fromEntries(Object.entries(seconds).sort(([, a], [, b]) => b - a).map(([visual, value]) => [visual, rounded(value / total)]));
  const stretches = lookStretches(cenas);
  return { porVisual, trocas: stretches.length - 1, avisos: warningsOf(cenas, { stretches, porVisual, curto, total }) };
}

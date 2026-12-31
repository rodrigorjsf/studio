// The Convite of a long Narrado Vídeo: a few seconds over the picture, with the Narração going on,
// that ask for the like, the subscription and the bell. Nobody knows from the channel's own numbers
// yet where it works best, so the rule follows what was published: in the second half, after the
// value was given, never in the last part, and never over what is there to be felt. What no code can
// tell, whether the words are about the dead or about a rescue, is the Motion designer's to read.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { halfOfText, isPoint } from './enquadramento.mjs';
import { SAME_TIME, isNumber, triggerProblem } from './gatilho.mjs';
import { deliversLongVideo, kitOfVideo } from './kit.mjs';
import {
  ENQUADRAMENTO, PALAVRAS, PLANO, ROTEIRO,
} from './layout.mjs';
import { roundMs } from './medidas.mjs';
import { lockOf, videoPath } from './narracao-estagio.mjs';
import { openerOf } from './palco.mjs';
import { semRecurso, tem } from './perspectiva.mjs';
import { beatsOf, scriptSentences, scriptWordsIn } from './roteiro.mjs';
import { clockOf, isObject, readJson } from './valores.mjs';
import { findVideo, isShort, readVideoRecord } from './video.mjs';
import { isCollage } from './visuais.mjs';

// The template draws it with the same numbers.
const NUMBERS_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'template', 'src', '_shared', 'convite.json');
const {
  duracaoSeg: LASTS, cliqueSeg: CLICK_AT, painel: PANEL, janela: WINDOW, videoMinimoSeg: SHORTEST_VIDEO,
} = JSON.parse(fs.readFileSync(NUMBERS_FILE, 'utf8'));

const FIELDS = ['gatilho', 'lado'];
const SIDES = ['esquerda', 'direita'];
const CALM = 'calmo';
const DARK = 'sombrio';
const PAUSE_OF_A_SENTENCE = 0.25;
export const CLICK_SOUND = 'tecla';
const FRAME = { width: 1920, height: 1080 };
// In percent of the frame. The panel sits in the lower half, higher when the Kit burns captions under it.
const PANEL_FROM = 45;
const PANEL_ROOM = 2;
const PANEL_REACH = (PANEL.doLado + PANEL.largura / FRAME.width) * 100 + PANEL_ROOM;
const HALF_LINE_OF_TEXT = 4;

const windowOf = (seconds) => ({ de: roundMs(seconds * WINDOW[0]), ate: roundMs(seconds * WINDOW[1]) });

// Why this Vídeo takes no Convite, or null when it takes one.
function leftOutBecause({ kit, seconds, short }) {
  if (short) return 'short';
  if (!deliversLongVideo(kit)) return 'not-16x9';
  if (seconds < SHORTEST_VIDEO) return 'too-short';
  return kit?.canal?.convite === false ? 'kit-off' : null;
}

const LEFT_OUT = {
  short: 'is for a long Vídeo, and this is a Short',
  'not-16x9': 'is for a 16:9 Vídeo',
  'too-short': `is for a Vídeo of ${SHORTEST_VIDEO} s or more`,
  'kit-off': 'was turned off in the Kit of this channel (canal.convite)',
};

const framingOf = (quadros, index) => (isObject(quadros[String(index + 1)]) ? quadros[String(index + 1)] : {});

// The shots that go on with a drawing, a maquette or a collage take the mood of the one that opens it.
function shotProblem(index, { cenas, quadros }) {
  const [cena, n] = [cenas[index], index + 1];
  if (cena.tipo === 'cartao') return `would cover shot ${n}, a card, whose words need the whole screen`;
  if (cena.funcao === 'sentir') return `would cover shot ${n}, which is there to be felt (sentir)`;
  if (framingOf(quadros, index).tom === DARK) return `would cover shot ${n}, whose tom is "${DARK}", the look of a night, a blackout or mourning`;
  const clima = framingOf(quadros, openerOf(cenas, index)).clima ?? CALM;
  return clima === CALM ? null : `would cover shot ${n}, whose clima is ${JSON.stringify(clima)}: the convite needs a calm stretch`;
}

// The box a mark is drawn in, in percent of the frame: [from x, to x, to y].
function boxOfMark({ tipo, em, raio, de, ate, texto }) {
  if (tipo === 'texto' && isPoint(em)) return [em[0] - halfOfText(String(texto)), em[0] + halfOfText(String(texto)), em[1] + HALF_LINE_OF_TEXT];
  if (tipo === 'circulo' && isPoint(em)) {
    const [x, y] = isNumber(raio) ? [raio, (raio * FRAME.width) / FRAME.height] : raio ?? [0, 0];
    return [em[0] - x, em[0] + x, em[1] + y];
  }
  return isPoint(de) && isPoint(ate) ? [Math.min(de[0], ate[0]), Math.max(de[0], ate[0]), Math.max(de[1], ate[1])] : null;
}

const ON_SIDE = {
  esquerda: ([from]) => from < PANEL_REACH,
  direita: ([, to]) => to > 100 - PANEL_REACH,
};

// The sides with none of the marks the studio knows the place of. What a drawing, a maquette or a
// collage writes, and what a picture itself shows, is for the Motion designer to look at.
function freeSides(covered, fim, { cenas, quadros, palavras }) {
  const boxes = covered.flatMap((index) => {
    const { marcas } = framingOf(quadros, index);
    if (!Array.isArray(marcas) || isCollage(cenas[index])) return [];
    return marcas.filter((mark) => isObject(mark) && !(palavras[mark.gatilho?.indice]?.s >= fim)).map(boxOfMark).filter((box) => box && box[2] > PANEL_FROM);
  });
  return SIDES.filter((side) => !boxes.some(ON_SIDE[side]));
}

function placeOf(gatilho, context) {
  const { cenas, palavras, seconds } = context;
  const inicio = palavras[gatilho.indice].s;
  const fim = roundMs(inicio + LASTS);
  const { de, ate } = windowOf(seconds);
  if (inicio < de - SAME_TIME || fim > ate + SAME_TIME) return { problem: `runs from ${inicio} to ${fim} s: the whole of it must be between ${de} and ${ate} s of this Vídeo` };
  const covered = cenas.flatMap((cena, index) => (cena.inicio < fim && cena.fim > inicio ? [index] : []));
  const problem = covered.map((index) => shotProblem(index, context)).find(Boolean);
  if (problem) return { problem };
  const lados = freeSides(covered, fim, context);
  if (lados.length === 0) return { problem: 'would cover a mark on either side: choose another moment' };
  return { place: { cena: covered[0] + 1, cenas: covered.map((index) => index + 1), inicio, fim }, lados };
}

function conviteAsked(convite, context) {
  if (!isObject(convite)) return { problem: `must be {${FIELDS.join(', ')}}, or false in a Vídeo that is to have none` };
  const unknown = Object.keys(convite).find((field) => !FIELDS.includes(field));
  if (unknown) return { problem: `${unknown} is not a field of the convite (${FIELDS.join(', ')})` };
  const { lado = SIDES[0] } = convite;
  if (!SIDES.includes(lado)) return { problem: `lado must be one of: ${SIDES.join(', ')}` };
  if (context.leftOut) return { problem: `${LEFT_OUT[context.leftOut]}: leave it out` };
  if (!isObject(convite.gatilho)) return { problem: 'needs a gatilho {indice, palavra}: the word it comes in on' };
  const triggered = triggerProblem(convite.gatilho, context.palavras, Number.POSITIVE_INFINITY);
  if (triggered) return { problem: triggered };
  const { problem, place, lados } = placeOf(convite.gatilho, context);
  if (problem) return { problem };
  return lados.includes(lado) ? { place } : { problem: `would cover a mark on the ${lado}: write lado "${lados[0]}"` };
}

// The first word of every sentence of the script. A script whose words are not the ones that were
// narrated, as nobody expects of a locked Narração, is read by the pauses of the voice instead.
function sentenceStarts(dir, palavras) {
  const file = videoPath(dir, ROTEIRO);
  const script = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const starts = [];
  let spoken = 0;
  for (const sentence of scriptSentences(script)) {
    starts.push(spoken);
    spoken += scriptWordsIn(sentence).length;
  }
  if (spoken === palavras.length) return { starts, chapters: new Set(beatsOf(script).map(({ indice }) => indice)) };
  return { starts: palavras.flatMap(({ s }, index) => (index === 0 || s - palavras[index - 1].e >= PAUSE_OF_A_SENTENCE ? [index] : [])), chapters: new Set() };
}

function momentsOf(dir, context) {
  const { palavras } = context;
  const { starts, chapters } = sentenceStarts(dir, palavras);
  return starts.flatMap((indice) => {
    const gatilho = { indice, palavra: palavras[indice].w };
    const { place, lados } = placeOf(gatilho, context);
    if (!place) return [];
    return [{
      ...place,
      relogio: clockOf(Math.floor(place.inicio)),
      gatilho,
      lados,
      ...(chapters.has(indice) && { abreCapitulo: true }),
      fala: palavras.slice(indice).filter(({ s }) => s < place.fim).map(({ w }) => w).join(' '),
    }];
  });
}

function contextOf(dir) {
  const [document, palavras, framing, lock, kit] = [readJson(videoPath(dir, PLANO)), readJson(videoPath(dir, PALAVRAS)), readJson(videoPath(dir, ENQUADRAMENTO)), lockOf(dir), kitOfVideo(dir)];
  if (!Array.isArray(document?.cenas) || !Array.isArray(palavras) || !lock) return null;
  return {
    cenas: document.cenas,
    palavras,
    quadros: isObject(framing?.cenas) ? framing.cenas : {},
    convite: isObject(framing) ? framing.convite : undefined,
    seconds: lock.duracaoSeg,
    leftOut: leftOutBecause({ kit, seconds: lock.duracaoSeg, short: isShort(readVideoRecord({ dir }).record) }),
  };
}

// What the render draws: { place } with the shot and the seconds of the Convite, { problem } with
// why the one that was asked for cannot be drawn, or neither when the Vídeo has none.
export function conviteOfVideo(dir) {
  const context = contextOf(dir);
  return context && isObject(context.convite) ? conviteAsked(context.convite, context) : {};
}

// The one click, on the second the pointer presses the button.
export function clickOfConvite(dir) {
  const { place } = conviteOfVideo(dir);
  return place ? { cena: place.cena, som: CLICK_SOUND, segundo: roundMs(place.inicio + CLICK_AT) } : null;
}

const MISSING = `momentos-do-convite lists the moments it can come in on. Choose one and write it at the top of ${ENQUADRAMENTO}, `
  + 'as "convite": {"gatilho": {"indice", "palavra"}, "lado"}, then mix the audio again, for its click. '
  + 'Write "convite": false when she wants none in this Vídeo, or when what is said over every moment forbids it';

// Held by the full render alone: the preview ends before any Convite starts. Answers { place },
// { none } with why a Vídeo that takes one goes without it, { refusal }, or nothing.
export function conviteOfRender(dir) {
  const context = contextOf(dir);
  if (!context || context.convite === false) return {};
  if (context.convite !== undefined) {
    const { place, problem } = conviteAsked(context.convite, context);
    return problem ? { refusal: { reason: 'invalid-enquadramento', problemas: [{ cena: null, problema: `convite ${problem}` }] } } : { place };
  }
  if (context.leftOut) return {};
  if (momentsOf(dir, context).length === 0) return { none: 'no-moment' };
  return { refusal: { reason: 'missing-convite', janela: windowOf(context.seconds), message: MISSING } };
}

export function momentosDoConvite(folder, projetoNome, videoNome) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { answered: false, ...found.refusal };
  const { projeto, video, dir, tipo } = found;
  const refuse = (reason) => ({ answered: false, reason, projeto, video });
  if (!tem(tipo, 'narracao')) return refuse(semRecurso(tipo, 'narracao'));
  if (!lockOf(dir)) return refuse('narracao-not-locked');
  const context = contextOf(dir);
  if (!context) return refuse('no-plano');
  const { convite, leftOut, seconds } = context;
  const answer = { answered: true, projeto, video, leva: leftOut === null };
  if (leftOut) return { ...answer, motivo: leftOut };
  const { place, problem } = convite === undefined || convite === false ? {} : conviteAsked(convite, context);
  return {
    ...answer,
    duracaoSeg: LASTS,
    janela: windowOf(seconds),
    convite: place ? { ...place, ...convite } : convite ?? null,
    ...(problem && { problema: problem }),
    momentos: momentsOf(dir, context),
  };
}

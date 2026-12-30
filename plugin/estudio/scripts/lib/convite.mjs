// The Convite of a long Narrado Vídeo: a few seconds over the picture, with the Narração going on,
// that ask for the like, the subscription and the bell. Nobody knows from the channel's own numbers
// yet where it works best, so the rule follows what was published: in the second half, after the
// value was given, never in the last part, and never over what is there to be felt. What no code can
// tell, whether the words are about the dead or about a rescue, is the Motion designer's to read.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SAME_TIME, triggerProblem } from './gatilho.mjs';
import { deliversLongVideo, kitOfVideo } from './kit.mjs';
import {
  ENQUADRAMENTO, PALAVRAS, PLANO, ROTEIRO,
} from './layout.mjs';
import { roundMs } from './medidas.mjs';
import { lockOf, videoPath } from './narracao-estagio.mjs';
import { beatsOf, scriptSentences, scriptWordsIn } from './roteiro.mjs';
import { clockOf, isObject, readJson } from './valores.mjs';
import { findVideo } from './video.mjs';

// The template draws it from the same numbers.
const NUMBERS_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'template', 'src', '_shared', 'convite.json');
const { duracaoSeg: LASTS, cliques, janela: WINDOW, videoMinimoSeg: SHORTEST_VIDEO } = JSON.parse(fs.readFileSync(NUMBERS_FILE, 'utf8'));

const FIELDS = ['gatilho', 'lado'];
const SIDES = ['esquerda', 'direita'];
const CALM = 'calmo';
const PAUSE_OF_A_SENTENCE = 0.25;
export const CLICK_SOUND = 'tecla';

const windowOf = (seconds) => ({ de: roundMs(seconds * WINDOW[0]), ate: roundMs(seconds * WINDOW[1]) });

// Why this Vídeo takes no Convite, or null when it takes one.
function leftOutBecause(kit, seconds) {
  if (!deliversLongVideo(kit)) return 'not-16x9';
  if (seconds < SHORTEST_VIDEO) return 'too-short';
  return kit?.canal?.convite === false ? 'kit-off' : null;
}

const LEFT_OUT = {
  'not-16x9': 'is for a 16:9 Vídeo',
  'too-short': `is for a Vídeo of ${SHORTEST_VIDEO} s or more`,
  'kit-off': 'was turned off in the Kit of this channel (canal.convite)',
};

function shotProblem(cena, quadro, n) {
  if (cena.tipo === 'cartao') return `would cover shot ${n}, a card, whose words need the whole screen`;
  if (cena.funcao === 'sentir') return `would cover shot ${n}, which is there to be felt (sentir)`;
  const clima = isObject(quadro) ? quadro.clima ?? CALM : CALM;
  return clima === CALM ? null : `would cover shot ${n}, whose clima is ${JSON.stringify(clima)}: the convite needs a calm stretch`;
}

function placeOf(gatilho, { cenas, palavras, quadros, seconds }) {
  const inicio = palavras[gatilho.indice].s;
  const fim = roundMs(inicio + LASTS);
  const { de, ate } = windowOf(seconds);
  if (inicio < de - SAME_TIME || fim > ate + SAME_TIME) return { problem: `runs from ${inicio} to ${fim} s: the whole of it must be between ${de} and ${ate} s of this Vídeo` };
  const covered = cenas.flatMap((cena, index) => (cena.inicio < fim && cena.fim > inicio ? [index] : []));
  const problem = covered.map((index) => shotProblem(cenas[index], quadros[String(index + 1)], index + 1)).find(Boolean);
  return problem ? { problem } : { place: { cena: covered[0] + 1, inicio, fim } };
}

function conviteAsked(convite, context) {
  if (!isObject(convite)) return { problem: `must be {${FIELDS.join(', ')}}, or false in a Vídeo that is to have none` };
  const unknown = Object.keys(convite).find((field) => !FIELDS.includes(field));
  if (unknown) return { problem: `${unknown} is not a field of the convite (${FIELDS.join(', ')})` };
  if (convite.lado !== undefined && !SIDES.includes(convite.lado)) return { problem: `lado must be one of: ${SIDES.join(', ')}` };
  if (context.leftOut) return { problem: `${LEFT_OUT[context.leftOut]}: leave it out` };
  if (!isObject(convite.gatilho)) return { problem: 'needs a gatilho {indice, palavra}: the word it comes in on' };
  const problem = triggerProblem(convite.gatilho, context.palavras, Number.POSITIVE_INFINITY);
  return problem ? { problem } : placeOf(convite.gatilho, context);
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
    const { place } = placeOf(gatilho, context);
    if (!place) return [];
    return [{
      ...place,
      relogio: clockOf(Math.floor(place.inicio)),
      gatilho,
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
    leftOut: leftOutBecause(kit, lock.duracaoSeg),
  };
}

// What the render draws: { place } with the shot and the seconds of the Convite, { problem } with
// why the one that was asked for cannot be drawn, or neither when the Vídeo has none.
export function conviteOfVideo(dir) {
  const context = contextOf(dir);
  return context && isObject(context.convite) ? conviteAsked(context.convite, context) : {};
}

// The three clicks, each on the second the pointer presses.
export function clicksOfConvite(dir) {
  const { place } = conviteOfVideo(dir);
  if (!place) return [];
  return Object.values(cliques).map((at) => ({ cena: place.cena, som: CLICK_SOUND, segundo: roundMs(place.inicio + at) }));
}

// Held by the full render alone: the preview ends before any Convite starts.
export function conviteOfRender(dir) {
  const context = contextOf(dir);
  if (!context || context.convite === false) return {};
  if (context.convite !== undefined) {
    const { place, problem } = conviteAsked(context.convite, context);
    return problem ? { refusal: { reason: 'invalid-enquadramento', problemas: [{ cena: null, problema: `convite ${problem}` }] } } : { place };
  }
  if (context.leftOut || momentsOf(dir, context).length === 0) return {};
  return {
    refusal: {
      reason: 'missing-convite', janela: windowOf(context.seconds), message: 'momentos-do-convite answers the moments it can come in on: choose one, write it in the framing file and mix the audio again, for its clicks',
    },
  };
}

export function momentosDoConvite(folder, projetoNome, videoNome) {
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return { answered: false, ...found.refusal };
  const { projeto, video, dir, tipo } = found;
  const refuse = (reason) => ({ answered: false, reason, projeto, video });
  if (tipo !== 'narrado') return refuse('not-narrado');
  if (!lockOf(dir)) return refuse('narracao-not-locked');
  const context = contextOf(dir);
  if (!context) return refuse('no-plano');
  const { convite, leftOut, seconds } = context;
  const answer = { answered: true, projeto, video, leva: leftOut === null };
  if (leftOut) return { ...answer, motivo: leftOut };
  const { place, problem } = isObject(convite) ? conviteAsked(convite, context) : {};
  return {
    ...answer,
    duracaoSeg: LASTS,
    janela: windowOf(seconds),
    convite: place ? { ...place, ...convite } : convite ?? null,
    ...(problem && { problema: problem }),
    momentos: momentsOf(dir, context),
  };
}

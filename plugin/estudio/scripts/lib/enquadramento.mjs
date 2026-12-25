import { isNumber, triggerProblem } from './gatilho.mjs';
import { ENQUADRAMENTO, IMAGE_FILE, PALAVRAS } from './layout.mjs';
import { videoPath } from './narracao-estagio.mjs';
import { isLine, isObject, isPercentage, readJson } from './valores.mjs';
import { isLivingPhoto } from './visuais.mjs';

// What the framing file asks of the living photo and of the marks drawn over a picture, checked
// before a frame is drawn: a mark lands on the word that names it, on the picture it was measured on.
export const MARK_KINDS = {
  circulo: ['em', 'raio'], seta: ['de', 'ate'], linha: ['de', 'ate'], risco: ['de', 'ate'], texto: ['em', 'texto'],
};
export const LIVING_KINDS = ['fogo', 'fumaca', 'agua'];
export const MOST_MARKS = 5;
export const LONGEST_MARK_TEXT = 40;
// How wide a written mark is drawn (marcas.tsx), and the room it keeps from the sides while the
// camera grows the picture. Both in pixels of a frame whose short side is 1080.
const MARK_LETTER_WIDTH = 32;
const MARK_PADDING = 40;
const FRAME_WIDTH = { longo: 1920, curto: 1080 };
const SIDE_ROOM = 6;

const isPoint = (value) => Array.isArray(value) && value.length === 2 && value.every(isPercentage);
const isReach = (value) => (Array.isArray(value) ? value.length === 2 && value.every((part) => isPercentage(part) && part > 0) : isPercentage(value) && value > 0);

const FIELD_PROBLEMS = {
  em: (value) => (isPoint(value) ? null : 'em must be [x%, y%] of the frame'),
  de: (value) => (isPoint(value) ? null : 'de must be [x%, y%] of the frame'),
  ate: (value) => (isPoint(value) ? null : 'ate must be [x%, y%] of the frame'),
  raio: (value) => (isReach(value) ? null : 'raio must be a share of the frame in percent, one number or [x, y]'),
  texto: (value) => (isLine(value) && [...value].length <= LONGEST_MARK_TEXT ? null : `texto must be one line of at most ${LONGEST_MARK_TEXT} characters`),
};

const fieldsProblem = (item, fields) => fields.map((field) => FIELD_PROBLEMS[field](item[field])).find(Boolean) ?? null;

export function cueProblem(gatilho, { palavras, cena }) {
  if (!isObject(gatilho)) return 'needs a gatilho {indice, palavra}: it lands on the word that names it';
  const problem = triggerProblem(gatilho, palavras, Number.POSITIVE_INFINITY);
  if (problem) return problem;
  const { s, w } = palavras[gatilho.indice];
  return s >= cena.inicio - 0.5 && s < cena.fim ? null : `"${w}" is said at ${s} s, outside this shot (${cena.inicio} to ${cena.fim} s)`;
}

function textRoomProblem({ tipo, em, texto }, { curto }) {
  if (tipo !== 'texto') return null;
  const half = (([...texto].length * MARK_LETTER_WIDTH + MARK_PADDING) / 2 / FRAME_WIDTH[curto ? 'curto' : 'longo']) * 100;
  const [least, most] = [Math.ceil(SIDE_ROOM + half), Math.floor(100 - SIDE_ROOM - half)];
  if (least > most) return 'texto is too long for the width of the frame: use fewer words';
  return em[0] >= least && em[0] <= most ? null : `texto would be cut at the side of the frame: put its em x between ${least} and ${most}`;
}

function markProblem(mark, context) {
  const fields = MARK_KINDS[mark?.tipo];
  if (!fields) return `tipo must be one of: ${Object.keys(MARK_KINDS).join(', ')}`;
  return fieldsProblem(mark, fields) ?? textRoomProblem(mark, context) ?? cueProblem(mark.gatilho, context);
}

function marksPlaceProblem({ cena, quadro }) {
  if (!IMAGE_FILE.test(cena.ativo ?? '')) return 'marcas are drawn over a photo or an AI image, not over a card or a clip';
  if (cena.funcao === 'sentir') return 'marcas never go on a shot that is there to be felt (sentir)';
  if (quadro.modo === 'inteiro' || quadro.ate) return 'marcas hold their place on a picture that fills the frame: leave out modo "inteiro" and ate';
  return quadro.marcas.length > MOST_MARKS ? `at most ${MOST_MARKS} marcas a shot` : null;
}

function marksProblems(context) {
  const { quadro } = context;
  if (quadro.marcas === undefined) return [];
  if (!Array.isArray(quadro.marcas)) return ['marcas must be a list'];
  if (quadro.marcas.length === 0) return [];
  const place = marksPlaceProblem(context);
  if (place) return [place];
  return quadro.marcas.flatMap((mark, index) => {
    const problem = markProblem(mark, context);
    return problem ? [`marca ${index + 1}: ${problem}`] : [];
  });
}

function livingPlaceProblem({ cena, quadro }) {
  if (cena.tipo !== 'ia') return 'vivo moves what an AI image shows: an archive photo keeps what its record shows';
  if (!isLivingPhoto(cena)) return 'vivo needs "tratamento": "viva" on the shot in the Plano';
  return quadro.modo === 'inteiro' ? 'vivo moves a picture that fills the frame: leave out modo "inteiro"' : null;
}

function livingProblems(context) {
  const { quadro } = context;
  if (quadro.vivo === undefined) return [];
  if (!Array.isArray(quadro.vivo)) return ['vivo must be a list'];
  if (quadro.vivo.length === 0) return [];
  const place = livingPlaceProblem(context);
  if (place) return [place];
  return quadro.vivo.flatMap((region, index) => {
    const problem = LIVING_KINDS.includes(region?.tipo) ? fieldsProblem(region, ['em', 'raio']) : `tipo must be one of: ${LIVING_KINDS.join(', ')}`;
    return problem ? [`vivo ${index + 1}: ${problem}`] : [];
  });
}

const depthProblems = ({ quadro }) => (quadro.profundidade === undefined || (isNumber(quadro.profundidade) && quadro.profundidade >= 0 && quadro.profundidade <= 1.5)
  ? [] : ['profundidade must be a number from 0 (flat) to 1.5']);

export function framingProblems({ framing, cenas, palavras, curto = false }) {
  if (!isObject(framing?.cenas)) return [];
  return cenas.flatMap((cena, index) => {
    const quadro = framing.cenas[String(index + 1)];
    if (!isObject(quadro)) return [];
    const context = { cena, quadro, palavras, curto };
    return [...marksProblems(context), ...livingProblems(context), ...depthProblems(context)].map((problema) => ({ cena: index + 1, problema }));
  });
}

export function framingRefusal({ dir, document, curto = false }) {
  const palavras = readJson(videoPath(dir, PALAVRAS));
  const problemas = framingProblems({
    framing: readJson(videoPath(dir, ENQUADRAMENTO)), cenas: document.cenas, palavras: Array.isArray(palavras) ? palavras : [], curto,
  });
  return problemas.length > 0 ? { reason: 'invalid-enquadramento', problemas } : null;
}

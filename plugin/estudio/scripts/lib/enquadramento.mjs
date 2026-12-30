import { isAnimation, REALISTA } from './animacao-plano.mjs';
import { isNumber, triggerProblem } from './gatilho.mjs';
import { ENQUADRAMENTO, IMAGE_FILE, PALAVRAS } from './layout.mjs';
import { videoPath } from './narracao-estagio.mjs';
import {
  followsStage, isStage, readStage, stepsProblems,
} from './palco.mjs';
import { isLine, isObject, isPercentage, readJson } from './valores.mjs';
import { isCollage, isLivingPhoto } from './visuais.mjs';

// What the framing file asks of the living photo and of the marks drawn over a picture, checked
// before a frame is drawn: a mark lands on the word that names it, on the picture it was measured on.
// In a colagem every point is measured on the picture itself, and in every other look on the frame.
export const MARK_KINDS = {
  circulo: ['em', 'raio'], seta: ['de', 'ate'], linha: ['de', 'ate'], risco: ['de', 'ate'], grifo: ['de', 'ate'], texto: ['em', 'texto'],
};
export const LIVING_KINDS = ['fogo', 'fumaca', 'agua'];
export const MOST_MARKS = 5;
export const LONGEST_MARK_TEXT = 40;
export const THICKEST_HIGHLIGHT = 25;
const CUT_OUT_POINTS = { least: 4, most: 80 };
const SMALLEST_CUT_OUT = 8;
const CLOSEST_ZOOM = 4;
// What a shot of a collage takes from the framing file; the table decides the rest.
const COLLAGE_FIELDS = ['recorte', 'nome', 'marcas', 'foco', 'zoom', 'rotulo', 'aviso', 'sons', 'entrada', 'clima'];
// How wide a written mark is drawn (marcas.tsx), and the room it keeps from the sides while the
// camera grows the picture. Both in pixels of a frame whose short side is 1080.
const MARK_LETTER_WIDTH = 32;
const MARK_PADDING = 40;
const FRAME_WIDTH = { longo: 1920, curto: 1080 };
const SIDE_ROOM = 6;

export const isPoint = (value) => Array.isArray(value) && value.length === 2 && value.every(isPercentage);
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

// Half of the width a written mark takes, in percent of the frame.
export const halfOfText = (texto, format = 'longo') => (([...texto].length * MARK_LETTER_WIDTH + MARK_PADDING) / 2 / FRAME_WIDTH[format]) * 100;

function textRoomProblem({ tipo, em, texto }, { cena, curto }) {
  if (tipo !== 'texto' || isCollage(cena)) return null;
  const half = halfOfText(texto, curto ? 'curto' : 'longo');
  const [least, most] = [Math.ceil(SIDE_ROOM + half), Math.floor(100 - SIDE_ROOM - half)];
  if (least > most) return 'texto is too long for the width of the frame: use fewer words';
  return em[0] >= least && em[0] <= most ? null : `texto would be cut at the side of the frame: put its em x between ${least} and ${most}`;
}

function markProblem(mark, context) {
  const fields = MARK_KINDS[mark?.tipo];
  if (!fields) return `tipo must be one of: ${Object.keys(MARK_KINDS).join(', ')}`;
  return fieldsProblem(mark, fields) ?? highlightProblem(mark) ?? textRoomProblem(mark, context) ?? cueProblem(mark.gatilho, context);
}

const highlightProblem = ({ tipo, grossura }) => (tipo !== 'grifo' || grossura === undefined || (isPercentage(grossura) && grossura > 0 && grossura <= THICKEST_HIGHLIGHT)
  ? null : `grossura must be the height of the written line, in percent of the picture, up to ${THICKEST_HIGHLIGHT}`);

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

function cutOutProblem({ cena, quadro: { recorte } }) {
  if (recorte === undefined) return null;
  if (cena.funcao === 'provar') return 'recorte cuts the picture: a record that is there to provar is laid whole';
  const { least, most } = CUT_OUT_POINTS;
  if (!Array.isArray(recorte) || recorte.length < least || recorte.length > most || !recorte.every(isPoint)) return `recorte must be the outline of the subject, ${least} to ${most} points [x%, y%] of the picture, in order`;
  const sides = [0, 1].map((axis) => Math.max(...recorte.map((point) => point[axis])) - Math.min(...recorte.map((point) => point[axis])));
  return Math.min(...sides) < SMALLEST_CUT_OUT ? `recorte is too thin: it must be at least ${SMALLEST_CUT_OUT}% of the picture on each side` : null;
}

// The pictures of a collage lie on one table under one camera, so a shot says only what lies there
// and where the camera closes in.
function collageProblems(context) {
  const { quadro, follows } = context;
  const others = Object.keys(quadro).filter((field) => !COLLAGE_FIELDS.includes(field));
  const arrival = follows ? ['entrada', 'clima'].find((field) => quadro[field] !== undefined) : undefined;
  return [
    ...(others.length > 0 ? [`a colagem takes only ${COLLAGE_FIELDS.join(', ')}: leave out ${others.join(', ')}`] : []),
    ...(arrival ? [`${arrival} is for a shot that begins: this one goes on with the colagem of the shot before it, with no cut`] : []),
    cutOutProblem(context),
    quadro.nome === undefined || FIELD_PROBLEMS.texto(quadro.nome) === null ? null : `nome must be one line of at most ${LONGEST_MARK_TEXT} characters`,
    quadro.foco === undefined || isPoint(quadro.foco) ? null : 'foco must be [x%, y%] of the picture: where the camera closes in',
    quadro.zoom === undefined || (isNumber(quadro.zoom) && quadro.zoom >= 1 && quadro.zoom <= CLOSEST_ZOOM) ? null : `zoom must be a number from 1 to ${CLOSEST_ZOOM}: how much the camera closes in`,
    ...marksProblems(context),
  ].filter(Boolean);
}

const COLLAGE_ONLY = ['recorte', 'nome'];
const collageFieldProblems = ({ quadro }) => COLLAGE_ONLY.filter((field) => quadro[field] !== undefined).map((field) => `${field} is for a picture laid on a collage: it needs "tratamento": "colagem" on the shot in the Plano`);

// The camera of an animation is in its script, and what it shows is drawn into it. `foco` and `modo` stay:
// a Short shows a clip drawn wide for the long Vídeo, cropped or whole.
const PICTURE_FIELDS = ['camera', 'zoom', 'ate', 'profundidade', 'vivo', 'marcas', 'passos', ...COLLAGE_ONLY];
function animationProblems({ cena, quadro }) {
  const others = PICTURE_FIELDS.filter((field) => quadro[field] !== undefined);
  return [
    ...(others.length > 0 ? [`an animacao has its camera and its marks in its own script: leave out ${others.join(', ')}`] : []),
    ...(cena.nivel === REALISTA && !isLine(quadro.aviso) ? ['a realista animacao may pass for footage: it needs aviso, like "Reconstituição ilustrativa"'] : []),
  ];
}

const pictureProblems = (context) => (context.quadro.passos === undefined ? [] : ['passos act on a desenho or a maquete: a picture has its camera, marcas and vivo'])
  .concat(collageFieldProblems(context), marksProblems(context), livingProblems(context), depthProblems(context));

// What is wrong with a drawing or a maquette is said once, on the first shot that shows it. A file
// that is still missing is not judged here: the shot has no file yet, and that is refused on its own.
function stageProblems({ cena, quadro, palavras, stage, isFirst, follows }) {
  if (!stage) return [];
  if (stage.problems.length > 0) return isFirst ? stage.problems.map((problem) => `${cena.ativo}: ${problem}`) : [];
  const arrival = follows ? ['entrada', 'clima'].find((field) => quadro[field] !== undefined) : undefined;
  return [
    ...(arrival ? [`${arrival} is for a shot that begins: this one goes on with the ${cena.tipo} of the shot before it, with no cut`] : []),
    ...stepsProblems({
      cena, quadro, palavras, stage, opens: isFirst,
    }),
  ];
}

export function framingProblems({ framing, cenas, palavras, curto = false, stageOf = () => null }) {
  const quadros = isObject(framing?.cenas) ? framing.cenas : {};
  const stages = new Map();
  return cenas.flatMap((cena, index) => {
    const own = quadros[String(index + 1)];
    const quadro = isObject(own) ? own : {};
    const say = (problems) => problems.map((problema) => ({ cena: index + 1, problema }));
    if (isCollage(cena)) {
      return say(collageProblems({
        cena, quadro, palavras, curto, follows: followsStage(cenas, index),
      }));
    }
    if (isAnimation(cena)) return say(animationProblems({ cena, quadro }));
    if (!isStage(cena)) return say(pictureProblems({ cena, quadro, palavras, curto }));
    const isFirst = !stages.has(cena.ativo);
    if (isFirst) stages.set(cena.ativo, stageOf(cena));
    return say(stageProblems({ cena, quadro, palavras, stage: stages.get(cena.ativo), isFirst, follows: followsStage(cenas, index) }));
  });
}

// `shots`, the indexes of the ones that will be drawn, leaves out what is wrong with the others.
export function framingRefusal({
  dir, document, curto = false, shots = null,
}) {
  const palavras = readJson(videoPath(dir, PALAVRAS));
  const problemas = framingProblems({
    framing: readJson(videoPath(dir, ENQUADRAMENTO)), cenas: document.cenas, palavras: Array.isArray(palavras) ? palavras : [], curto, stageOf: (cena) => readStage(dir, cena),
  }).filter(({ cena }) => shots === null || shots.has(cena - 1));
  return problemas.length > 0 ? { reason: 'invalid-enquadramento', problemas } : null;
}

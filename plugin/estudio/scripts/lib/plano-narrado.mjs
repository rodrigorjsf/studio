import { DEFAULT_IMAGE_SIZE } from '../../mcp/image-models.mjs';
import { dollars, imageCost } from '../../mcp/prices.mjs';
import {
  animationShotProblem, animationsOf, isAnimation, realisticShotsProblem,
} from './animacao-plano.mjs';
import { footageOf, shotFootageProblem } from './filmagens.mjs';
import { SAME_TIME, isNumber, triggerProblem } from './gatilho.mjs';
import { imageRepeats, isReuse, reuseProblem } from './imagem-repetida.mjs';
import { CLIP_FILE, PALAVRAS } from './layout.mjs';
import { MEDIA_SOURCES } from './licencas.mjs';
import { CENA_SEM_MUDANCA_MAX_SEGUNDOS } from './limites.mjs';
import { intactLock, videoPath } from './narracao-estagio.mjs';
import { STAGE_KINDS, stageShotProblem } from './palco.mjs';
import { isObject, isText, readJson } from './valores.mjs';
import { looksOf, shotLookProblem, statesPurposes } from './visuais.mjs';

export const NARRADO_SCENES = ['arquivo', 'ia', 'animacao', 'cartao', ...STAGE_KINDS];
const DRAWN_BY_THE_STUDIO = ['animacao', ...STAGE_KINDS];
export const SHOT_KINDS_WITH_FILE = NARRADO_SCENES.filter((tipo) => tipo !== 'cartao');
export const NARRADO_FPS = 30;
// The sizes the Plano may ask an AI image in: a larger one is only for a shot the picture is
// zoomed or cropped in, since it costs half as much again.
export const SHOT_IMAGE_SIZES = [DEFAULT_IMAGE_SIZE, '2K'];
export const ONE_FRAME = 1 / NARRADO_FPS + SAME_TIME;
const SHOTS_PER_MINUTE_TOLERANCE = 0.2;
export const START_WINDOW_AFTER_WORD = 0.3;

export const round = (value, places = 2) => Math.round(value * 10 ** places) / 10 ** places;

export const isInsideVideo = (value) => typeof value === 'string' && value.trim() !== ''
  && !value.startsWith('/') && !value.includes('\\') && !value.split('/').includes('..');

export function narradoShotReference(dir, { evenCleaned = false } = {}) {
  const { lock, reason } = intactLock(dir, { evenCleaned });
  if (reason) return { reason };
  if (!isNumber(lock.duracaoSeg) || lock.duracaoSeg <= 0) return { reason: 'narracao-not-locked' };
  const palavras = readJson(videoPath(dir, PALAVRAS));
  if (!Array.isArray(palavras) || palavras.length === 0) return { reason: 'ingest-incomplete' };
  return { palavras, duracao: lock.duracaoSeg, lock };
}

function imageSizeProblem({ tipo, tamanho }) {
  if (tamanho === undefined) return null;
  if (tipo !== 'ia') return 'tamanho is the size of an AI image: only an ia shot has it';
  return SHOT_IMAGE_SIZES.includes(tamanho) ? null : `tamanho must be one of: ${SHOT_IMAGE_SIZES.join(', ')} (${DEFAULT_IMAGE_SIZE} when left out)`;
}

function sourceProblem(cena) {
  if (cena.tipo === 'arquivo') {
    if (!MEDIA_SOURCES.includes(cena.fonte)) return `arquivo needs a fonte, one of: ${MEDIA_SOURCES.join(', ')}`;
    if (!isText(cena.busca)) return 'arquivo needs the busca it was found with';
  }
  if (cena.tipo === 'ia' && !isText(cena.semRegistro)) return 'ia needs semRegistro: why no archive record shows this scene, since archive comes first';
  if (cena.tipo === 'cartao' && !isText(cena.texto)) return 'cartao needs its texto';
  if ('ativo' in cena && !isInsideVideo(cena.ativo)) return 'ativo must be a file path inside the Vídeo folder';
  return stageShotProblem(cena) ?? animationShotProblem(cena) ?? shotFootageProblem(cena) ?? imageSizeProblem(cena);
}

function startProblem(cena, palavras) {
  const { gatilho } = cena;
  if (gatilho == null) return 'needs a gatilho {indice, palavra}: every insert starts on a word of the Narração';
  const problem = triggerProblem(gatilho, palavras, cena.inicio);
  if (problem) return problem;
  const spoken = palavras[gatilho.indice];
  if (cena.inicio > spoken.e + START_WINDOW_AFTER_WORD + SAME_TIME) {
    return `starts at ${cena.inicio} s, after "${spoken.w}" ended (${spoken.e} s): an insert starts on its word`;
  }
  return null;
}

const mudancaProblem = ({ mudanca }) => (mudanca === undefined || isText(mudanca) ? null : 'mudanca must say what changes on screen during the shot');

function sceneProblems(cenas, index, { palavras, duracao, purposesAreStated }) {
  const [cena, n] = [cenas[index], index + 1];
  const say = (message) => (message ? [`cena ${n}: ${message}`] : []);
  if (!isNumber(cena?.inicio) || !isNumber(cena?.fim) || cena.inicio < 0 || cena.inicio >= cena.fim) {
    return say('needs inicio and fim in seconds, inicio before fim');
  }
  const kindProblem = NARRADO_SCENES.includes(cena.tipo)
    ? sourceProblem(cena)
    : `tipo ${JSON.stringify(cena.tipo ?? null)} is not a shot of a Narrado Vídeo (${NARRADO_SCENES.join(', ')})`;
  return [
    ...say(kindProblem ?? shotLookProblem(cenas, index, purposesAreStated)),
    ...say(mudancaProblem(cena)),
    ...say(startProblem(cena, palavras)),
    ...say(cena.fim > duracao + SAME_TIME ? `ends at ${cena.fim} s, after the Narração (${duracao} s)` : null),
  ];
}

const reuseProblems = (cenas) => cenas.flatMap((cena, index) => {
  const problem = isObject(cena) ? reuseProblem(cenas, index + 1) : null;
  return problem ? [`cena ${index + 1}: ${problem}`] : [];
});

function coverageProblems(cenas, duracao) {
  const problems = [];
  let cursor = 0;
  cenas.forEach((cena, index) => {
    if (!isNumber(cena?.inicio) || !isNumber(cena?.fim)) return;
    if (Math.abs(cena.inicio - cursor) > ONE_FRAME) {
      problems.push(`cena ${index + 1}: starts at ${cena.inicio} s but the shot before it ends at ${cursor} s: shots follow each other with no gap and no overlap`);
    }
    cursor = cena.fim;
  });
  if (cenas.length > 0 && Math.abs(cursor - duracao) > ONE_FRAME) {
    problems.push(`the shots end at ${cursor} s but the Narração lasts ${duracao} s: every second of it needs a shot`);
  }
  return problems;
}

// A Short holds its viewer by changing image every 3 to 5 seconds, far faster than a long
// Vídeo's template: it keeps a pace of its own, whatever the long Vídeo's channel measured.
export const SHORT_SHOTS_PER_MINUTE = { minimo: 12, maximo: 20 };

function rhythmOf(cenas, duracao, template, curto) {
  const planosPorMinuto = round((cenas.length * 60) / duracao);
  if (curto) return { planosPorMinuto, alvo: null, faixa: SHORT_SHOTS_PER_MINUTE };
  return { planosPorMinuto, alvo: template?.planosPorMinuto ?? null };
}

function rhythmProblem({ planosPorMinuto, alvo, faixa }) {
  if (faixa) {
    if (planosPorMinuto >= faixa.minimo && planosPorMinuto <= faixa.maximo) return [];
    return [`the shot list runs at ${planosPorMinuto} shots a minute; a Short asks for ${faixa.minimo} to ${faixa.maximo}, a new image every 3 to 5 seconds`];
  }
  if (alvo === null || Math.abs(planosPorMinuto - alvo) <= alvo * SHOTS_PER_MINUTE_TOLERANCE) return [];
  return [`the shot list runs at ${planosPorMinuto} shots a minute; the channel's template asks for ${alvo}, within ${SHOTS_PER_MINUTE_TOLERANCE * 100}%`];
}

// How long one shot may stay: 8 s, or one and a half times the template's average shot when that
// average is longer than 8 s, since the channel's own pace asks for such shots.
function longestShotOf(alvo) {
  const average = alvo === null ? 0 : 60 / alvo;
  return average > CENA_SEM_MUDANCA_MAX_SEGUNDOS ? round(average * 1.5) : CENA_SEM_MUDANCA_MAX_SEGUNDOS;
}

const changesByItself = (cena) => isText(cena.mudanca) || isAnimation(cena) || cena.midia === 'video' || (typeof cena.ativo === 'string' && CLIP_FILE.test(cena.ativo));

function longShotProblems(cenas, { alvo }) {
  const limit = longestShotOf(alvo);
  return cenas.flatMap((cena, index) => {
    const seconds = cena?.fim - cena?.inicio;
    if (!(seconds > limit + ONE_FRAME) || changesByItself(cena)) return [];
    return [`cena ${index + 1}: lasts ${round(seconds, 1)} s with nothing new on screen, over the ${limit} s a viewer waits: split it on a word, or say in mudanca what changes in it and when`];
  });
}

// The share of each kind of shot; what the studio draws itself is named only when the Vídeo has one.
export function mixOf(cenas) {
  const counts = Object.fromEntries(NARRADO_SCENES.map((tipo) => [tipo, cenas.filter((cena) => cena?.tipo === tipo).length])
    .filter(([tipo, count]) => count > 0 || !DRAWN_BY_THE_STUDIO.includes(tipo)));
  return Object.fromEntries(Object.entries(counts).map(([tipo, count]) => [tipo, cenas.length === 0 ? 0 : round(count / cenas.length)]));
}

// What the AI images of the shot list cost at the list price, one image per `ia` shot that does not
// show an earlier one's again: the redo margin and the thumbnails are the Roteirista's to add.
export function imagesCostOf(cenas) {
  const sizes = cenas.filter((cena, index) => cena?.tipo === 'ia' && !isReuse(cenas, index + 1)).map((cena) => cena.tamanho ?? DEFAULT_IMAGE_SIZE);
  const porTamanho = Object.fromEntries(SHOT_IMAGE_SIZES.map((size) => [size, sizes.filter((each) => each === size).length]));
  const usd = Object.entries(porTamanho).reduce((sum, [imageSize, count]) => sum + count * imageCost({ imageSize }).usd, 0);
  return { porTamanho, usd: dollars(usd) };
}

export function narradoProblems(cenas, {
  palavras, duracao, template, curto = false, aprovado = false,
}) {
  const ritmo = rhythmOf(cenas, duracao, template, curto);
  // After the approval the files arrive one by one, and a declared reuse that no longer holds (the
  // search found another picture, the earlier shot became a card) must not stop the others.
  const reuses = reuseProblems(cenas);
  const purposesAreStated = statesPurposes(cenas);
  const animacoes = animationsOf(cenas);
  // Only a Plano still being written is held to these: an approved one is checked again at every file
  // it receives, and the work in progress goes on.
  const ofANewPlano = () => [...reuses, ...longShotProblems(cenas, ritmo), realisticShotsProblem(cenas, { curto })].filter(Boolean);
  return {
    problems: [
      ...cenas.flatMap((_, index) => sceneProblems(cenas, index, { palavras, duracao, purposesAreStated })),
      ...coverageProblems(cenas, duracao),
      ...rhythmProblem(ritmo),
      ...(aprovado ? [] : ofANewPlano()),
    ],
    avisos: [...(aprovado ? reuses : []), ...imageRepeats(cenas)],
    ritmo,
    mix: mixOf(cenas),
    imagensDeIa: imagesCostOf(cenas),
    filmagens: footageOf(cenas),
    visuais: looksOf(cenas, { curto }),
    ...(animacoes && { animacoes }),
  };
}

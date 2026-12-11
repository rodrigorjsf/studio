import { SAME_TIME, isNumber, triggerProblem } from './gatilho.mjs';
import { PALAVRAS } from './layout.mjs';
import { MEDIA_CATALOGUE } from './licencas.mjs';
import { intactLock, videoPath } from './narracao-estagio.mjs';
import { isText, readJson } from './valores.mjs';

export const NARRADO_SCENES = ['arquivo', 'ia', 'cartao'];
export const NARRADO_FPS = 30;
export const ONE_FRAME = 1 / NARRADO_FPS + SAME_TIME;
const SHOTS_PER_MINUTE_TOLERANCE = 0.2;
export const START_WINDOW_AFTER_WORD = 0.3;
const MEDIA_SOURCES = [...MEDIA_CATALOGUE.fontes.map((source) => source.id), 'outra'];

const round = (value, places = 2) => Math.round(value * 10 ** places) / 10 ** places;

export const isInsideVideo = (value) => typeof value === 'string' && value.trim() !== ''
  && !value.startsWith('/') && !value.includes('\\') && !value.split('/').includes('..');

export function narradoShotReference(dir) {
  const { lock, reason } = intactLock(dir);
  if (reason) return { reason };
  if (!isNumber(lock.duracaoSeg) || lock.duracaoSeg <= 0) return { reason: 'narracao-not-locked' };
  const palavras = readJson(videoPath(dir, PALAVRAS));
  if (!Array.isArray(palavras) || palavras.length === 0) return { reason: 'ingest-incomplete' };
  return { palavras, duracao: lock.duracaoSeg, lock };
}

function sourceProblem(cena) {
  if (cena.tipo === 'arquivo') {
    if (!MEDIA_SOURCES.includes(cena.fonte)) return `arquivo needs a fonte, one of: ${MEDIA_SOURCES.join(', ')}`;
    if (!isText(cena.busca)) return 'arquivo needs the busca it was found with';
  }
  if (cena.tipo === 'ia' && !isText(cena.semRegistro)) return 'ia needs semRegistro: why no archive record shows this scene, since archive comes first';
  if (cena.tipo === 'cartao' && !isText(cena.texto)) return 'cartao needs its texto';
  if ('ativo' in cena && !isInsideVideo(cena.ativo)) return 'ativo must be a file path inside the Vídeo folder';
  return null;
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

function sceneProblems(cena, n, { palavras, duracao }) {
  const say = (message) => (message ? [`cena ${n}: ${message}`] : []);
  if (!isNumber(cena?.inicio) || !isNumber(cena?.fim) || cena.inicio < 0 || cena.inicio >= cena.fim) {
    return say('needs inicio and fim in seconds, inicio before fim');
  }
  const kindProblem = NARRADO_SCENES.includes(cena.tipo)
    ? sourceProblem(cena)
    : `tipo ${JSON.stringify(cena.tipo ?? null)} is not a shot of a Narrado Vídeo (${NARRADO_SCENES.join(', ')})`;
  return [
    ...say(kindProblem),
    ...say(startProblem(cena, palavras)),
    ...say(cena.fim > duracao + SAME_TIME ? `ends at ${cena.fim} s, after the Narração (${duracao} s)` : null),
  ];
}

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

function mixOf(cenas) {
  const counts = Object.fromEntries(NARRADO_SCENES.map((tipo) => [tipo, cenas.filter((cena) => cena?.tipo === tipo).length]));
  return Object.fromEntries(Object.entries(counts).map(([tipo, count]) => [tipo, cenas.length === 0 ? 0 : round(count / cenas.length)]));
}

export function narradoProblems(cenas, {
  palavras, duracao, template, curto = false,
}) {
  const ritmo = rhythmOf(cenas, duracao, template, curto);
  return {
    problems: [
      ...cenas.flatMap((cena, index) => sceneProblems(cena, index + 1, { palavras, duracao })),
      ...coverageProblems(cenas, duracao),
      ...rhythmProblem(ritmo),
    ],
    ritmo,
    mix: mixOf(cenas),
  };
}

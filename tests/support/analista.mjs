import { run } from './narrado.mjs';
import { json, publishedVideo } from './publicado.mjs';
import {
  PROJETO, VIDEO, publishedNarrado,
} from './retencao.mjs';

export { PROJETO, VIDEO, publishedNarrado };

export const OTHER_VIEWS = [20000, 30000, 40000, 50000];
const OTHER_NAMES = ['Vesúvio', 'Herculano', 'Estábia', 'Oplontis'];

export function withOtherMeasured(dir, count) {
  OTHER_NAMES.slice(0, count).forEach((name, index) => publishedVideo(dir, name, { visualizacoes28dias: OTHER_VIEWS[index] }, PROJETO));
}

export const pastedTotals = (dir, numbers = { visualizacoes28dias: 58000, retencao: 41.5 }) => run('registrar-desempenho', dir, PROJETO, VIDEO, json(numbers)).out;

export function measuredNarrado({ others = 4, numbers, ...options } = {}) {
  const fixture = publishedNarrado(options);
  withOtherMeasured(fixture.dir, others);
  pastedTotals(fixture.dir, numbers);
  return fixture;
}

export const packetOf = (dir, video = VIDEO) => run('numeros-para-analise', dir, PROJETO, video).out;

export const checkOf = (dir, answer, video = VIDEO) => run('conferir-analise', dir, PROJETO, video, typeof answer === 'string' ? answer : json(answer)).out;

export const problemsOf = (out) => out.problemas.map(({ campo, reason }) => [campo, reason]);

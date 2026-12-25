import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { cleanup, run } from './support/narrado.mjs';
import { json } from './support/publicado.mjs';
import { PROJETO } from './support/tema.mjs';
import { markAsShortOf } from './support/teste-do-youtube.mjs';
import {
  TRAITS_A, TRAITS_B, TRAITS_C, addLongVideo, channelWithLists, check,
} from './support/variedade.mjs';

after(cleanup);

const OTHER_ARC_AND_FORMULA = { arco: 'investigação', formulaDoTitulo: '<NÚMERO> HORAS em <LUGAR>' };

function channelWithEarlierVideos(earlier, current = {}) {
  const dir = channelWithLists();
  earlier.forEach(([video, options]) => addLongVideo(dir, video, options));
  addLongVideo(dir, 'Atual', current);
  return dir;
}

test('with no earlier Vídeo the window is empty and nothing repeats', () => {
  const dir = channelWithEarlierVideos([]);
  const answer = check(dir, 'Atual', { etapa: 'tema', tracos: TRAITS_A });
  assert.equal(answer.checked, true);
  assert.deepEqual(answer.janela, { maximo: 3, videos: [] });
  assert.equal(answer.repete, false);
  assert.deepEqual(answer.repetido, []);
  assert.deepEqual(answer.semLeitura, []);
  assert.equal(answer.variar, null);
});

test('names the traits that repeat and the Vídeos that repeat them, and leaves alone what differs', () => {
  const dir = channelWithEarlierVideos([
    ['Primeiro', { traits: TRAITS_A }],
    ['Segundo', { traits: { ...TRAITS_B, abertura: TRAITS_A.abertura } }],
    ['Terceiro', { traits: { ...TRAITS_C, arco: TRAITS_A.arco } }],
  ]);
  const answer = check(dir, 'Atual', { etapa: 'tema', tracos: { ...TRAITS_A, formulaDoTitulo: 'A CIDADE QUE <verbo>' } });
  assert.deepEqual(answer.janela.videos, ['Primeiro', 'Segundo', 'Terceiro']);
  assert.equal(answer.repete, true);
  assert.deepEqual(answer.repetido, [
    { traco: 'abertura', valor: 'pergunta', em: ['Primeiro', 'Segundo'] },
    { traco: 'arco', valor: 'cinco atos', em: ['Primeiro', 'Terceiro'] },
  ]);
});

test('names every trait when all of them repeat', () => {
  const same = { traits: TRAITS_A, layouts: ['colagem', 'mapa', 'documento'], mix: { arquivo: 5, ia: 4, cartao: 1 } };
  const dir = channelWithEarlierVideos([['Primeiro', same]], same);
  const answer = check(dir, 'Atual', { etapa: 'plano' });
  assert.deepEqual(answer.repetido, [
    { traco: 'abertura', valor: 'pergunta', em: ['Primeiro'] },
    { traco: 'arco', valor: 'cinco atos', em: ['Primeiro'] },
    { traco: 'formulaDoTitulo', valor: 'A TRAGÉDIA DE <LUGAR>: <consequência>', em: ['Primeiro'] },
    { traco: 'layouts', valor: 'mapa', em: ['Primeiro'] },
    { traco: 'layouts', valor: 'documento', em: ['Primeiro'] },
    { traco: 'mix', valor: { arquivo: 0.5, ia: 0.4, animacao: 0, cartao: 0.1 }, em: ['Primeiro'] },
  ]);
});

test('compares only the latest 3 long Vídeos', () => {
  const dir = channelWithEarlierVideos([
    ['Primeiro', { traits: TRAITS_A }],
    ['Segundo', { traits: TRAITS_B }],
    ['Terceiro', { traits: TRAITS_C }],
    ['Quarto', { traits: OTHER_ARC_AND_FORMULA }],
  ]);
  const answer = check(dir, 'Atual', { etapa: 'tema', tracos: TRAITS_A });
  assert.deepEqual(answer.janela, { maximo: 3, videos: ['Segundo', 'Terceiro', 'Quarto'] });
  assert.equal(answer.repete, false);
});

test('a trait an older Vídeo cannot be read for is left out and the answer says so', () => {
  const dir = channelWithEarlierVideos([
    ['Primeiro', { traits: TRAITS_A }],
    ['Segundo', {}],
    ['Terceiro', { traits: { abertura: 'pergunta' } }],
  ]);
  const answer = check(dir, 'Atual', { etapa: 'tema', tracos: TRAITS_A });
  assert.deepEqual(answer.repetido, [
    { traco: 'abertura', valor: 'pergunta', em: ['Primeiro', 'Terceiro'] },
    { traco: 'arco', valor: 'cinco atos', em: ['Primeiro'] },
    { traco: 'formulaDoTitulo', valor: 'A TRAGÉDIA DE <LUGAR>: <consequência>', em: ['Primeiro'] },
  ]);
  assert.deepEqual(answer.semLeitura, [
    { video: 'Segundo', tracos: ['abertura', 'arco', 'formulaDoTitulo'] },
    { video: 'Terceiro', tracos: ['arco', 'formulaDoTitulo'] },
  ]);
});

test('Shorts are not compared, and a Short is not checked', () => {
  const dir = channelWithEarlierVideos([
    ['Primeiro', { traits: TRAITS_A }],
    ['Curto do Primeiro', { traits: TRAITS_A }],
  ]);
  markAsShortOf(dir, 'Curto do Primeiro', 'Primeiro');
  const answer = check(dir, 'Atual', { etapa: 'tema', tracos: TRAITS_A });
  assert.deepEqual(answer.janela.videos, ['Primeiro']);
  assert.deepEqual(answer.repetido.map(({ em }) => em), [['Primeiro'], ['Primeiro'], ['Primeiro']]);
  const refused = check(dir, 'Curto do Primeiro', { etapa: 'tema', tracos: TRAITS_A });
  assert.equal(refused.checked, false);
  assert.equal(refused.reason, 'not-long-video');
});

test('a Vídeo still in Ideia, with no topic chosen, does not take a place in the window', () => {
  const dir = channelWithEarlierVideos([['Primeiro', { traits: TRAITS_A }]]);
  assert.equal(run('novo-video', dir, PROJETO, 'Sem tema').out.created, true);
  const answer = check(dir, 'Atual', { etapa: 'tema', tracos: TRAITS_A });
  assert.deepEqual(answer.janela.videos, ['Primeiro']);
  assert.equal(json(answer).includes('Sem tema'), false);
});

test('the collage that is always present never counts as a repeated layout', () => {
  const dir = channelWithEarlierVideos(
    [['Primeiro', { layouts: ['colagem', 'objeto-gigante', 'mapa'] }]],
    { layouts: ['colagem', 'antes-e-depois', 'documento'] },
  );
  const answer = check(dir, 'Atual', { etapa: 'plano' });
  assert.equal(answer.repete, false);
  assert.deepEqual(answer.repetido, []);
  assert.deepEqual(answer.semLeitura, []);
});

test('a layout other than the collage that two Vídeos share repeats, and the collage beside it is not named', () => {
  const dir = channelWithEarlierVideos(
    [['Primeiro', { layouts: ['colagem', 'objeto-gigante', 'mapa'] }], ['Segundo', { layouts: ['colagem', 'mapa', 'documento'] }]],
    { layouts: ['colagem', 'mapa', 'antes-e-depois'] },
  );
  const answer = check(dir, 'Atual', { etapa: 'plano' });
  assert.deepEqual(answer.repetido, [{ traco: 'layouts', valor: 'mapa', em: ['Primeiro', 'Segundo'] }]);
});

test('a mix of images within a tenth of each kind repeats, and one further away does not', () => {
  const dir = channelWithEarlierVideos(
    [['Primeiro', { mix: { arquivo: 5, ia: 4, cartao: 1 } }], ['Segundo', { mix: { arquivo: 2, ia: 7, cartao: 1 } }]],
    { mix: { arquivo: 6, ia: 3, cartao: 1 } },
  );
  const answer = check(dir, 'Atual', { etapa: 'plano' });
  assert.deepEqual(answer.repetido, [{ traco: 'mix', valor: { arquivo: 0.6, ia: 0.3, animacao: 0, cartao: 0.1 }, em: ['Primeiro'] }]);
});

test('a trait the new Vídeo does not know yet is named, and never compared', () => {
  const dir = channelWithEarlierVideos([['Primeiro', { traits: TRAITS_A, layouts: ['colagem', 'mapa'], mix: { arquivo: 5, ia: 5 } }]]);
  const answer = check(dir, 'Atual', { etapa: 'tema', tracos: { arco: 'cinco atos' } });
  assert.deepEqual(answer.semTraco, ['abertura', 'formulaDoTitulo', 'layouts', 'mix']);
  assert.deepEqual(answer.repetido, [{ traco: 'arco', valor: 'cinco atos', em: ['Primeiro'] }]);
  assert.deepEqual(answer.semLeitura, []);
});

test('suggests one thing to vary: the cheapest repeated trait at the stage, with the options of the Kit the window did not use', () => {
  const dir = channelWithEarlierVideos([
    ['Primeiro', { traits: TRAITS_A }],
    ['Segundo', { traits: { ...TRAITS_B, arco: TRAITS_A.arco } }],
  ]);
  const atTheTopic = check(dir, 'Atual', { etapa: 'tema', tracos: { ...TRAITS_A, formulaDoTitulo: 'A CIDADE QUE <verbo>' } });
  assert.deepEqual(atTheTopic.variar, { traco: 'abertura', opcoes: ['dado chocante'], opcoesNoKit: 3 });
  const formula = check(dir, 'Atual', { etapa: 'plano', tracos: TRAITS_A });
  assert.deepEqual(formula.variar, { traco: 'formulaDoTitulo', opcoes: ['<NÚMERO> HORAS em <LUGAR>'], opcoesNoKit: 3 });
});

test('at the Plano the mix of images is the first thing to vary, and it has no list of options', () => {
  const dir = channelWithEarlierVideos(
    [['Primeiro', { traits: TRAITS_A, mix: { arquivo: 5, ia: 5 } }]],
    { mix: { arquivo: 5, ia: 5 } },
  );
  const answer = check(dir, 'Atual', { etapa: 'plano', tracos: TRAITS_A });
  assert.deepEqual(answer.variar, { traco: 'mix', opcoes: null, opcoesNoKit: null });
});

test('a trait outside the options of the Kit is named, and still compared', () => {
  const dir = channelWithEarlierVideos([['Primeiro', { traits: { abertura: 'pergunta' } }]]);
  const answer = check(dir, 'Atual', { etapa: 'tema', tracos: { abertura: 'Pergunta', arco: 'um arco que o Kit não tem' } });
  assert.deepEqual(answer.foraDoKit, ['arco']);
  assert.deepEqual(answer.repetido, [{ traco: 'abertura', valor: 'Pergunta', em: ['Primeiro'] }]);
});

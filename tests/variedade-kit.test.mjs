import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { canalAprovado, cleanup, run } from './support/narrado.mjs';
import { json } from './support/publicado.mjs';
import { PROJETO } from './support/tema.mjs';
import {
  KIT_LISTS, TRAITS_A, addLongVideo, channelWithLists, check,
} from './support/variedade.mjs';

after(cleanup);

const editTemplate = (dir, template) => run('editar-kit', dir, PROJETO, json({ canal: { template } })).out;

const SINGLE = { arco: ['abertura', 'o lugar antes', 'o desastre'], formulaDoTitulo: 'A TRAGÉDIA DE <LUGAR>: <consequência>' };

function channelWithOneArcAndFormula() {
  const dir = canalAprovado(PROJETO);
  assert.equal(editTemplate(dir, SINGLE).edited, true);
  return dir;
}

test('a Kit with lists of openings, arcs and title formulas is valid', () => {
  const dir = channelWithLists();
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('a Kit from before the lists, with none of them, is valid and offers no option', () => {
  const dir = canalAprovado(PROJETO);
  addLongVideo(dir, 'Atual');
  assert.deepEqual(run('estado', dir).out.errors, []);
  const answer = check(dir, 'Atual', { etapa: 'tema' });
  assert.deepEqual(answer.opcoes, {
    abertura: [], arco: [], formulaDoTitulo: [], layouts: [], mix: null,
  });
});

test('the lists are refused when an option repeats, is empty or has no beats', () => {
  const dir = canalAprovado(PROJETO);
  const refusals = [
    [{ aberturas: ['pergunta', 'pergunta'] }, 'canal.template.aberturas must not repeat a value'],
    [{ aberturas: ['pergunta', ''] }, 'canal.template.aberturas[1] must be one line of text'],
    [{ formulasDeTitulo: 'uma só' }, 'canal.template.formulasDeTitulo must be a list'],
    [{ arcos: [{ nome: 'cinco atos', beats: [] }] }, 'canal.template.arcos[0].beats must list at least one'],
    [{ arcos: [{ nome: 'a', beats: ['x'] }, { nome: 'a', beats: ['y'] }] }, 'canal.template.arcos must not repeat an arc name'],
    [{ arcos: 'cinco atos' }, 'canal.template.arcos must be a list'],
  ];
  for (const [template, message] of refusals) {
    const answer = editTemplate(dir, template);
    assert.equal(answer.edited, false, json(template));
    assert.ok(answer.errors.includes(message), `${message} not in ${json(answer.errors)}`);
  }
});

test('a Kit with a single arc and title formula reads as a list of one', () => {
  const dir = channelWithOneArcAndFormula();
  addLongVideo(dir, 'Anterior', { traits: { arco: 'arco do canal', formulaDoTitulo: SINGLE.formulaDoTitulo } });
  addLongVideo(dir, 'Atual');
  const answer = check(dir, 'Atual', { etapa: 'tema', tracos: { arco: 'arco do canal', formulaDoTitulo: SINGLE.formulaDoTitulo } });
  assert.deepEqual(answer.opcoes.arco, ['arco do canal']);
  assert.deepEqual(answer.opcoes.formulaDoTitulo, [SINGLE.formulaDoTitulo]);
  assert.deepEqual(answer.foraDoKit, []);
  assert.deepEqual(answer.variar, { traco: 'formulaDoTitulo', opcoes: [], opcoesNoKit: 1 });
});

test('the Kit can be given more, and the options follow once the Vídeo follows the new Kit', () => {
  const dir = channelWithOneArcAndFormula();
  addLongVideo(dir, 'Anterior', { traits: { arco: 'arco do canal', formulaDoTitulo: SINGLE.formulaDoTitulo } });
  addLongVideo(dir, 'Atual');
  const more = {
    arcos: [{ nome: 'arco do canal', beats: SINGLE.arco }, KIT_LISTS.arcos[1]],
    formulasDeTitulo: [SINGLE.formulaDoTitulo, KIT_LISTS.formulasDeTitulo[1]],
  };
  assert.equal(editTemplate(dir, more).edited, true);
  assert.equal(run('atualizar-kit-video', dir, PROJETO, 'Atual').out.updated, true);
  const answer = check(dir, 'Atual', { etapa: 'tema', tracos: { arco: 'arco do canal', formulaDoTitulo: SINGLE.formulaDoTitulo } });
  assert.deepEqual(answer.opcoes.arco, ['arco do canal', 'linha do tempo']);
  assert.deepEqual(answer.variar, { traco: 'formulaDoTitulo', opcoes: [KIT_LISTS.formulasDeTitulo[1]], opcoesNoKit: 2 });
});

test('a Vídeo that began before the new lists keeps the Kit it began with', () => {
  const dir = channelWithOneArcAndFormula();
  addLongVideo(dir, 'Atual');
  assert.equal(editTemplate(dir, { arcos: KIT_LISTS.arcos }).edited, true);
  assert.deepEqual(check(dir, 'Atual', { etapa: 'tema' }).opcoes.arco, ['arco do canal']);
});

test('the measured arc and formula keep being written beside the lists, and the lists win as the options', () => {
  const dir = channelWithLists();
  assert.equal(editTemplate(dir, SINGLE).edited, true);
  addLongVideo(dir, 'Atual');
  const answer = check(dir, 'Atual', { etapa: 'tema', tracos: TRAITS_A });
  assert.deepEqual(answer.opcoes.arco, ['cinco atos', 'linha do tempo', 'investigação']);
  assert.deepEqual(answer.opcoes.formulaDoTitulo, KIT_LISTS.formulasDeTitulo);
});

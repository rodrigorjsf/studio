import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pluginText } from './support/shipped.mjs';

const novoVideo = pluginText('skills', 'novo-video', 'SKILL.md');
const plano = pluginText('skills', 'plano', 'SKILL.md');
const autonomia = pluginText('skills', 'estudio', 'references', 'autonomia.md');

const lineStarting = (text, start) => {
  const line = text.split('\n').find((candidate) => candidate.startsWith(start));
  assert.ok(line, `no line starts with ${start}`);
  return line;
};

const lockOfTheNarracao = lineStarting(novoVideo, '| `approved: true` | The Narração is locked');
const closeOfThePlano = lineStarting(plano, 'When `aprovar-plano` returns `status: "Construção"`');
const altaRow = lineStarting(autonomia, '| `alta` |');

test('with Autonomia alta the lock of the Narração goes on with the plano skill in the same answer', () => {
  assert.ok(lockOfTheNarracao.includes('`alta`'));
  assert.ok(lockOfTheNarracao.includes('[plano skill](../plano/SKILL.md)'));
});

test('with Autonomia alta the approval of the Plano goes on with the edicao skill in the same answer', () => {
  assert.ok(closeOfThePlano.includes('`alta`'));
  assert.ok(closeOfThePlano.includes('[edicao skill](../edicao/SKILL.md)'));
});

test('the Autonomia reference says under alta the skills hand over to each other and stop only at her review, the Aposta or a refusal', () => {
  for (const name of ['[plano skill]', '[edicao skill]', 'Aposta', 'review']) assert.ok(altaRow.includes(name), `the alta row never names ${name}`);
});

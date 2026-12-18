import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pluginText, shipped } from './support/shipped.mjs';

const STYLE_KEY = 'canal.miniatura';
const COMMAND_FIELDS = ['layout', 'frase'];
const STYLED_REFUSALS = [
  'invalid-phrase', 'phrase-equals-title', 'unknown-layout', 'text-does-not-fit', 'invalid-style', 'no-remotion',
  'no-thumbnail-composition', 'render-failed', 'no-thumbnail-style',
];

const between = (text, from, to) => {
  const start = text.indexOf(from);
  const end = text.indexOf(to, start + 1);
  assert.ok(start !== -1 && end !== -1, `no section from "${from}" to "${to}"`);
  return text.slice(start, end);
};

const edicao = pluginText('skills', 'edicao', 'SKILL.md');
const guardiao = pluginText('agents', 'guardiao-da-marca.md');
const artista = pluginText('agents', 'artista-generativo.md');

test('the edicao skill gives the Diretor both requests of the thumbnail command, the Kit with a style and the Kit with none, and every refusal the styled one can answer', () => {
  const thumbnails = between(edicao, '**Three thumbnails.**', '**The Guardião da marca judges them**');
  assert.ok(thumbnails.includes(STYLE_KEY));
  for (const field of COMMAND_FIELDS) assert.ok(thumbnails.includes(`"${field}"`), field);
  for (const reason of STYLED_REFUSALS) assert.ok(thumbnails.includes(`\`${reason}\``), reason);
  assert.ok(thumbnails.includes('The Kit has no style'));
});

test('the Guardião da marca judges lettering against the Kit style when there is one and rejects all lettering when there is none', () => {
  const thumbnails = between(guardiao, '## The thumbnails, before the Entrega', '## The Caderno');
  assert.ok(thumbnails.includes(STYLE_KEY));
  for (const part of ['fonte', 'cores.claro', 'cores.escuro', 'cores.destaque', 'moldura', 'inclinacao', 'areaEscura']) assert.ok(thumbnails.includes(`\`${part}\``), part);
  assert.ok(thumbnails.includes('The Kit has a thumbnail style'));
  assert.ok(thumbnails.includes('The Kit has no thumbnail style'));
});

test('the Artista generativo leaves the style\'s dark area free when the Kit has a style and never writes a letter into a prompt either way', () => {
  const thumbnails = between(artista, '## Thumbnails (a Narrado Vídeo)', '## The Caderno');
  assert.ok(thumbnails.includes(STYLE_KEY));
  assert.ok(thumbnails.includes('`areaEscura`'));
  assert.ok(thumbnails.includes('With no style in the Kit'));
});

test('the glossary entry of the Folha de publicação no longer says that its thumbnails have no text, and the thumbnail style and layout have entries', () => {
  const glossary = shipped('CONTEXT.md');
  const entry = glossary.split('**Folha de publicação**:\n')[1]?.split('\n\n')[0] ?? '';

  assert.ok(entry.includes('three thumbnails'), entry);
  assert.equal(/text-free|no text|without text/i.test(entry), false, entry);
  for (const term of ['Estilo de miniatura', 'Layout de miniatura']) assert.ok(glossary.includes(`**${term}**:`), term);
});

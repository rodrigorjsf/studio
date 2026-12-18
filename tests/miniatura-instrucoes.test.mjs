import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pluginText, sectionOf, shipped } from './support/shipped.mjs';

const STYLE_KEY = 'canal.miniatura';
const COMMAND_FIELDS = ['layout', 'frase'];
const STYLED_REFUSALS = [
  'invalid-phrase', 'phrase-equals-title', 'unknown-layout', 'text-does-not-fit', 'invalid-style', 'no-remotion',
  'no-thumbnail-composition', 'render-failed', 'no-thumbnail-style', 'layout-already-used', 'generated-document', 'invalid-input',
];
const LAYOUTS = ['colagem', 'objeto-gigante', 'antes-e-depois', 'documento', 'mapa'];
const OTHER_LAYOUTS = LAYOUTS.slice(1);
const ENTREGA_REFUSALS = ['collage-missing', 'thumbnail-layout-unrecorded', 'thumbnail-layouts-repeated'];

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

test('the edicao skill names the five layouts, what each needs from the art, the detalhe, the one-layout-per-thumbnail rule and what the Entrega refuses', () => {
  const thumbnails = between(edicao, '**Three thumbnails.**', '**The Guardião da marca judges them**');
  for (const layout of LAYOUTS) assert.ok(thumbnails.includes(`\`${layout}\``), layout);
  for (const reason of ENTREGA_REFUSALS) assert.ok(thumbnails.includes(`\`${reason}\``), reason);
  assert.ok(thumbnails.includes('"detalhe"'));
  assert.ok(thumbnails.includes('three different layouts'));
  assert.ok(thumbnails.includes('`layoutsFaltando`'));
  assert.ok(thumbnails.includes('real archive item'));
});

test('novo-projeto shows an example of each other layout with her colors and font, records her choice with aprovar-layout, and says that no Autonomia approves it', () => {
  const step = sectionOf(pluginText('skills', 'novo-projeto', 'SKILL.md'), "The channel's thumbnail layouts (Narrado only)");
  assert.notEqual(step, '');
  for (const layout of OTHER_LAYOUTS) assert.ok(step.includes(`\`${layout}\``), layout);
  for (const command of ['exemplo-de-miniatura', 'aprovar-layout', 'atualizar-modelo']) assert.ok(step.includes(command), command);
  for (const reason of ['no-example', 'stale-example', 'layout-not-approved', 'never-automatic']) assert.ok(step.includes(reason), reason);
  assert.ok(step.includes('"Decide você" never approves one'));
});

test('editar-projeto sends a layout change to that step and tells the Entrevistador what a refused edit means', () => {
  const skill = pluginText('skills', 'editar-projeto', 'SKILL.md');
  assert.ok(skill.includes('../novo-projeto/SKILL.md#the-channels-thumbnail-layouts-narrado-only'));
  assert.ok(skill.includes('`aprovar-layout`'));
  assert.ok(skill.includes('`reason: "layout-not-approved"`'));
});

test('the Kit schema lists the five layouts and where each one comes from', () => {
  const schema = pluginText('skills', 'novo-projeto', 'references', 'kit-schema.md');
  for (const layout of LAYOUTS) assert.ok(schema.includes(`\`${layout}\``), layout);
  assert.ok(schema.includes('`aprovar-layout`'));
});

test('the Artista generativo composes the art for the layout it is given and never draws a document, and the Guardião da marca knows the drawn parts of each layout', () => {
  const thumbnails = between(artista, '## Thumbnails (a Narrado Vídeo)', '## The Caderno');
  for (const layout of ['objeto-gigante', 'antes-e-depois', 'mapa']) assert.ok(thumbnails.includes(`\`${layout}\``), layout);
  assert.ok(thumbnails.includes('You never draw the `documento` layout'));
  const judged = between(guardiao, '## The thumbnails, before the Entrega', '## The Caderno');
  for (const layout of ['objeto-gigante', 'antes-e-depois', 'documento', 'mapa']) assert.ok(judged.includes(`\`${layout}\``), layout);
});

test('the glossary, the README and the ADR say the five layouts, the approval of an example and the fewer-than-three case', () => {
  const glossary = shipped('CONTEXT.md');
  const entry = glossary.split('**Layout de miniatura**:\n')[1]?.split('\n\n')[0] ?? '';
  for (const layout of LAYOUTS) assert.ok(entry.includes(`\`${layout}\``), layout);
  assert.ok(glossary.includes('**Exemplo de layout**:'));
  const readme = shipped('README.md');
  for (const layout of ['objeto gigante', 'antes e depois', 'documento', 'mapa']) assert.ok(readme.includes(`**${layout}**`), layout);
  const adr = shipped('docs', 'adr', '0023-the-aposta-is-the-packaging-a-topic-goes-out-with.md');
  for (const layout of OTHER_LAYOUTS) assert.ok(adr.includes(`\`${layout}\``), layout);
  assert.ok(adr.includes('`layoutsFaltando`'));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { between, edicao } from './support/edicao-skill.mjs';
import { cli } from './support/narrado.mjs';
import { pluginText, shipped } from './support/shipped.mjs';

const commandsOfTheCli = JSON.parse(spawnSync(process.execPath, [cli], { encoding: 'utf8' }).stdout).error;
const estrategista = pluginText('agents', 'estrategista-de-embalagem.md');

const theTest = between(edicao, '5. **The YouTube test.**', '\n## Rules');
const packagingStart = between(edicao, '1. **Write it.** Start the **Estrategista de embalagem**', '2. **Register it**');

const REFUSALS = ['invalid-input', 'not-published', 'not-narrado', 'not-long-video', 'nothing-to-compare', 'unknown-thumbnail', 'unknown-title'];
const ANSWERS = ['vencedor', 'semVencedor', 'semTeste'];

const mentions = (text, names, label) => names.forEach((name) => assert.ok(text.includes(name), `${label} never mentions ${name}`));

test('the edicao skill gives the Diretor the command that records the test, its three answers and every refusal it can answer', () => {
  assert.ok(commandsOfTheCli.includes('registrar-teste "<folder>" "<projeto>" "<vídeo>" \'<json>\''));
  mentions(theTest, ['registrar-teste', '"teste": "miniatura"', '`titulo`', ...ANSWERS.map((answer) => `\`${answer}`)], 'the YouTube test item');
  mentions(theTest, REFUSALS.map((reason) => `\`${reason}\``), 'the YouTube test item');
});

test('the Diretor asks once, when she brings the numbers of a Vídeo that has no recorded test, and never insists', () => {
  mentions(theTest, [
    'At the moment she brings the numbers of a Vídeo',
    "only when that Vídeo's `testes` in `historico`",
    '**one question**',
    '**Ask once and never insist.**',
    'ends the question for good',
    'do not ask again in the session',
    'Never record a winner she did not name',
  ], 'the YouTube test item');
});

test('a winner is only among the Vídeo\'s own thumbnails and titles, a Short is never asked, and no winner is a valid answer', () => {
  mentions(theTest, [
    'Only for a long Vídeo of a Narrado Projeto',
    "the winner is only among the Vídeo's own thumbnails and titles",
    'a Short has no test: never ask for one',
    'YouTube named none: it is a valid answer',
  ], 'the YouTube test item');
});

test('the layouts shown from the first test are a hypothesis below the limit and may weigh from it, the collage always staying', () => {
  mentions(theTest, [
    'shown from the first test',
    'a Short never counts',
    'a Vídeo with no recorded test changes nothing',
    '`minimoParaPesar`',
    '`podemPesar`',
    'a hypothesis',
    'the collage stays among the three thumbnails whatever the result',
  ], 'the YouTube test item');
});

test('the edicao skill hands the Estrategista the layouts and tells her how many tests a choice rests on', () => {
  mentions(packagingStart, ['`<layouts>`', 'the `layouts` of the answer of `historico`', 'how many tests each layout it chose because of a result rests on', 'as a hypothesis while its `podemPesar` is `false`'], 'the packaging step');
});

test('the Estrategista weighs a layout\'s wins only from the limit, keeps the collage and reports the number of tests a choice rests on', () => {
  mentions(estrategista, [
    '| `<layouts>` |',
    '`testes`',
    '`vitorias`',
    '`podemPesar`',
    '`minimoParaPesar`',
    'A layout whose `podemPesar` is `true` has its wins weigh',
    'A layout whose `podemPesar` is `false` is a hypothesis only',
    'The collage stays among the three whatever the result',
    'how many tests the choice rests on (`testes`)',
  ], 'the Estrategista');
});

test('the README, the developer guide, the ADR and the glossary say what is recorded and what weighs', () => {
  const readme = shipped('README.md');
  const guide = shipped('docs', 'developer-guide.md');
  const adr = shipped('docs', 'adr', '0023-the-aposta-is-the-packaging-a-topic-goes-out-with.md');
  const glossary = shipped('CONTEXT.md');
  assert.ok(readme.includes('**Resultado do teste do YouTube.**'));
  mentions(guide, ['`registrar-teste', 'teste-do-youtube.json', 'resultado-dos-layouts.mjs', 'VIDEOS_MEDIDOS_PARA_PESAR'], 'the developer guide');
  mentions(adr, ['ticket #233', '`registrar-teste`', 'VIDEOS_MEDIDOS_PARA_PESAR'], 'the ADR');
  assert.ok(glossary.includes('**Resultado do teste do YouTube**:'));
});

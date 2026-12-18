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
const HISTORY_FIELDS = ['testes', 'layouts', 'vitorias', 'semVencedor', 'minimoParaPesar', 'podemPesar'];

const mentions = (text, names, label) => names.forEach((name) => assert.ok(text.includes(name), `${label} never mentions ${name}`));

test('the edicao skill gives the Diretor the command that records the test, its answers and every refusal it can answer', () => {
  assert.ok(commandsOfTheCli.includes('registrar-teste "<folder>" "<projeto>" "<vídeo>" \'<json>\''));
  mentions(theTest, ['registrar-teste', '"teste": "miniatura"', '`titulo`', ...ANSWERS.map((answer) => `\`${answer}`)], 'the YouTube test item');
  mentions(theTest, REFUSALS.map((reason) => `\`${reason}\``), 'the YouTube test item');
});

test('the edicao skill names what the Diretor reads to ask only for a Vídeo with no recorded test and to show the options', () => {
  mentions(theTest, ['`testes`', '`historico`', '`embalagem`', '`numero`', '`layout`', '`titulos`', '`miniaturas`'], 'the YouTube test item');
});

test('the edicao skill names the fields of the history that say how far the wins of a layout weigh', () => {
  mentions(theTest, HISTORY_FIELDS.map((field) => `\`${field}\``), 'the YouTube test item');
});

test('the edicao skill hands the Estrategista the layouts of the history', () => {
  mentions(packagingStart, ['`<layouts>`', '`layouts` of the answer of `historico`', '`podemPesar`'], 'the packaging step');
});

test('the Estrategista receives the layouts with the fields that say how far they weigh, and reports the tests a choice rests on', () => {
  mentions(estrategista, ['| `<layouts>` |', ...HISTORY_FIELDS.filter((field) => field !== 'layouts').map((field) => `\`${field}\``), '`layouts` (one line for each layout you chose', '(`testes`)'], 'the Estrategista');
});

test('the README, the developer guide, the ADR and the glossary name the command, the record and the limit', () => {
  const guide = shipped('docs', 'developer-guide.md');
  const adr = shipped('docs', 'adr', '0023-the-aposta-is-the-packaging-a-topic-goes-out-with.md');
  assert.ok(shipped('README.md').includes('**Resultado do teste do YouTube.**'));
  mentions(guide, ['`registrar-teste', 'teste-do-youtube.json', 'resultado-dos-layouts.mjs', 'VIDEOS_MEDIDOS_PARA_PESAR'], 'the developer guide');
  mentions(adr, ['ticket #233', '`registrar-teste`', 'VIDEOS_MEDIDOS_PARA_PESAR'], 'the ADR');
  assert.ok(shipped('CONTEXT.md').includes('**Resultado do teste do YouTube**:'));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { between, edicao } from './support/edicao-skill.mjs';
import { cli } from './support/narrado.mjs';

const opinion = between(edicao, '4. **The Crítico do espectador\'s opinion on the render', '**Nível 2: the generated images and clips come first.**');
const opens = between(edicao, '## 3. Her review opens', '## 4. Her decision');
const shown = between(edicao, '1. **Show her the version**', '2. **Ask one question**');
const commandsOfTheCli = JSON.parse(spawnSync(process.execPath, [cli], { encoding: 'utf8' }).stdout).error;

const sayings = (text, sentences) => sentences.forEach((sentence) => assert.ok(text.includes(sentence), `the skill never says "${sentence}"`));

test('the edicao skill asks the Crítico do espectador for the render through the services server and records it with the command of the verdicts, which is a command of the CLI', () => {
  sayings(opinion, ['mcp__plugin_estudio_services__judge_as_viewer', '`etapa` `"render"`', '"etapa": "render"', '"pontos": [{"codigo"', '"segundo"', 'estudio.mjs" registrar-veredito']);
  assert.ok(commandsOfTheCli.includes('registrar-veredito "<folder>"'));
  sayings(opinion, ['`jaJulgado: true`', 'a render copied byte for byte from an earlier version keeps it', '`opiniao-do-espectador.json`']);
});

test('the edicao skill says the opinion is advice: it never rejects the version, adds no turn to the internal loop and never stops her review from opening', () => {
  sayings(opinion, [
    'It is advice',
    'never rejects the version',
    'never adds a turn to the internal loop',
    'never stops her review from opening, with many points, with none, or with no opinion at all',
    'apart from the second opinion above, which keeps judging correctness',
  ]);
});

test('the edicao skill sends a render larger than agy opens through the reduced copy, and never to the Gemini API', () => {
  sayings(opinion, ['95 MB', 'the reduced copy', '`too-large`', 'Never the Gemini API']);
});

test('the edicao skill says what her review returns of the opinion, for a render with points, with none and with no opinion', () => {
  sayings(opens, ['`opiniaoDoEspectador`', '`herdadaDe`', '`semAssistir`', '`momento`', 'an empty list when no render has an opinion']);
  assert.ok(commandsOfTheCli.includes('abrir-revisao "<folder>"'));
});

test('the edicao skill shows her the points as advice, in pt-BR, with their minute and second, after what the Críticos said', () => {
  sayings(shown, [
    '**Opinião do espectador**',
    'conselho',
    'pt-BR',
    '`momento`',
    'minuto e segundo',
    'sem assistir',
    'after what the Críticos said',
  ]);
  for (const code of ['trecho parado', 'promessa atrasada', 'repetição', 'sem valor']) assert.ok(shown.includes(code), `the skill never names "${code}" for her`);
});

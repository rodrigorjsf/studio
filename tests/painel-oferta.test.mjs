import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { between } from './support/edicao-skill.mjs';
import { cli } from './support/narrado.mjs';
import { pluginText } from './support/shipped.mjs';

const estudio = pluginText('skills', 'estudio', 'SKILL.md');
const perfil = pluginText('skills', 'perfil', 'SKILL.md');
const commandsOfTheCli = JSON.parse(spawnSync(process.execPath, [cli], { encoding: 'utf8' }).stdout).error;

const painelSection = between(estudio, '\n## The Painel\n', '\n## Connecting her YouTube channel\n');
assert.ok(painelSection.includes('### Changing her answer'), 'the Painel section has no part on changing her answer');
const whenToOffer = between(painelSection, '### When it is offered', '### Opening it');
const opening = between(painelSection, '### Opening it', '### Changing her answer');
const changing = painelSection.slice(painelSection.indexOf('### Changing her answer'));
const questionsOfThePerfil = between(perfil, '## The questions', '### "Decide você" on every question');
const editOfThePerfil = between(perfil, '## Edit (`/estudio:perfil` with a Perfil)', '## The Perfil document');

const sayings = (text, sentences) => sentences.forEach((sentence) => assert.ok(text.includes(sentence), `the skill never says "${sentence}"`));

test('the Diretor offers the Painel once, in one question, after the Perfil exists and before the first long work', () => {
  sayings(whenToOffer, [
    'Offer it **once**, in **one question**',
    '`perfil.painel` is `null`',
    'the Perfil exists and `errors` names no problem of it',
    'before the first long work of the session',
    'never in the middle of one',
    'If she does not answer the question, write nothing and do not ask again in this session',
  ]);
  sayings(estudio, ['offer the Painel as [the Painel section](#the-painel) says']);
});

test('the Diretor never offers it again once she answered, whatever the answer was', () => {
  sayings(whenToOffer, [
    'Once `perfil.painel` is `sim` or `não`, you never ask the question again',
    'is kept and is never asked about again',
  ]);
});

test('the Diretor offers it only where her browser can reach her computer and the studio\'s own Node is there', () => {
  sayings(whenToOffer, [
    '`painel.reachable` is `true`',
    'When `painel.reachable` is `false` you say nothing about the Painel',
    '`cloud-session`',
    '`remote-shell`',
    '`no-screen`',
    'the computer check\'s `missing` does not list `node`',
  ]);
  sayings(estudio, ['| `painel` | Whether her browser can reach this computer']);
});

test('a "sim" opens it now and the Diretor opens it again at the start of each session, without asking', () => {
  sayings(whenToOffer, ['On her "sim", run `registrar-painel` with `sim`, then open it now']);
  sayings(estudio, [
    'Whatever the action, when `perfil.painel` is `sim`, open the Painel at the start of the session',
    'without asking',
  ]);
});

test('a "não" is recorded, and the Diretor only opens it later when she asks', () => {
  sayings(whenToOffer, ['On her "não", run `registrar-painel` with `não`']);
  sayings(opening, ['When she asks for the Painel, whatever her answer was', 'open it, even after a "não" or with no answer yet', 'asking for it never changes her answer']);
});

test('the Diretor always gives her the link, opens the page in her browser the way the Entrega\'s folder opens, and opens no second tab', () => {
  sayings(opening, [
    'Always give her the link',
    '"<abrir.programa>" "<abrir.argumentos[0]>"',
    'Explorer (Windows, WSL) exits with code 1 even when it opened the page',
    '`watching` is `true`',
    '`abrir` is `null`',
    'open nothing',
    'her browser already shows it',
  ]);
});

test('a Painel that cannot open is told to her in one plain line, with the studio working as before', () => {
  sayings(opening, [
    '`open: false`',
    '`not-estudio`, `no-data-folder`, `cannot-write`, `cannot-listen` or `did-not-start`',
    'the studio works the same',
  ]);
});

test('she can change her answer at any time, with one sentence', () => {
  sayings(changing, [
    'She changes it at any time, with one sentence',
    'It writes `painel` in the Perfil\'s frontmatter and nothing else',
    'Never write the key by hand',
    'With `sim`, open it now',
    'Perfil\'s text does not mention the Painel',
  ]);
});

test('the commands the skills run are commands of the CLI, with the arguments the skills give them', () => {
  assert.ok(commandsOfTheCli.includes('painel "<folder>" "<dados>"'));
  assert.ok(commandsOfTheCli.includes('registrar-painel "<folder>" "<resposta>"'));
  sayings(opening, ['scripts/estudio.mjs" painel "." "${CLAUDE_PLUGIN_DATA}"']);
  sayings(changing, ['scripts/estudio.mjs" registrar-painel "." "<sim|não>"']);
});

test('the perfil skill keeps its seven questions, and the Painel is not one of them', () => {
  const keys = [...questionsOfThePerfil.matchAll(/^\| `([a-z-]+)`/gm)].map(([, key]) => key);
  assert.deepEqual(keys, ['quem-sou', 'trabalho', 'rotina', 'tempo-para-aprovar', 'nivel-tecnico', 'tom', 'autonomia', 'aposta']);
  sayings(questionsOfThePerfil, [
    'Seven questions, and an eighth that only the Criadora who picks `alta` meets',
    'The Painel is not a question of the Grilling',
  ]);
  sayings(perfil, ['"Vou te fazer 7 perguntas rápidas']);
  assert.equal(/\bpainel\b/i.test(between(perfil, '## Grilling (no Perfil yet)', '## Edit')), false, 'the Grilling never asks about the Painel');
});

test('the perfil skill changes the Painel answer when she asks, keeps it when she changes anything else, and shows it with the others', () => {
  sayings(editOfThePerfil, [
    'When she asks to change her answer on the Painel',
    'run `registrar-painel`',
    'ainda não perguntado',
    'Keep the `painel` and `limpeza` keys as they are',
  ]);
  sayings(perfil, ['`painel` (`sim` or `não`)']);
});

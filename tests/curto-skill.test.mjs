import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { between, edicao } from './support/edicao-skill.mjs';
import { cli } from './support/narrado.mjs';
import { pluginText } from './support/shipped.mjs';

const novoVideo = pluginText('skills', 'novo-video', 'SKILL.md');
const commandsOfTheCli = JSON.parse(spawnSync(process.execPath, [cli], { encoding: 'utf8' }).stdout).error;

const duringTheBuild = between(edicao, '   **The Shorts\' scripts are written and judged while the three go on', '   **The archive search.**');
const renderWaits = between(edicao, '   **A Short\'s render waits for the long Vídeo\'s.**', '   **The preview of the first minute comes before the parts');
const inHerReview = between(edicao, '   A note that changes a fact the Dossiê holds', '4. **Record her decision**');
const whenMade = between(novoVideo, '**When each Short is made.**', '**What comes before a Short is narrated.**');
const beforeNarration = between(novoVideo, '**What comes before a Short is narrated.**', '**When her review changes what a Short uses.**');
const afterReview = between(novoVideo, '**When her review changes what a Short uses.**', '**When a picture a Short shows is replaced.**');
const pictureReplaced = between(novoVideo, '**When a picture a Short shows is replaced.**', '### Free-licence media');

const sayings = (text, sentences) => sentences.forEach((sentence) => assert.ok(text.includes(sentence), `the skill never says "${sentence}"`));

test('the edicao skill starts the Shorts\' scripts during the long build, once the scenes they name have their files, and holds no part of the build for them', () => {
  sayings(duringTheBuild, [
    'while the three go on',
    'a scene has its file when its shot is a `cartao`, or when its `ativo` is in `plano.json` and the file is there',
    '`receber-lista-de-arquivo` writes for an `arquivo` shot and `receber-imagens-geradas` for an `ia` shot',
    'After each of those two answers, read `plano.json` again',
    '`cenas-without-file`',
    'none of the three parts above waits for it',
  ]);
  for (const command of ['novo-curto', 'receber-lista-de-arquivo', 'receber-imagens-geradas']) assert.ok(commandsOfTheCli.includes(`${command} "<folder>"`), `${command} is no command of the CLI`);
  sayings(whenMade, ['once the scenes of the long Plano that it names have their files', '`novo-curto` refuses one that is not (`cenas-without-file`), creating nothing']);
});

test('the skills say that no Short is narrated before the verdicts its kind needs and the cost rule of its voice', () => {
  sayings(beforeNarration, [
    'No Short is narrated before the verdicts its kind needs and the cost rule that covers its voice',
    '| A script of its own | the Verificador de fatos, the Crítico de roteiro and the Crítico do espectador |',
    '| Cut from the long Narração, with a hook line | the Crítico do espectador on the stretch and the line | the hook line |',
    '| Cut from the long Narração, no hook line | the Crítico do espectador, before its images are paid | nothing',
    '`roteiro-curto.wav`',
    '`gancho.wav`',
    '`no-verdict`',
    '`verdict-outdated`',
    '`verdict-rejected`',
    '`verdict-doubts`',
    '`invalid-turns`',
    'nothing is called, paid or written',
    'record the call with `gastar-custo` (category `voz`)',
    'narrated under that same rule',
  ]);
  sayings(duringTheBuild, ['never narrate it before them']);
  for (const command of ['gastar-custo', 'registrar-veredito']) assert.ok(commandsOfTheCli.includes(`${command} "<folder>"`), `${command} is no command of the CLI`);
});

test('the edicao skill never starts a Short\'s render while the long Vídeo renders, nor while another Short does', () => {
  sayings(renderWaits, [
    'its Motion designer never starts while the long Vídeo is being rendered, its preview and its parts included',
    'nor while the render of another Short is running',
    'two renders never run at once',
    '`juntar-render` answered `joined: true`',
    'one Short at a time',
    'the `falha` line whose `etapa` is `lote`',
    '`.bundles/render.lock` only when you are sure that no render runs',
  ]);
  for (const command of ['juntar-render', 'comandos-de-render', 'partes-do-render']) assert.ok(commandsOfTheCli.includes(`${command} "<folder>"`), `${command} is no command of the CLI`);
});

test('the skills say what to redo when her review changes a fact or a scene a Short uses, and that the other Shorts stand', () => {
  sayings(inHerReview, ['follow "When her review changes what a Short uses"', 'The other Shorts stand.']);
  sayings(afterReview, [
    '`cenas` of its `narracao/curto.json`',
    '`dossie.json`',
    '`reafirma`',
    '`deSeg` to `ateSeg`',
    '`reabrir-trechos`',
    'redo that Short alone',
    'Its verdicts are outdated by themselves (`mudou`)',
    '`registrar-video` (`{"status": "Arquivado"}`), which frees its place',
    'make a new one with `novo-curto`',
    '**Every other Short of the topic stands**',
    'nothing is judged or paid again for it',
  ]);
  for (const command of ['registrar-video', 'reabrir-trechos', 'novo-curto', 'montar-curto']) assert.ok(commandsOfTheCli.includes(`${command} "<folder>"`), `${command} is no command of the CLI`);
});

test('the novo-video skill gives a Short the long Vídeo\'s new picture without making the Short again', () => {
  sayings(pictureReplaced, [
    'its script, its verdicts and its narration stand',
    'never drawing or searching it again',
    '`receber-imagens-geradas` on the Short\'s own name',
    '`record-differs`',
    '`registrar-licenca`',
    '`not-nivel-2`',
    '`{"nivel": 2}`',
    '`creditosEstimados` `0`',
    '`{"gate": null}`',
    '`Revisão`, `Aprovado` or `Entregue`',
    'One she sent back (`Ajustes`) is no exception',
    '`aprovar-custo`',
  ]);
  for (const command of ['receber-imagens-geradas', 'registrar-licenca', 'aprovar-custo']) assert.ok(commandsOfTheCli.includes(`${command} "<folder>"`), `${command} is no command of the CLI`);
});

test('the skills say the viewer\'s verdict on a Short cut from the long Narração is asked for as soon as its stretch is chosen', () => {
  sayings(whenMade, [
    '**A Short cut from the long Narração**, as soon as the long Narração is locked and its stretch is chosen',
    'Its verdict reads the words of the stretch and never an image',
    'in the turn that creates the Short',
  ]);
  sayings(duringTheBuild, ['choose its stretch as soon as the long Narração is locked and ask the Crítico do espectador for its verdict at once']);
});

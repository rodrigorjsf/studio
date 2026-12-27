import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { between, edicao, narradoBuild } from './support/edicao-skill.mjs';
import { cli } from './support/narrado.mjs';
import { pluginText, shipped } from './support/shipped.mjs';

const commandsOfTheCli = JSON.parse(spawnSync(process.execPath, [cli], { encoding: 'utf8' }).stdout).error;
const estrategista = pluginText('agents', 'estrategista-de-embalagem.md');
const artista = pluginText('agents', 'artista-generativo.md');
const revisor = pluginText('agents', 'revisor-de-plataforma.md');

const duringTheBuild = between(narradoBuild, '   **The packaging is made while the three go on', "   **The Shorts' scripts are written and judged while the three go on");
const atTheEntrega = between(edicao, '6. **The packaging read again, the thumbnails, the packaging sheet and the Shorts, before `entregar`.**', '   - **The close.**');
const sheet = atTheEntrega.slice(atTheEntrega.indexOf('   - **The sheet, generated last.**'));
const keptThumbnails = duringTheBuild.slice(duringTheBuild.indexOf('   **A version she sends back keeps the thumbnails.**'));

const sayings = (text, sentences) => sentences.forEach((sentence) => assert.ok(text.includes(sentence), `the text never says "${sentence}"`));
const commandsExist = (commands) => commands.forEach((command) => assert.ok(commandsOfTheCli.includes(`${command} "<folder>"`), `${command} is no command of the CLI`));

test('the edicao skill starts the packaging in the turn of the build, once the cost Gate has passed and never before it', () => {
  sayings(duringTheBuild, [
    'The titles, the description and the three thumbnails are ready when the long Vídeo is',
    'It starts in the turn of item 1, beside the other three',
    'because the cost Gate has passed by then (`custoAprovadoEm` in `video.md`), and never before it',
    '`registrar-embalagem` refuses a Nível 2 Vídeo with `no-cost-approval` until then',
    '`not-building` outside the build and its review',
    'A Nível 1 Vídeo pays no image and has no cost Gate',
    'A Short has none.',
    '(`run_in_background: true`)',
  ]);
  commandsExist(['registrar-embalagem', 'embalagem']);
});

test('the Estrategista de embalagem writes it and nothing in it is the Diretor\'s: no title, summary, keyword, phrase or scene, and no changed word', () => {
  sayings(duringTheBuild, [
    'You write none of it: no title, no summary, no keyword, no phrase and no scene is yours',
    'you never change a word of what the Estrategista de embalagem wrote',
    'Send each refusal back to the Estrategista with its reason word for word',
    'you never fix it in its place',
  ]);
  assert.equal(edicao.includes('You write the three title variants'), false);
  sayings(estrategista, [
    'three different titles of at most 100 characters each',
    'The Aposta\'s `frase` and `cena` are the entry of one thumbnail',
    'nothing in your packaging states a fact, a number, a name, a date, a cause, a result or an urgency that is not in the script and in a claim of the Dossiê',
    'The Diretor registers your JSON with the studio\'s `registrar-embalagem` command',
    'He registers your packaging without changing a word of it',
    'exactly as many entries as the studio asks',
    'A title of the Aposta that the script or the Dossiê does not support is replaced by another idea of the same promise',
    'Never leave a thumbnail out because its item is not found yet',
  ]);
});

test('the titles, the description, the keywords and the phrases say only what the script and its Dossiê support, and the Revisor de plataforma, not the Estrategista, checks it', () => {
  sayings(duringTheBuild, [
    'The **Revisor de plataforma** (the `revisor-de-plataforma` agent) judges the registered packaging in its packaging mode, before anything is drawn for it',
    '`afirmacao-fora-do-roteiro`',
    '`promessa-nao-cumprida`',
    '`metadado-enganoso`',
    'taste never rejects',
    'The Estrategista never judges its own work',
    'internal loop of **at most three turns**',
    'After three rejections in a row the loop stops and her one question waits for the next message she reads',
  ]);
  sayings(revisor, [
    '`<embalagem>`',
    '## The packaging, before it is used',
    '`afirmacao-fora-do-roteiro`',
    '`promessa-nao-cumprida`',
    '`metadado-enganoso`',
    '**Taste never rejects.**',
    'that the script does not say or that no claim of the Dossiê supports',
  ]);
  sayings(estrategista, ['The Revisor de plataforma, never you, judges that.']);
});

test('the sheet is generated last, from the packaging and the thumbnails made during the build, and the Diretor writes none of its words', () => {
  sayings(sheet, [
    'The sheet, generated last',
    'are the packaging the Estrategista wrote and `registrar-embalagem` recorded: you write none of them',
    'Once the thumbnails and the packaging are final',
    'folha-de-publicacao "." "<projeto>" "<nome do vídeo>"` with no request',
    '`no-embalagem`',
    '`packaging-differs`',
    'the change goes to the Estrategista and through `registrar-embalagem`, never into the sheet',
  ]);
  sayings(atTheEntrega, [
    'and its titles, keywords and thumbnails were made while it was built',
    'The sheet is generated last, because it reads what the build settles',
    '`stale-folha`',
    '`packaging-changed`',
  ]);
  commandsExist(['folha-de-publicacao']);
});

test('a version she sends back keeps the thumbnails already approved and paid, and the skill says when they are made again', () => {
  sayings(keptThumbnails, [
    '`pedir-mudancas` and `Ajustes` build a new version of the edit, never a new packaging',
    'every thumbnail made stay, and so do the images already paid, while the Aposta stands',
    'A thumbnail is made again only when `embalagem` says `refazer` for it',
    'when its entry changed (its layout, its phrase or its scene)',
    'only the Estrategista changes an entry',
    'A note of hers that changes a fact the Dossiê holds goes the same way',
    'the others are not paid again',
  ]);
  sayings(atTheEntrega, [
    'The Estrategista reads the packaging again.',
    'changes only what no longer holds',
    '`mudou`',
    '`nada mudou`',
    'only those are made again below, so the images already paid are kept',
  ]);
  sayings(estrategista, [
    '## At the Entrega: the packaging read again',
    'a thumbnail is never changed to improve it: the images already paid are kept while the Aposta stands',
    '`refazer`',
  ]);
});

test('a thumbnail the Guardião da marca refuses follows today\'s loop of three rounds and one question, in the background, and holds the build up in nothing', () => {
  sayings(duringTheBuild, [
    '**The Guardião da marca judges them** as step 5, item 6 says, as soon as they are placed',
    'A thumbnail it refuses follows today\'s loop, in the background',
    'at most three rounds are made',
    'It never holds the build up: the Motion designer\'s work, the versions and her review go on',
    'the question after three rejections waits for the next message she reads',
    'between renders',
    'never stop a render for it',
    'The stills, the preview, the parts and her review never wait for a thumbnail, and every thumbnail is placed before `entregar`',
  ]);
  sayings(atTheEntrega, [
    'with the Artista generativo (the art), the Estrategista de embalagem (a phrase, a layout or a scene) and the Diretor (the placement) as Autores: at most three rounds, and after three rejections you ask her one question with two options',
    'It runs during the build, as step 1 says, and never holds it up.',
  ]);
});

test('the Artista generativo only draws the scene it receives, and never invents, changes or adds one', () => {
  sayings(artista, [
    'The Diretor hands you each thumbnail as its `numero`, its `cena`',
    'You draw those scenes and no other: you never invent a scene, change one, add a thumbnail or choose a layout',
    'stop before anything is paid, report that thumbnail and why, and the Diretor takes it back to the Estrategista',
    'the ones the studio already holds (`feita`) are not yours to draw again',
  ]);
  assert.equal(artista.includes('Plan the variants'), false);
  assert.equal(artista.includes('When the Diretor gives you the Aposta\'s `cena`'), false);
  sayings(atTheEntrega, ['it only draws the scene it receives and never invents one']);
});

test('the Entrega still refuses what it refused before: the same reasons are named in the edicao skill, and the new ones only name the packaging', () => {
  sayings(atTheEntrega, [
    '`no-folha`',
    '`shorts-not-ready`',
    '`collage-missing`',
    '`thumbnail-layout-unrecorded`',
    '`thumbnail-layouts-repeated`',
    '`missing-source`',
    '`missing-credit`',
    '`thumbnails-missing`',
    '`narracao-not-locked`',
  ]);
});

test('the edicao skill says what a standalone vertical Vídeo is, and that it has no packaging sheet, no thumbnails and no Shorts', () => {
  const standalone = between(edicao, '   **A standalone vertical Vídeo has no packaging and no Shorts.**', '   1. **Write it.**');
  const shorts = between(edicao, '   **The Shorts\' scripts are written and judged while the three go on', '   **The archive search.**');
  sayings(standalone, [
    'no `videoLongo` in `estado` whose Kit (its own `kit.json`, or the Projeto\'s when it has none) lists no `16:9` in `entregaveis.formatos`',
    'skip the packaging (the items below), the Shorts\' scripts and "Before the preview", which starts the thumbnails and the Shorts, at the Entrega skip item 6',
    'never ask her about a YouTube test (step 8, item 5)',
    'Look at the shape of its first version before her review',
  ]);
  sayings(shorts, ['a standalone vertical Vídeo has no Shorts']);
  sayings(atTheEntrega, ['it has no packaging sheet, no thumbnails and no Shorts, `entregar` asks for none of them']);
});

test('the README, the glossary, the developer guide and ADR 0023 say who writes the packaging, when, and that the sheet comes last', () => {
  const readme = shipped('README.md');
  const glossary = shipped('CONTEXT.md');
  const guide = shipped('docs', 'developer-guide.md');
  const adr = shipped('docs', 'adr', '0023-the-aposta-is-the-packaging-a-topic-goes-out-with.md');
  sayings(readme, [
    '- **Embalagem durante a construção.**',
    'depois do Gate de custo',
    '`registrar-embalagem`',
    '`packaging-differs`',
    'a **Folha de publicação** é gerada por último',
    'o Diretor só registra o que ele escreveu',
  ]);
  const estrategista = glossary.split('**Estrategista de embalagem**:\n')[1]?.split('\n\n')[0] ?? '';
  sayings(estrategista, ['While the long Vídeo is built, once the cost Gate has passed, it also writes the packaging', 'The Diretor writes no title and the Artista generativo invents no scene']);
  sayings(glossary.split('**Folha de publicação**:\n')[1]?.split('\n\n')[0] ?? '', ['generated last because it reads what the build settles', 'the packaging the Estrategista de embalagem wrote during the build']);
  sayings(guide, ['`registrar-embalagem "<projeto>" "<vídeo>"', '`embalagem "<projeto>" "<vídeo>"`', '`no-embalagem`', '`packaging-differs`', '`packaging-changed`']);
  sayings(adr, ['The rest of the packaging is made while the long Vídeo is built, by the same persona', 'Images already paid are kept while the Aposta stands']);
});

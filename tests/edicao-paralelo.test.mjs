import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { between, narradoBuild } from './support/edicao-skill.mjs';
import {
  PROJETO, VIDEO, planoNarrado, videoPlanejando, writePlano,
} from './support/construcao.mjs';
import { cleanup, run } from './support/narrado.mjs';

after(cleanup);

const START = '1. **Start the archive search, the AI images and the audio mix together';
const starting = between(narradoBuild, START, '   **The archive search.**');
const mixItem = between(narradoBuild, '2. **Mix the audio, once.**', '3. **The Motion designer');
const motionItem = between(narradoBuild, '3. **The Motion designer', '4. **The Críticos');
const positionOf = (text) => narradoBuild.indexOf(text);
const BEFORE_THE_PREVIEW = '   **Before the preview, in the turn the three are in: the thumbnails and the Shorts start';
const PREVIEW = '   **The preview of the first minute comes before the parts';
const beforeThePreview = between(narradoBuild, BEFORE_THE_PREVIEW, PREVIEW);

const lane = (name) => {
  const start = starting.indexOf(`   - **${name}**`);
  assert.notEqual(start, -1, `the build step has no part "${name}"`);
  const next = starting.slice(start + 1).search(/\n {3}(?:- \*\*|\*\*)/);
  return next === -1 ? starting.slice(start) : starting.slice(start, start + 1 + next);
};

test('the build step starts the archive search, the AI images and the audio mix together, in one turn, each in the background', () => {
  assert.ok(starting.includes('in one turn'), 'the three are not started in one turn');
  assert.ok(starting.includes('without waiting for one to finish before the next'), 'a part waits for another to finish');
  assert.ok(lane('The archive search').includes('`pesquisador-de-arquivo` agent'), 'the search never names its persona');
  assert.ok(lane('The AI images').includes('`artista-generativo` agent'), 'the images never name their persona');
  assert.ok(lane('The AI images').includes('`run_in_background: true`'), 'the Artista generativo is not started in the background');
  assert.ok(lane('The audio mix').includes('`mixar-audio`'), 'the mix never names its command');
  assert.ok(lane('The audio mix').includes('`run_in_background: true`'), 'the mix is not started in the background');
});

test('no archive search starts before the Plano is approved and no image is generated before the cost Gate', () => {
  const approvals = starting.slice(0, starting.indexOf('   - **The archive search**'));
  for (const token of ['`Construção`', '`aprovado`', '`custoAprovadoEm`', '`aprovar-custo`', "No archive search starts before the Plano's approval", 'no image is generated before the cost Gate', '`no-cost-approval`', '`awaiting-approval`']) {
    assert.ok(approvals.includes(token), `the approvals before the three start never say ${token}`);
  }
  assert.ok(starting.indexOf('Start none of them earlier') < starting.indexOf('   - **The archive search**'), 'the parts are listed before the approvals they wait for');
});

test('each part writes files of its own and only the Diretor writes the Plano, one command at a time', () => {
  const rule = between(starting, '**Each part writes files of its own', '**When one of the three');
  for (const token of ['`ativos/`', '`gerados/`', '`construcao/`', '`plano.json`', 'Registro de licenças', '`receber-lista-de-arquivo`', '`receber-imagens-geradas`', 'one command at a time', 'never two in the same message', 'in either order leave the same Plano']) {
    assert.ok(rule.includes(token), `the rule of who writes what never says ${token}`);
  }
});

test('the skill says what to do when one of the three fails or stops, and keeps the other two', () => {
  const failure = starting.slice(starting.indexOf('**When one of the three'));
  for (const token of ['keep going', 'only the one that failed is done again', '`over-limit`', '`receber-imagens-geradas`', 'missing shots only', 'only the mix again', 'ranges already concluded', 'A change to the Plano during the build']) {
    assert.ok(failure.includes(token), `the failure rule never says ${token}`);
  }
});

test('a Vídeo with no archive shots, no AI shots or no music skips that part and goes on with the others', () => {
  assert.ok(lane('The archive search').includes('No `arquivo` shot, no search'), 'a Vídeo with no archive shot still searches');
  assert.ok(lane('The AI images').includes('No `ia` shot, no Artista'), 'a Vídeo with no AI shot still calls the Artista');
  assert.ok(lane('The AI images').includes('nothing is paid'), 'a Vídeo with no AI shot is still charged');
  assert.ok(lane('The audio mix').includes('Narração alone'), 'a Vídeo with no music has no mix');
  assert.ok(starting.includes('A part the Vídeo does not need is skipped'), 'skipping a part is not said once for all');
});

test('the Diretor ends the turn at once with the search\'s message and keeps answering her while the three work', () => {
  assert.ok(starting.includes('`mensagemParaEla`'), 'the message of the start is not the one that ends the turn');
  assert.ok(starting.includes('answer her as always'), 'the three lock the conversation');
  assert.ok(starting.includes('never stop one of the three to answer her'), 'a question of hers stops the work');
});

test('the Motion designer starts only when all three are in, and each part that was skipped counts as in', () => {
  assert.ok(motionItem.includes('only when all three are in'), 'the Motion designer does not wait for the three');
  for (const token of ['`receber-lista-de-arquivo`', '`receber-imagens-geradas`', '`mixed: true`', 'skipped']) {
    assert.ok(motionItem.includes(token), `the Motion designer's condition never says ${token}`);
  }
  assert.ok(positionOf(START) < positionOf('2. **Mix the audio, once.**') && positionOf('2. **Mix the audio, once.**') < positionOf('3. **The Motion designer'), 'the items are out of order');
  assert.ok(mixItem.includes('started with item 1'), 'the mix is not said to start with the other two');
});

test('the thumbnails and the Shorts start in the turn the three are in, after the Motion designer is named and before the preview', () => {
  assert.ok(positionOf('3. **The Motion designer') < positionOf(BEFORE_THE_PREVIEW), 'the turn of the thumbnails and the Shorts comes before the three are in');
  assert.ok(positionOf(BEFORE_THE_PREVIEW) < positionOf(PREVIEW), 'the thumbnails and the Shorts wait for the preview');
  for (const token of ['in the turn in which the last of the three answered', 'before the first call of the preview', '`miniatura`', 'never while a render runs', '`novo-curto`', '`registrar-veredito`', 'none of this holds the preview or the Motion designer up']) {
    assert.ok(beforeThePreview.toLowerCase().includes(token.toLowerCase()), `the turn of the thumbnails and the Shorts never says ${token}`);
  }
});

test('the Críticos of a Short are asked while the preview is judged, the two script Críticos in the background and the viewer in the preview\'s message', () => {
  for (const token of ['`verificador-de-fatos`', '`critico-de-roteiro`', '`run_in_background: true`', '`judge_as_viewer`', 'in the same message as the preview']) {
    assert.ok(beforeThePreview.includes(token), `the Critics of a Short never say ${token}`);
  }
  const askViewer = between(narradoBuild, '   4. **Ask the Crítico do espectador.**', '   5. **Show her the preview and go on.**');
  assert.ok(askViewer.includes("In one message with the Shorts' `judge_as_viewer` calls"), 'the preview is judged alone');
});

test('the Shorts are counted and made from the turn of item 1, beside the three, and the missing ones are written when their files are recorded', () => {
  const shorts = between(narradoBuild, "   **The Shorts' scripts are written and judged while the three go on", '   **The archive search.**');
  for (const token of ['has three Shorts', '`curtosFaltando`', '`videoLongo`', '`Arquivado`', 'make that many', 'The length of the long Vídeo never lowers the number', 'It starts in the turn of item 1, beside the other three', 'every Short whose scenes already have their files', 'in the turn that records their files', '`cenas-without-file`']) {
    assert.ok(shorts.includes(token), `the Shorts paragraph never says ${token}`);
  }
  assert.ok(positionOf(START) < positionOf("**The Shorts' scripts are written and judged while the three go on"), 'the Shorts come before the turn of item 1');
});

test('a thumbnail or a Short that waited for a file or for the packaging is made in the turn that records it, between renders, and never left for the Entrega', () => {
  for (const token of ['in the turn that records what it waited for', 'whose packaging is not registered yet', 'between renders', 'never left for the Entrega']) {
    assert.ok(beforeThePreview.includes(token), `the thumbnails and the Shorts that wait never say ${token}`);
  }
});

test('the call the skill documents for the generated images, with its arguments in the documented order, records them in the Plano', () => {
  const line = narradoBuild.split('\n').find((candidate) => candidate.includes('estudio.mjs" receber-imagens-geradas '));
  assert.ok(line, 'the skill documents no call of receber-imagens-geradas');
  const documented = [...line.slice(line.indexOf('receber-imagens-geradas') + 'receber-imagens-geradas'.length).matchAll(/"([^"]*)"|'([^']*)'/g)].map((match) => match[1] ?? match[2]);
  assert.equal(documented.length, 4, `the documented call has ${documented.length} arguments, the command takes 4`);

  const prepared = videoPlanejando();
  writePlano(prepared.video, { ...planoNarrado(prepared), aprovadoEm: '2026-11-30T12:00:00.000Z', quadrosAprovadosEm: '2026-11-30T12:00:00.000Z' });
  fs.mkdirSync(path.join(prepared.video, 'gerados'), { recursive: true });
  fs.writeFileSync(path.join(prepared.video, 'gerados', '05_porto.jpg'), 'an image');
  const values = { '.': prepared.dir, '<projeto>': PROJETO, '<nome do vídeo>': VIDEO };
  const argumentsOfTheCall = documented.map((argument) => (argument.startsWith('{') ? JSON.stringify({ 5: 'gerados/05_porto.jpg' }) : values[argument]));
  assert.ok(argumentsOfTheCall.every((argument) => argument !== undefined), `the documented call names an argument this test cannot fill: ${documented.join(' | ')}`);

  const { code, out } = run('receber-imagens-geradas', ...argumentsOfTheCall);

  assert.equal(code, 0, JSON.stringify(out));
  assert.equal(out.received, true, JSON.stringify(out));
  assert.deepEqual(out.escritas, [{ cena: 5, ativo: 'gerados/05_porto.jpg' }]);
});

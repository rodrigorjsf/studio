import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROJETO, VIDEO, changePlano, inVideo, planoNarrado, planoOf, videoPlanejando, writePlano,
} from './support/construcao.mjs';
import { cleanup, run } from './support/narrado.mjs';
import {
  fakeMutedPreview, joinPreview, planFullRender, planPreview, previewApproved, previewMade, previewRejected, videoStateOf,
} from './support/previa.mjs';
import { pluginText } from './support/shipped.mjs';
import { needsFfmpeg } from './support/tools.mjs';

after(cleanup);

const APPROVED_AT = '2026-11-30T12:00:00.000Z';
const NEW_IMAGE = 'gerados/nova.jpg';
const IMAGE_USD = 0.04;
const costOf = (imagens) => JSON.stringify({ custoEstimado: { voz: 0, imagens, clipes: 0, revisao: 0 } });

const register = (dir, record) => assert.equal(run('registrar-video', dir, PROJETO, VIDEO, JSON.stringify(record)).out.recorded, true);
const planoCheck = (dir) => run('plano', dir, PROJETO, VIDEO).out;
const pay = (dir, arquivo = NEW_IMAGE, usd = IMAGE_USD) => run('gastar-custo', dir, PROJETO, VIDEO, JSON.stringify({
  categoria: 'imagem', servico: 'gemini-nano-banana-2.1', arquivo, usd,
})).out;

function videoInBuild({ nivel = 1 } = {}) {
  const prepared = videoPlanejando();
  writePlano(prepared.video, {
    ...planoNarrado(prepared), creditosEstimados: nivel === 2 ? 0 : null, aprovadoEm: APPROVED_AT, quadrosAprovadosEm: APPROVED_AT,
  });
  register(prepared.dir, { nivel, status: 'Construção' });
  return prepared;
}

const shotOf = (fixture, tipo) => planoOf(fixture).cenas.findIndex((cena) => cena.tipo === tipo) + 1;

// What the skill says to keep of the shot, and nothing else of it: the fields of its old type go.
const replaceShot = (fixture, cena, picture) => changePlano(fixture, ({ cenas }) => {
  const { inicio, fim, gatilho } = cenas[cena - 1];
  cenas[cena - 1] = { inicio, fim, gatilho, ...picture };
});

const recordOf = ({ video }) => fs.readFileSync(path.join(video, 'video.md'), 'utf8');

function draw(fixture, cena, bytes = 'a imagem nova') {
  fs.mkdirSync(path.join(fixture.video, 'gerados'), { recursive: true });
  fs.writeFileSync(inVideo(fixture.video, NEW_IMAGE), bytes);
  return run('receber-imagens-geradas', fixture.dir, PROJETO, VIDEO, JSON.stringify({ [cena]: NEW_IMAGE })).out;
}

const IA = { tipo: 'ia', visual: 'o porto em 79, com barcos a remo', semRegistro: 'nenhuma fotografia livre foi encontrada' };
const CARD = { tipo: 'cartao', visual: 'cartão com o lugar', texto: 'Pompeia, 79 d.C.' };

const skill = pluginText('skills', 'edicao', 'SKILL.md');
const ANCHOR = '(#a-change-to-the-plano-during-the-build)';
const change = skill.split('### A change to the Plano during the build\n')[1].split('\n## ')[0];

function withAutonomia(dir, autonomia) {
  const perfil = path.join(dir, 'perfil.md');
  fs.writeFileSync(perfil, fs.readFileSync(perfil, 'utf8').replace('autonomia: média', `autonomia: ${autonomia}`));
}

test('once the build starts the Plano is never approved again, not even with the Status moved back', () => {
  const { dir } = videoInBuild();
  assert.equal(run('aprovar-plano', dir, PROJETO, VIDEO, 'plano').out.reason, 'not-planejamento');
  register(dir, { status: 'Planejamento' });
  assert.equal(run('aprovar-plano', dir, PROJETO, VIDEO, 'plano').out.reason, 'already-approved');
});

test('a card she asks to see as an AI image is changed in a Vídeo that had none, with the cost as its only approval and no Gate open', () => {
  const fixture = videoInBuild();
  const { dir } = fixture;
  const card = shotOf(fixture, 'cartao');
  const others = planoOf(fixture).cenas.toSpliced(card - 1, 1);
  replaceShot(fixture, card, IA);
  assert.equal(planoCheck(dir).pronto.plano, true);
  assert.equal(pay(dir).reason, 'not-nivel-2');

  register(dir, { nivel: 2 });
  changePlano(fixture, (plano) => { plano.creditosEstimados = 0; });
  assert.equal(planoCheck(dir).pronto.plano, true);
  assert.equal(pay(dir).reason, 'no-cost-approval');
  assert.equal(run('aprovar-custo', dir, PROJETO, VIDEO, costOf(IMAGE_USD)).out.approved, true);
  assert.equal(pay(dir).authorized, true);
  assert.equal(draw(fixture, card).received, true);

  const { cenas, aprovadoEm } = planoOf(fixture);
  assert.equal(aprovadoEm, APPROVED_AT);
  assert.equal(cenas[card - 1].ativo, NEW_IMAGE);
  assert.deepEqual(cenas.toSpliced(card - 1, 1), others);
  assert.equal(recordOf(fixture).includes('gate: aberto'), false);
});

test('under alta the Diretor records the change and its cost himself, and both are listed among what he decided', () => {
  const fixture = videoInBuild({ nivel: 2 });
  const { dir } = fixture;
  assert.equal(run('editar-kit', dir, PROJETO, JSON.stringify({ canal: { custo: { porVideo: 4, porMes: 32 } } })).out.edited, true);
  assert.equal(run('atualizar-kit-video', dir, PROJETO, VIDEO).out.updated, true);
  withAutonomia(dir, 'alta');
  const decided = (gate, extra = {}) => run('aprovar-automatico', dir, PROJETO, VIDEO, gate, JSON.stringify({ decisao: 'Troquei o cartão da cena 7 por uma imagem.', ...extra })).out;
  assert.equal(decided('plano').reason, 'not-planejamento');
  assert.equal(decided('decisao').approved, true);

  const card = shotOf(fixture, 'cartao');
  replaceShot(fixture, card, IA);
  assert.equal(planoCheck(dir).pronto.plano, true);
  const cost = decided('custo', JSON.parse(costOf(IMAGE_USD)));
  assert.equal(cost.approved, true, JSON.stringify(cost));
  assert.equal(pay(dir).authorized, true);
  assert.equal(draw(fixture, card).received, true);
  const { aprovacoesAutomaticas } = videoStateOf(dir);
  assert.deepEqual(aprovacoesAutomaticas.map(({ gate }) => gate), ['decisao', 'custo']);
});

test('a new image is paid within the cost already approved, and the images past its limit become cards with the Gate closed and nothing approved again', () => {
  const fixture = videoInBuild({ nivel: 2 });
  const { dir } = fixture;
  assert.equal(run('aprovar-custo', dir, PROJETO, VIDEO, costOf(IMAGE_USD)).out.approved, true);
  const card = shotOf(fixture, 'cartao');
  replaceShot(fixture, card, IA);
  assert.equal(pay(dir).authorized, true);
  assert.equal(draw(fixture, card).received, true);

  assert.equal(pay(dir, 'gerados/outra.jpg').reason, 'over-limit');
  assert.match(recordOf(fixture), /^gate: aberto$/m);
  planoOf(fixture).cenas.forEach((cena, index) => {
    if (cena.tipo === 'ia' && !cena.ativo) replaceShot(fixture, index + 1, CARD);
  });
  register(dir, { gate: null });
  assert.equal(planoCheck(dir).pronto.plano, true);
  assert.deepEqual(planoOf(fixture).cenas.filter(({ tipo, ativo }) => tipo === 'ia' && !ativo), []);
  assert.doesNotMatch(recordOf(fixture), /^gate: aberto$/m);
  assert.equal(pay(dir, 'gerados/outra.jpg').reason, 'awaiting-approval');
});

test('a preview rejected for its picture goes on with another one: the shot waits for its file and the new first minute is judged again', needsFfmpeg, () => {
  const fixture = previewMade();
  const { dir } = fixture;
  assert.equal(previewRejected(dir).proximo, 'corrigir');
  assert.equal(planFullRender(dir).reason, 'verdict-rejected');

  replaceShot(fixture, 2, IA);
  const waiting = planPreview(dir);
  assert.deepEqual([waiting.reason, waiting.cenas], ['missing-assets', [{ cena: 2, tipo: 'ia', ativo: null }]]);
  assert.equal(draw(fixture, 2, fs.readFileSync(inVideo(fixture.video, 'ativos/azul.png'))).received, true);
  assert.equal(planFullRender(dir).reason, 'verdict-outdated');

  const planned = planPreview(dir);
  assert.deepEqual([planned.needed, planned.mudou], [true, ['cenas']]);
  fakeMutedPreview(fixture, planned);
  assert.equal(joinPreview(dir).joined, true);
  assert.equal(previewApproved(dir).proximo, 'aprovar');
  assert.equal(planFullRender(dir).planned, true);

  register(dir, { status: 'Aprovado' });
  assert.equal(planFullRender(dir).reason, 'not-building');
});

test('a shot that keeps the file of its old picture is refused by no command, so the skill says to take it out', needsFfmpeg, () => {
  const fixture = previewMade();
  changePlano(fixture, ({ cenas }) => Object.assign(cenas[0], IA));
  assert.equal(planoCheck(fixture.dir).pronto.plano, true);
  assert.equal(planPreview(fixture.dir).planned, true);
  assert.match(change, /Take out every field of the old picture, `ativo` above all/);
});

test('no instruction of the build sends a change of a shot back to an approval of the Plano', () => {
  for (const file of [['skills', 'edicao', 'SKILL.md'], ['agents', 'motion-designer.md'], ['skills', 'plano', 'SKILL.md']]) {
    assert.doesNotMatch(pluginText(...file), /Plano change she approves/, file.join('/'));
  }
  const pointing = skill.split('\n').filter((line) => line.includes(ANCHOR));
  for (const place of ['The Artista generativo that stops', 'Gemini\'s limits', 'Write the card texts', 'List every card', 'Ask the Crítico do espectador', 'Show her the preview', '`pedir-mudancas`']) {
    assert.ok(pointing.some((line) => line.includes(place)), `"${place}" never points to the change of a shot during the build`);
  }
});

test('the change during the build names who decides, the commands and what is drawn again', () => {
  for (const token of ['`not-planejamento`', '`already-approved`', '`aprovar-automatico`', '`decisao`', '"perguntas"', '`inicio`, `fim` and `gatilho`', '`semRegistro`', '`pronto.plano`', '`custoAprovadoEm`', '`creditosEstimados` `0`', '`receber-imagens-geradas`', '`receber-lista-de-arquivo`', 'When a picture a Short shows is replaced']) {
    assert.ok(change.includes(token), `the change during the build never says ${token}`);
  }
});

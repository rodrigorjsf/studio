import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROJETO, VIDEO, changePlano, inVideo, planoNarrado, planoOf, videoPlanejando, writePlano,
} from './support/construcao.mjs';
import { between, edicao } from './support/edicao-skill.mjs';
import { PLAIN_PACKAGING, register as registerPackaging } from './support/embalagem.mjs';
import { cleanup, run } from './support/narrado.mjs';
import {
  fakeMutedPreview, joinPreview, planFullRender, planPreview, previewApproved, previewMade, previewRejected, videoStateOf,
} from './support/previa.mjs';
import { pluginText } from './support/shipped.mjs';
import { needsFfmpeg } from './support/tools.mjs';

after(cleanup);

const APPROVED_AT = '2026-11-30T12:00:00.000Z';
const NEW_IMAGE = 'gerados/nova.jpg';
const OTHER_IMAGE = 'gerados/outra.jpg';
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

const HEADING = '### A change to the Plano during the build';
const POINTER = '(#a-change-to-the-plano-during-the-build)';
const changeSection = () => {
  assert.ok(edicao.includes(`${HEADING}\n`), `the edicao skill has no section "${HEADING}"`);
  return between(edicao, `${HEADING}\n`, '\n## 2. A version is built');
};

function withAutonomia(dir, autonomia) {
  const perfil = path.join(dir, 'perfil.md');
  fs.writeFileSync(perfil, fs.readFileSync(perfil, 'utf8').replace('autonomia: média', `autonomia: ${autonomia}`));
}

function withCeiling(dir, custo) {
  assert.equal(run('editar-kit', dir, PROJETO, JSON.stringify({ canal: { custo } })).out.edited, true);
  assert.equal(run('atualizar-kit-video', dir, PROJETO, VIDEO).out.updated, true);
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
  withCeiling(dir, { porVideo: 4, porMes: 32 });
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

test('images past the limit become cards with the Gate closed, and a new image after that waits for a new total of the cost', () => {
  const fixture = videoInBuild({ nivel: 2 });
  const { dir } = fixture;
  assert.equal(run('aprovar-custo', dir, PROJETO, VIDEO, costOf(IMAGE_USD)).out.approved, true);
  const card = shotOf(fixture, 'cartao');
  replaceShot(fixture, card, IA);
  assert.equal(pay(dir).authorized, true);
  assert.equal(draw(fixture, card).received, true);

  assert.equal(pay(dir, OTHER_IMAGE).reason, 'over-limit');
  assert.equal(videoStateOf(dir).waitingForCriadora, true);
  planoOf(fixture).cenas.forEach((cena, index) => {
    if (cena.tipo === 'ia' && !cena.ativo) replaceShot(fixture, index + 1, CARD);
  });
  register(dir, { gate: null });
  assert.equal(planoCheck(dir).pronto.plano, true);
  assert.deepEqual(planoOf(fixture).cenas.filter(({ tipo, ativo }) => tipo === 'ia' && !ativo), []);

  assert.match(recordOf(fixture), /^custoParadoEm: /m);
  assert.equal(pay(dir, OTHER_IMAGE).reason, 'awaiting-approval');
  assert.equal(run('aprovar-creditos', dir, PROJETO, VIDEO, JSON.stringify({ saldo: 100, creditosEstimados: 0 })).out.approved, true);
  assert.equal(pay(dir, OTHER_IMAGE).reason, 'awaiting-approval');
  assert.equal(run('aprovar-custo', dir, PROJETO, VIDEO, costOf(2 * IMAGE_USD)).out.approved, true);
  assert.equal(pay(dir, OTHER_IMAGE).authorized, true);
});

test('a cost the Kit does not let the Diretor approve goes to her, and her no puts the Vídeo back as it was', () => {
  const fixture = videoInBuild();
  const { dir } = fixture;
  withAutonomia(dir, 'alta');
  const approveCost = () => run('aprovar-automatico', dir, PROJETO, VIDEO, 'custo', JSON.stringify({ decisao: 'Uma imagem no lugar do cartão.', ...JSON.parse(costOf(IMAGE_USD)) })).out;
  register(dir, { nivel: 2 });
  changePlano(fixture, (plano) => { plano.creditosEstimados = 0; });
  assert.equal(approveCost().reason, 'no-ceiling');
  withCeiling(dir, { porVideo: IMAGE_USD / 2, porMes: 32 });
  assert.equal(approveCost().reason, 'over-budget');
  assert.equal(run('aprovar-custo', dir, PROJETO, VIDEO, costOf(IMAGE_USD)).out.reason, 'over-budget');
  assert.equal(videoStateOf(dir).waitingForCriadora, false);
  register(dir, { gate: 'aberto' });
  assert.equal(videoStateOf(dir).waitingForCriadora, true);

  register(dir, { gate: null });
  assert.equal(registerPackaging(dir, PLAIN_PACKAGING).reason, 'no-cost-approval');
  register(dir, { nivel: 1 });
  assert.equal(registerPackaging(dir, PLAIN_PACKAGING).registered, true);
});

test('a Gate opened by hand for the question stays open after the cost is approved, until the Diretor closes it', () => {
  const { dir } = videoInBuild({ nivel: 2 });
  register(dir, { gate: 'aberto' });
  assert.equal(run('aprovar-custo', dir, PROJETO, VIDEO, costOf(IMAGE_USD)).out.approved, true);
  assert.equal(pay(dir).reason, 'awaiting-approval');
  register(dir, { gate: null });
  assert.equal(pay(dir).authorized, true);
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

test('an AI shot that keeps the photo of its old picture is planned with it, so the skill says to take it out', needsFfmpeg, () => {
  const fixture = previewMade();
  changePlano(fixture, ({ cenas }) => Object.assign(cenas[0], IA));
  assert.equal(planoCheck(fixture.dir).pronto.plano, true);
  assert.equal(planPreview(fixture.dir).planned, true);
  assert.match(changeSection(), /Take out every field of the old picture, `ativo` above all/);
});

const PLACES = [
  'waiting for her with no escalation', 'The Artista generativo that stops', "Gemini's limits", 'Write the card texts', 'List every card',
  'Ask the Crítico do espectador', 'Show her the preview', '**`escalar`**: the third turn in a row was rejected, so the loop stops; the Vídeo now waits', '`pedir-mudancas` → **Ajustes**',
];

test('every place of the build that can need another picture points to the one route', () => {
  const pointing = edicao.split('\n').filter((line) => line.includes(POINTER));
  for (const place of PLACES) {
    assert.ok(pointing.some((line) => line.includes(place)), `"${place}" never points to the change of a shot during the build`);
  }
  for (const file of [['skills', 'plano', 'SKILL.md'], ['skills', 'estudio', 'references', 'autonomia.md']]) {
    assert.ok(pluginText(...file).includes('"A change to the Plano during the build"'), `${file.join('/')} never names the route`);
  }
});

test('no line of the build gives a change of a shot to her approval of the Plano', () => {
  for (const file of [['skills', 'edicao', 'SKILL.md'], ['agents', 'motion-designer.md'], ['skills', 'plano', 'SKILL.md']]) {
    assert.doesNotMatch(pluginText(...file), /change (?:of|to) the Plano she approves|Plano change she approves/, file.join('/'));
  }
});

test('the route names who decides, the refusals of the cost and what follows each, and what is drawn again', () => {
  const change = changeSection();
  for (const token of [
    '`not-planejamento`', '`already-approved`', '`aprovar-automatico`', '`decisao`', '{"somar": {"perguntas": 1}}', '{"gate": "aberto"}', '{"gate": null}',
    '`inicio`, `fim` and `gatilho`', '`semRegistro`', '`pronto.plano`', '`custoAprovadoEm`', '`custoParadoEm`', '`creditosEstimados` `0`',
    '`over-limit`', '`awaiting-approval`', '`over-video-ceiling`', '`over-monthly-ceiling`', '`no-ceiling`', '`over-budget`', 'never `aprovar-creditos`', '`nivel` back to 1',
    '`receber-imagens-geradas`', '`receber-lista-de-arquivo`', '`record-differs`', '`construcao/enquadramento.json`', 'When a picture a Short shows is replaced',
  ]) {
    assert.ok(change.includes(token), `the change during the build never says ${token}`);
  }
});

test('her review offers a Narrado Vídeo no small fixes, since its approved render is copied and never made again', () => {
  const question = edicao.split('\n').find((line) => line.startsWith('2. **Ask one question**') && line.includes('pedir mudanças'));
  assert.match(question, /offer only \*\*aprovar\*\* and \*\*pedir mudanças\*\*/);
  assert.match(pluginText('agents', 'finalizador.md'), /A Narrado Vídeo\*\* is never rendered again for the Entrega/);
});

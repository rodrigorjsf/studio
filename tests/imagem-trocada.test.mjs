import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PHOTO_ENTRY } from './support/archive-search.mjs';
import {
  PROJETO, VIDEO, planoNarrado, videoPlanejando, writePlano,
} from './support/construcao.mjs';
import {
  FROM, SHORT, TO, curtoEmConstrucao, folderOf, novoCurto, readJsonFile, stretchOf,
} from './support/curto.mjs';
import { curtoAprovado, custoDasImagens, gastarImagem } from './support/curto-espectador.mjs';
import { cleanup, projetoDir, run } from './support/narrado.mjs';

after(cleanup);

const APPROVED_AT = '2026-11-30T12:00:00.000Z';
const NEW_PHOTO = 'ativos/nova.jpg';
const NEW_IMAGE = 'gerados/nova.jpg';
const UNSEEN_ASSETS = { 'verde.png': 'unseen', 'azul.png': 'unseen' };

const planoOf = (video) => readJsonFile(path.join(video, 'plano.json'));
const shotsOf = (video, tipo) => planoOf(video).cenas.flatMap((cena, index) => (cena.tipo === tipo ? [index + 1] : []));
const planoCheck = (dir, name) => run('plano', dir, PROJETO, name).out;

function writeInto(video, file, content = `conteúdo de ${file}`) {
  fs.mkdirSync(path.dirname(path.join(video, file)), { recursive: true });
  fs.writeFileSync(path.join(video, file), content);
}

function changeShot(video, cena, changes) {
  const plano = planoOf(video);
  Object.assign(plano.cenas[cena - 1], changes);
  writePlano(video, plano);
}

function receberFoto(dir, name, cena) {
  const lista = path.join(path.dirname(dir), 'lista.json');
  fs.writeFileSync(lista, JSON.stringify({ lista: [{ ...PHOTO_ENTRY, cena, arquivo: NEW_PHOTO }] }));
  return run('receber-lista-de-arquivo', dir, PROJETO, name, lista, '{}').out;
}

function videoInReview() {
  const prepared = videoPlanejando();
  writePlano(prepared.video, { ...planoNarrado(prepared), aprovadoEm: APPROVED_AT, quadrosAprovadosEm: APPROVED_AT });
  assert.equal(run('registrar-video', prepared.dir, PROJETO, VIDEO, JSON.stringify({ status: 'QC interno' })).out.recorded, true);
  return prepared;
}

test('in the internal review the Plano can no longer be approved, and a wrong picture is replaced without it', () => {
  const { dir, video } = videoInReview();
  assert.equal(run('aprovar-plano', dir, PROJETO, VIDEO, 'plano').out.reason, 'not-planejamento');

  const [archive] = shotsOf(video, 'arquivo');
  writeInto(video, NEW_PHOTO);
  assert.deepEqual(receberFoto(dir, VIDEO, archive).escritas.map(({ cena, ativo }) => [cena, ativo]), [[archive, NEW_PHOTO]]);

  const [drawn] = shotsOf(video, 'ia');
  changeShot(video, drawn, { visual: 'o porto em 79, com barcos a remo' });
  assert.equal(planoCheck(dir, VIDEO).pronto.plano, true);
  writeInto(video, NEW_IMAGE);
  assert.equal(run('receber-imagens-geradas', dir, PROJETO, VIDEO, JSON.stringify({ [drawn]: NEW_IMAGE })).out.received, true);
  assert.equal(planoOf(video).cenas[drawn - 1].ativo, NEW_IMAGE);

  changeShot(video, drawn, { tipo: 'cartao', texto: 'Pompeia, 79 d.C.' });
  assert.equal(planoCheck(dir, VIDEO).pronto.plano, true);
  assert.equal(planoOf(video).aprovadoEm, APPROVED_AT);
});

test('a Short takes a copy of the long Vídeo\'s new picture: the image by its command, the photo by its licence and its shot', () => {
  const { dir, video } = curtoEmConstrucao({ assets: UNSEEN_ASSETS });
  const long = folderOf(dir, VIDEO);
  const [archive] = shotsOf(video, 'arquivo');
  const [drawn] = shotsOf(video, 'ia');

  writeInto(video, NEW_IMAGE);
  assert.deepEqual(run('receber-imagens-geradas', dir, PROJETO, SHORT, JSON.stringify({ [drawn]: NEW_IMAGE })).out.escritas, [{ cena: drawn, ativo: NEW_IMAGE }]);

  for (const folder of [long, video]) writeInto(folder, NEW_PHOTO, 'a mesma foto');
  const {
    cena, status, autor, porQueServe, busca, ...facts
  } = { ...PHOTO_ENTRY, arquivo: `videos/${VIDEO}/${NEW_PHOTO}`, colocacoes: [{ video: VIDEO, onde: 'cena 1' }] };
  assert.equal(run('registrar-licenca', dir, PROJETO, JSON.stringify(facts)).out.recorded, true);
  const refused = receberFoto(dir, SHORT, archive);
  assert.deepEqual([refused.received, refused.reason], [false, 'record-differs']);

  const entry = readJsonFile(path.join(projetoDir(dir, PROJETO), 'licencas.json')).entradas.at(-1);
  const { id, hash, registradoEm, ...recorded } = entry;
  const placed = run('registrar-licenca', dir, PROJETO, JSON.stringify({ ...recorded, somenteHotlink: false, colocacoes: [{ video: SHORT, onde: `cena ${archive}` }] })).out;
  assert.deepEqual([placed.recorded, placed.updated, placed.id], [true, true, entry.id]);
  changeShot(video, archive, { ativo: NEW_PHOTO, fonte: PHOTO_ENTRY.fonte, busca: 'vesuvius 1822' });
  assert.equal(planoCheck(dir, SHORT).pronto.plano, true);
});

test('a Short that paid for no image has its redo refused until it is Nível 2 and its cost is approved with the Gate closed', () => {
  const { dir, video } = curtoEmConstrucao({ assets: UNSEEN_ASSETS });
  const register = (record) => assert.equal(run('registrar-video', dir, PROJETO, SHORT, JSON.stringify(record)).out.recorded, true);
  const refusal = () => gastarImagem(dir, NEW_IMAGE).reason;
  assert.equal(refusal(), 'not-nivel-2');
  register({ nivel: 2 });
  assert.equal(refusal(), 'no-cost-approval');

  writePlano(video, { ...planoOf(video), creditosEstimados: 0 });
  register({ gate: 'aberto' });
  assert.equal(curtoAprovado(dir).recorded, true);
  const approved = custoDasImagens(dir);
  assert.equal(approved.approved, true, JSON.stringify(approved));
  assert.equal(refusal(), 'awaiting-approval');
  register({ gate: null });
  assert.equal(gastarImagem(dir, NEW_IMAGE).authorized, true);

  const [drawn] = shotsOf(video, 'ia');
  writeInto(video, NEW_IMAGE);
  const received = run('receber-imagens-geradas', dir, PROJETO, SHORT, JSON.stringify({ [drawn]: NEW_IMAGE })).out;
  assert.deepEqual(received.escritas, [{ cena: drawn, ativo: NEW_IMAGE }], JSON.stringify(received));
});

test('a Short in her review or past it takes no new render, one she sent back does, and one made again shows the new picture', () => {
  const { dir } = curtoEmConstrucao({ assets: UNSEEN_ASSETS });
  const long = folderOf(dir, VIDEO);
  const register = (record) => assert.equal(run('registrar-video', dir, PROJETO, SHORT, JSON.stringify(record)).out.recorded, true);
  for (const status of ['Revisão', 'Aprovado', 'Entregue']) {
    register({ status });
    assert.equal(run('nova-versao', dir, PROJETO, SHORT).out.reason, 'not-building', status);
  }
  register({ status: 'Ajustes' });
  assert.equal(run('nova-versao', dir, PROJETO, SHORT).out.ready, true);

  const [drawn] = shotsOf(long, 'ia');
  writeInto(long, NEW_IMAGE);
  changeShot(long, drawn, { ativo: NEW_IMAGE });
  register({ status: 'Arquivado' });
  const palavras = readJsonFile(path.join(long, 'transcricao', 'palavras.json'));
  const again = novoCurto(dir, 'Pompeia Curto 1 refeito', stretchOf(palavras, FROM, TO));
  assert.equal(again.created, true, JSON.stringify(again));
  assert.ok(again.ativos.some(({ arquivo }) => arquivo === NEW_IMAGE), JSON.stringify(again.ativos));
});

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import { PROJETO, VIDEO, writePlano } from './support/construcao.mjs';
import {
  SHORT, archiveShot, folderOf, longWithDossie, novoCurto, ownScript,
} from './support/curto.mjs';
import { curtoAprovado } from './support/curto-espectador.mjs';
import { criticosAprovam } from './support/roteiro.mjs';

after(cleanup);

function longBeingBuilt() {
  const long = longWithDossie();
  fs.writeFileSync(path.join(long.video, 'ativos', 'um.png'), 'primeira foto');
  writePlano(long.video, {
    schemaVersion: 1,
    cenas: [
      archiveShot(0, 30, { ativo: 'ativos/um.png' }),
      archiveShot(30, 60),
      { tipo: 'ia', inicio: 60, fim: 90, visual: 'cena', semRegistro: 'sem registro', ativo: 'gerados/dois.png' },
      { tipo: 'cartao', inicio: 90, fim: 120, visual: 'cartão', texto: 'Dia 2' },
    ],
  });
  return long;
}

const videosOf = (dir) => run('estado', dir).out.projetos.find(({ id }) => id === PROJETO).videos.map(({ id }) => id);
const entryOf = (dir, name) => run('estado', dir).out.projetos.find(({ id }) => id === PROJETO).videos.find(({ id }) => id === name);

test('a Short\'s script is refused until the scenes it names have their files, and nothing is made by the refusal', () => {
  const { dir } = longBeingBuilt();

  const waitingForTheSearch = novoCurto(dir, SHORT, ownScript({ cenas: [2] }));
  assert.deepEqual([waitingForTheSearch.created, waitingForTheSearch.reason, waitingForTheSearch.cenas], [false, 'cenas-without-file', [2]]);

  const someMissing = novoCurto(dir, SHORT, ownScript({ cenas: [1, 2, 3] }));
  assert.deepEqual([someMissing.created, someMissing.reason, someMissing.cenas], [false, 'cenas-without-file', [2, 3]]);

  assert.deepEqual(videosOf(dir), [VIDEO]);
});

test('a card has no file to wait for, and the Short shows the files of the scenes it names', () => {
  const { dir } = longBeingBuilt();

  const created = novoCurto(dir, SHORT, ownScript({ cenas: [1, 4] }));

  assert.equal(created.created, true, JSON.stringify(created));
  assert.deepEqual(created.ativos.map(({ arquivo, daCena }) => [arquivo, daCena]), [['ativos/um.png', 1]]);
});

test('the same script is accepted once the archive search has brought the file of the scene', () => {
  const { dir, video } = longBeingBuilt();
  assert.equal(novoCurto(dir, SHORT, ownScript({ cenas: [2] })).reason, 'cenas-without-file');

  fs.writeFileSync(path.join(video, 'ativos', 'dois.png'), 'segunda foto');
  const plano = JSON.parse(fs.readFileSync(path.join(video, 'plano.json'), 'utf8'));
  plano.cenas[1].ativo = 'ativos/dois.png';
  writePlano(video, plano);

  const created = novoCurto(dir, SHORT, ownScript({ cenas: [2] }));
  assert.equal(created.created, true, JSON.stringify(created));
  assert.deepEqual(created.ativos.map(({ arquivo, daCena }) => [arquivo, daCena]), [['ativos/dois.png', 2]]);
  assert.equal(fs.readFileSync(path.join(folderOf(dir, SHORT), 'ativos', 'dois.png'), 'utf8'), 'segunda foto');
});

test('a scene she changes in review reaches the Short made again, and the Short that stands keeps the file it was made with', () => {
  const { dir, video } = longBeingBuilt();
  const STANDING = 'Pompeia Curto 2';
  assert.equal(novoCurto(dir, SHORT, ownScript({ cenas: [1] })).created, true);
  assert.equal(novoCurto(dir, STANDING, ownScript({ cenas: [1] })).created, true);
  fs.writeFileSync(path.join(video, 'ativos', 'um.png'), 'foto trocada na revisão');

  assert.equal(run('registrar-video', dir, PROJETO, SHORT, JSON.stringify({ status: 'Arquivado' })).out.recorded, true);
  const again = novoCurto(dir, 'Pompeia Curto 1b', ownScript({ cenas: [1] }));

  assert.equal(again.created, true, JSON.stringify(again));
  const fileOf = (name) => fs.readFileSync(path.join(folderOf(dir, name), 'ativos', 'um.png'), 'utf8');
  assert.deepEqual([fileOf('Pompeia Curto 1b'), fileOf(STANDING)], ['foto trocada na revisão', 'primeira foto']);
});

test('while the long Vídeo is in Construção, with no mix and no render yet, a Short\'s script is made and judged by the three Críticos and the long Vídeo is left as it was', () => {
  const { dir } = longBeingBuilt();
  assert.equal(run('registrar-video', dir, PROJETO, VIDEO, JSON.stringify({ status: 'Construção' })).out.recorded, true);
  const longBefore = entryOf(dir, VIDEO);

  const created = novoCurto(dir, SHORT, ownScript({ cenas: [1, 4] }));
  criticosAprovam(dir, SHORT);
  const viewer = curtoAprovado(dir, {}, SHORT);

  assert.equal(created.created, true, JSON.stringify(created));
  assert.deepEqual([viewer.recorded, viewer.etapa, viewer.veredito], [true, 'curto', 'aprovado']);
  assert.deepEqual([entryOf(dir, VIDEO).status, entryOf(dir, SHORT).status], ['Construção', 'Planejamento']);
  assert.deepEqual(entryOf(dir, VIDEO), { ...longBefore, curtosFaltando: longBefore.curtosFaltando - 1 });
});

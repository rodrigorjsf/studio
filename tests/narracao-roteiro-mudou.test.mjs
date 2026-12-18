import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, run } from './support/narrado.mjs';
import {
  PROJETO, ROTEIRO, VIDEO, narracaoFile, narrar, narrarTudo, pastaDoVideo, videoNarrando,
} from './support/narracao.mjs';

after(cleanup);

const GULL_SENTENCE = 'Uma gaivota gritou sobre o cais.';
const NEW_STRETCH_ID = 2;

const narracao = (dir) => run('narracao', dir, PROJETO, VIDEO).out;
const assemble = (dir) => run('montar-narracao', dir, PROJETO, VIDEO).out;
const rewriteScript = (dir, roteiro) => fs.writeFileSync(path.join(pastaDoVideo(dir), 'roteiro.md'), roteiro);
const pendingIds = (dir) => JSON.parse(fs.readFileSync(narracaoFile(dir, 'pendentes.json'), 'utf8')).trechos.map(({ id }) => id);

function assembledNarration() {
  const dir = videoNarrando();
  narrarTudo(dir);
  assert.equal(assemble(dir).assembled, true);
  return dir;
}

const withGullBeforeTheLetter = ROTEIRO.replace('Plínio, o Jovem', `${GULL_SENTENCE}\nPlínio, o Jovem`);

test('an assembled narration whose script did not change has no stretch to narrate', () => {
  const dir = assembledNarration();

  const { pendentes, trechos } = narracao(dir);

  assert.equal(pendentes, 0);
  assert.deepEqual(trechos.map(({ narrado }) => narrado), [true, true, true]);
  assert.deepEqual(pendingIds(dir), []);
});

test('a script that gains a sentence after the stretches were assembled lists every stretch that moved as still to narrate, with its new text', () => {
  const dir = assembledNarration();

  rewriteScript(dir, withGullBeforeTheLetter);
  const { pendentes, trechos } = narracao(dir);

  assert.deepEqual(trechos.map(({ narrado }) => narrado), [true, false, false, false]);
  assert.equal(pendentes, 3);
  assert.equal(trechos[NEW_STRETCH_ID - 1].texto, GULL_SENTENCE);
  assert.deepEqual(pendingIds(dir), [2, 3, 4]);
});

test('a stretch narrated again after the script changed is narrated, and the stretches still stale stay in the list', () => {
  const dir = assembledNarration();
  rewriteScript(dir, withGullBeforeTheLetter);
  narracao(dir);

  narrar(dir, NEW_STRETCH_ID, 2, 500);
  const { pendentes, trechos } = narracao(dir);

  assert.deepEqual(trechos.map(({ narrado }) => narrado), [true, true, false, false]);
  assert.equal(pendentes, 2);
  assert.deepEqual(pendingIds(dir), [3, 4]);
});

test('assembling refuses the stretches whose text changed and have no new audio, naming them as stretches to narrate', () => {
  const dir = assembledNarration();
  rewriteScript(dir, withGullBeforeTheLetter);
  narrar(dir, 4, 1, 600);

  assert.deepEqual(assemble(dir), {
    assembled: false, reason: 'missing-trechos', projeto: PROJETO, video: VIDEO, ausentes: [2, 3],
  });
});

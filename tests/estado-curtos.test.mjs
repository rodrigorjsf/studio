import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, readKit, run } from './support/narrado.mjs';
import { PROJETO, VIDEO, videoPlanejando } from './support/construcao.mjs';
import {
  FROM, TO, folderOf, longVideo, novoCurto, readJsonFile, stretchOf,
} from './support/curto.mjs';

after(cleanup);

const entryOf = (dir, name) => run('estado', dir).out.projetos.find(({ id }) => id === PROJETO).videos.find(({ id }) => id === name);
const setStatus = (dir, name, status) => assert.equal(run('registrar-video', dir, PROJETO, name, JSON.stringify({ status })).code, 0);
const createShorts = (dir, names) => names.forEach((name) => {
  const palavras = readJsonFile(path.join(folderOf(dir, VIDEO), 'transcricao', 'palavras.json'));
  assert.equal(novoCurto(dir, name, stretchOf(palavras, FROM, TO)).created, true);
});

test('a long Narrado Vídeo being built says how many Shorts of its topic are still to be made', () => {
  const { dir } = longVideo();
  setStatus(dir, VIDEO, 'Construção');

  assert.equal(entryOf(dir, VIDEO).curtosFaltando, 3);

  createShorts(dir, ['Curto 1', 'Curto 2']);
  assert.equal(entryOf(dir, VIDEO).curtosFaltando, 1);

  createShorts(dir, ['Curto 3']);
  assert.equal(entryOf(dir, VIDEO).curtosFaltando, 0);
});

test('an archived Short frees its place, so the long Vídeo is told it misses one again', () => {
  const { dir } = longVideo();
  setStatus(dir, VIDEO, 'Construção');
  createShorts(dir, ['Curto 1', 'Curto 2', 'Curto 3']);

  setStatus(dir, 'Curto 2', 'Arquivado');

  assert.equal(entryOf(dir, VIDEO).curtosFaltando, 1);
});

test('the Shorts are asked for during the build only: not before it, not after it, and never of a Short', () => {
  const { dir } = longVideo();
  createShorts(dir, ['Curto 1']);

  assert.equal('curtosFaltando' in entryOf(dir, VIDEO), false, 'a Vídeo still being planned is told to make Shorts');
  setStatus(dir, VIDEO, 'Construção');
  assert.equal('curtosFaltando' in entryOf(dir, 'Curto 1'), false, 'a Short is told to make Shorts');
  setStatus(dir, VIDEO, 'QC interno');
  assert.equal(entryOf(dir, VIDEO).curtosFaltando, 2);
  setStatus(dir, VIDEO, 'Entregue');
  assert.equal('curtosFaltando' in entryOf(dir, VIDEO), false, 'a delivered Vídeo is told to make Shorts');
});

test('a standalone vertical Vídeo, whose Kit delivers no 16:9, is never told to make Shorts', () => {
  const { dir } = videoPlanejando({ status: 'Construção', kit: { formato: '9:16', entregaveis: { formatos: ['9:16'] } } });

  assert.equal('curtosFaltando' in entryOf(dir, VIDEO), false);
});

test('a Vídeo whose own Kit cannot be read, or whose Formatos are not all known, still counts as a long one', () => {
  const { dir, video } = videoPlanejando({ status: 'Construção' });
  const kit = readKit(dir, PROJETO);
  const withKit = (text) => fs.writeFileSync(path.join(video, 'kit.json'), text);
  const kitOf = (formato, formatos) => JSON.stringify({ ...kit, formato, entregaveis: { formatos } });

  for (const text of ['{', '{}', kitOf('9:16', []), kitOf('9:16', ['16x9']), kitOf('16:9', ['9:16'])]) {
    withKit(text);
    assert.equal(entryOf(dir, VIDEO).curtosFaltando, 3, text);
  }
  withKit(kitOf('9:16', ['9:16', '1:1']));
  assert.equal('curtosFaltando' in entryOf(dir, VIDEO), false);
});

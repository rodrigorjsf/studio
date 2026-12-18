import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter } from '../plugin/estudio/scripts/lib/frontmatter.mjs';
import { cleanup, run } from './support/narrado.mjs';
import { PROJETO, VIDEO } from './support/construcao.mjs';
import {
  FROM, SHORT, TO, folderOf, longVideo, longWithDossie, novoCurto, ownScript, promiseOf, stretchOf,
} from './support/curto.mjs';

after(cleanup);

const KINDS = {
  'cut from the long Narração': (palavras, extra) => stretchOf(palavras, FROM, TO, extra),
  'with a script of its own': (_palavras, extra) => ownScript(extra),
};

const videosOf = (dir) => run('estado', dir).out.projetos.find(({ id }) => id === PROJETO).videos.map(({ id }) => id);

const recordOf = (dir, name) => parseFrontmatter(fs.readFileSync(path.join(folderOf(dir, name), 'video.md'), 'utf8'));

test('a Short with no promise or no delivery is refused by the name of the part, of either kind, and nothing is created', () => {
  const { dir, palavras } = longWithDossie();
  for (const [kind, requestOf] of Object.entries(KINDS)) {
    for (const part of ['promessa', 'entrega']) {
      for (const value of [undefined, '', '   ', 7, 'Uma frase.\nOutra frase.']) {
        const out = novoCurto(dir, SHORT, requestOf(palavras, { [part]: value }));
        const where = `${kind}, ${part} ${JSON.stringify(value)}`;
        assert.deepEqual([out.created, out.reason], [false, 'invalid-request'], where);
        assert.match(out.message, new RegExp(`^${part} must be one line`), where);
      }
    }
  }
  assert.deepEqual(videosOf(dir), [VIDEO]);
});

test('a Short says its own promise and what it delivers, and the Vídeo document keeps both', () => {
  const { dir, palavras } = longWithDossie();
  const ofStretch = novoCurto(dir, 'Curto de trecho', stretchOf(palavras, FROM, TO));
  const ofScript = novoCurto(dir, 'Curto de roteiro', ownScript());
  for (const [out, name] of [[ofStretch, 'Curto de trecho'], [ofScript, 'Curto de roteiro']]) {
    assert.equal(out.created, true, JSON.stringify(out));
    assert.deepEqual([out.promessa, out.entrega], [promiseOf(name).promessa, promiseOf(name).entrega]);
    const record = recordOf(dir, name);
    assert.deepEqual([record.promessa, record.entrega], [promiseOf(name).promessa, promiseOf(name).entrega]);
  }
});

test('the promise and the delivery are kept trimmed', () => {
  const { dir, palavras } = longVideo();
  const out = novoCurto(dir, SHORT, stretchOf(palavras, FROM, TO, { promessa: '  Por que sumiu?  ', entrega: '  A resposta em um minuto.  ' }));
  assert.deepEqual([out.created, out.promessa, out.entrega], [true, 'Por que sumiu?', 'A resposta em um minuto.']);
  assert.deepEqual([recordOf(dir, SHORT).promessa, recordOf(dir, SHORT).entrega], ['Por que sumiu?', 'A resposta em um minuto.']);
});

test('the Shorts of a topic have different promises: one that repeats a sibling\'s is refused, naming it, and an archived Short frees its promise', () => {
  const { dir, palavras } = longVideo();
  const request = (promessa) => stretchOf(palavras, FROM, TO, { promessa });
  assert.equal(novoCurto(dir, 'Curto 1', request('Por que a cidade sumiu tão rápido?')).created, true);

  const repeated = novoCurto(dir, 'Curto 2', request('  por que a CIDADE sumiu tão rápido '));
  assert.deepEqual([repeated.created, repeated.reason, repeated.curto], [false, 'promessa-repeated', 'Curto 1']);
  assert.deepEqual(videosOf(dir).sort(), ['Curto 1', VIDEO]);

  assert.equal(novoCurto(dir, 'Curto 2', request('O que ninguém contou sobre a última manhã?')).created, true);

  assert.equal(run('registrar-video', dir, PROJETO, 'Curto 1', JSON.stringify({ status: 'Arquivado' })).out.recorded, true);
  assert.equal(novoCurto(dir, 'Curto 3', request('Por que a cidade sumiu tão rápido?')).created, true);
});

test('the long Vídeo keeps no promise or delivery of a Short', () => {
  const { dir, palavras } = longVideo();
  assert.equal(novoCurto(dir, SHORT, stretchOf(palavras, FROM, TO)).created, true);
  const long = recordOf(dir, VIDEO);
  assert.deepEqual(['promessa' in long, 'entrega' in long], [false, false]);
});

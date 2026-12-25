import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pluginText } from './support/shipped.mjs';

const CRITICOS = ['critico-de-roteiro', 'critico-do-espectador', 'verificador-de-fatos', 'qc-tecnico', 'guardiao-da-marca', 'revisor-de-plataforma'];
const PICTURE_CODE = 'imagem-fora-da-narracao';
const VIEWER_CODES = ['trecho-parado', 'promessa-atrasada', 'repeticao', 'sem-valor'];

const agent = (name) => pluginText('agents', `${name}.md`);
const verdictOf = (name) => agent(name).split('\n## Your verdict\n')[1].split('\n## ')[0];

test('no Crítico is given a word limit for a rejection: a cap makes it leave problems for the next round', () => {
  for (const critico of CRITICOS) {
    const limits = verdictOf(critico).match(/[^.\n]*\bunder \d+ words[^.\n]*/g) ?? [];
    for (const limit of limits) assert.match(limit, /approval/, `${critico}: ${limit}`);
  }
});

test('an approval of the Crítico de roteiro quotes the hook, the promise and its payment', () => {
  const approval = verdictOf('critico-de-roteiro').split('\n').find((line) => line.startsWith('- **`aprovado`**'));
  for (const quoted of ['the sentence that hooks', 'makes the promise', 'pays it']) assert.ok(approval.includes(quoted), quoted);
});

test('a picture that contradicts the narration is rejected by the Guardião and goes back to the Artista, never to the Motion designer', () => {
  assert.ok(agent('guardiao-da-marca').includes(`| \`${PICTURE_CODE}\` |`));
  const route = pluginText('skills', 'edicao', 'SKILL.md').split('\n').find((line) => line.includes('**A picture that is wrong in itself**'));
  for (const named of [PICTURE_CODE, '**Artista generativo**', '`gastar-custo`', '`receber-imagens-geradas`', 'Plano change']) assert.ok(route.includes(named), named);
});

test('the Roteirista reads its shot list for the four failures the Crítico do espectador rejects', () => {
  for (const code of VIEWER_CODES) {
    assert.ok(agent('critico-do-espectador').includes(`| \`${code}\` |`), code);
    assert.ok(agent('roteirista-estrategista').includes(`\`${code}\``), code);
  }
});

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, errorMessages, run } from './support/narrado.mjs';
import { readWavFile } from './support/fake-voices.mjs';
import {
  NARRATED_WORDS, PROJETO, VIDEO, assemble, bytesOf, hasShell, heardByStretch, heardWords, narracaoFile, narrar, narrarTudo, pastaDoVideo, speechStandIn, videoNarrando,
} from './support/narracao.mjs';

const needsShell = hasShell ? {} : { skip: 'needs /bin/sh to stand in for the computer\'s Python' };
const speech = speechStandIn();

after(() => {
  cleanup();
  speech.remove();
});

const PEDIDO = 'Regrave o trecho 2, a voz trocou uma palavra.';
const DECISAO = 'Regravar o trecho 2, que trocou uma palavra, em vez de seguir com ela.';
const reabrir = (dir, request) => run('reabrir-trechos', dir, PROJETO, VIDEO, JSON.stringify(request)).out;
const aprovar = (dir) => run('aprovar-narracao', dir, PROJETO, VIDEO).out;
const stage = (dir) => run('narracao', dir, PROJETO, VIDEO).out;
const mapOf = (dir) => JSON.parse(fs.readFileSync(narracaoFile(dir, 'trechos.json'), 'utf8'));
const lockRecordOf = (dir) => JSON.parse(fs.readFileSync(narracaoFile(dir, 'narracao.json'), 'utf8'));
const frames = (seconds) => Math.round(seconds * 24000);

// Stretches of 3.6, 2 and 1.2 s: the second speaks from 4.5 s to 6.5 s, the third from 7.8 s.
function narracaoTravada({ autonomia = null } = {}) {
  const dir = videoNarrando({ autonomia });
  narrarTudo(dir);
  assemble(dir);
  speech.align(dir, heardByStretch());
  assert.equal(aprovar(dir).approved, true);
  return dir;
}

const narratedAgainHeard = (seconds) => {
  const [first, , third] = heardByStretch();
  return [first, heardWords(NARRATED_WORDS.slice(18, 28), seconds / 10), third];
};

test('a locked Narração reopened for one stretch takes a new take of it in its old place, and every other stretch keeps its samples and seconds', needsShell, () => {
  const dir = narracaoTravada();
  const lockedAudio = readWavFile(bytesOf(dir, 'narracao.wav')).samples;
  const lockedMap = mapOf(dir);

  const opened = reabrir(dir, { trechos: [2], pedido: PEDIDO });
  assert.equal(opened.reopened, true);
  assert.deepEqual(opened.trechos.map(({ id, arquivo }) => ({ id, arquivo })), [{ id: 2, arquivo: 'narracao/trecho-002.wav' }]);
  assert.deepEqual(stage(dir).reaberta.trechos.map(({ id, narradoDeNovo }) => ({ id, narradoDeNovo })), [{ id: 2, narradoDeNovo: false }]);

  narrar(dir, 2, 1.5, 900);
  assert.equal(stage(dir).reaberta.trechos[0].narradoDeNovo, true);
  const assembled = assemble(dir);
  assert.equal(assembled.assembled, true);
  assert.deepEqual(assembled.corrigidos, [2]);
  assert.equal(assembled.duracaoSeg, lockedMap.duracaoSeg);
  const map = mapOf(dir);
  assert.deepEqual(map.trechos[0], lockedMap.trechos[0]);
  assert.deepEqual(map.trechos[2], lockedMap.trechos[2]);
  assert.ok(Math.abs(map.trechos[1].inicio - 4.5) < 0.01, `the new take starts at ${map.trechos[1].inicio} s`);
  assert.ok(Math.abs(map.trechos[1].fim - map.trechos[1].inicio - 1.5) < 0.01);

  const audio = readWavFile(bytesOf(dir, 'narracao.wav')).samples;
  assert.equal(audio.length, lockedAudio.length);
  assert.deepEqual(audio.subarray(0, frames(4.4)), lockedAudio.subarray(0, frames(4.4)));
  assert.deepEqual(audio.subarray(frames(7.7)), lockedAudio.subarray(frames(7.7)));
  assert.ok(audio.subarray(frames(6.1), frames(7.7)).every((sample) => sample === 0), 'what is left of the old take is silence');
});

test('her approval of the stretch narrated again locks the Narração anew in the same Status, counts the Gate and records what was reopened and why', needsShell, () => {
  const dir = narracaoTravada();
  const before = lockRecordOf(dir);
  reabrir(dir, { trechos: [2], pedido: PEDIDO });
  narrar(dir, 2, 1.5, 900);
  assemble(dir);
  speech.forgetCalls();
  assert.equal(speech.align(dir, narratedAgainHeard(1.5)).pronto, true);
  assert.deepEqual(speech.speechCalls(), ['trecho-002.wav']);

  const out = aprovar(dir);
  assert.equal(out.approved, true);
  assert.equal(out.status, 'Planejamento');
  assert.equal(out.gates, 2);
  assert.deepEqual(out.corrigidos, [2]);
  const record = lockRecordOf(dir);
  assert.notEqual(record.sha256, before.sha256);
  assert.deepEqual(record.voz, before.voz);
  assert.equal(record.duracaoSeg, before.duracaoSeg);
  assert.deepEqual(record.correcoes.map(({ trechos, pedido, sha256Anterior }) => ({ trechos, pedido, sha256Anterior })), [{ trechos: [2], pedido: PEDIDO, sha256Anterior: before.sha256 }]);
  assert.equal(fs.existsSync(narracaoFile(dir, 'reabertura.json')), false);
  assert.equal(fs.existsSync(narracaoFile(dir, 'anterior')), false);
  const timings = JSON.parse(fs.readFileSync(path.join(pastaDoVideo(dir), 'transcricao', 'palavras.json'), 'utf8'));
  assert.equal(timings.length, 34);
  assert.equal(timings[18].w, 'Plínio');
  assert.ok(Math.abs(timings[18].s - 4.5) < 0.01);
  assert.deepEqual(stage(dir).travada.intacta, true);
  assert.equal(stage(dir).reaberta, null);
  assert.equal(assemble(dir).reason, 'narracao-locked');
  assert.deepEqual(errorMessages(dir), []);
});

test('a new take longer than the room before the next stretch is refused with the seconds it runs over, and the narration stays as it was', needsShell, () => {
  const dir = narracaoTravada();
  reabrir(dir, { trechos: [2], pedido: PEDIDO });
  const audio = bytesOf(dir, 'narracao.wav');
  narrar(dir, 2, 4, 900);
  const refused = assemble(dir);
  assert.equal(refused.assembled, false);
  assert.equal(refused.reason, 'trecho-longo');
  assert.equal(refused.trecho, 2);
  assert.ok(Math.abs(refused.excessoSeg - 0.3) < 0.02, `${refused.excessoSeg} s over`);
  assert.deepEqual(bytesOf(dir, 'narracao.wav'), audio);

  narrar(dir, 2, 3.5, 900);
  const fitted = assemble(dir);
  assert.equal(fitted.assembled, true);
  assert.ok(Math.abs(fitted.trechos[1].inicio - 4.05) < 0.01, 'a longer take starts earlier, as far as the room allows');
  assert.deepEqual(fitted.trechos[2], { id: 3, inicio: 7.8, fim: 9 });
});

test('undoing a reopening puts the locked Narração back byte for byte, and the lock is intact again', needsShell, () => {
  const dir = narracaoTravada();
  const audio = bytesOf(dir, 'narracao.wav');
  const stretch = bytesOf(dir, 'trecho-002.wav');
  const map = bytesOf(dir, 'trechos.json');
  reabrir(dir, { trechos: [2], pedido: PEDIDO });
  narrar(dir, 2, 1.5, 900);
  assemble(dir);
  assert.equal(stage(dir).travada.intacta, false);

  const undone = run('desfazer-reabertura', dir, PROJETO, VIDEO).out;
  assert.equal(undone.undone, true);
  assert.deepEqual(bytesOf(dir, 'narracao.wav'), audio);
  assert.deepEqual(bytesOf(dir, 'trecho-002.wav'), stretch);
  assert.deepEqual(bytesOf(dir, 'trechos.json'), map);
  assert.equal(stage(dir).travada.intacta, true);
  assert.equal(stage(dir).reaberta, null);
  assert.equal(run('desfazer-reabertura', dir, PROJETO, VIDEO).out.reason, 'not-reopened');
});

test('under Autonomia alta the recorded decision reopens a stretch in place of her words, and the lock keeps it', needsShell, () => {
  const dir = narracaoTravada({ autonomia: 'alta' });
  const opened = reabrir(dir, { trechos: [2], decisao: DECISAO });
  assert.equal(opened.reopened, true, JSON.stringify(opened));
  assert.deepEqual(run('estado', dir).out.projetos[0].videos[0].aprovacoesAutomaticas.map(({ gate, decisao }) => [gate, decisao]), [['decisao', DECISAO]]);
  assert.deepEqual([stage(dir).reaberta.decisao, stage(dir).reaberta.pedido], [DECISAO, undefined]);

  narrar(dir, 2, 2);
  assemble(dir);
  speech.align(dir, narratedAgainHeard(2));
  assert.equal(aprovar(dir).approved, true);
  const [correction] = lockRecordOf(dir).correcoes;
  assert.deepEqual([correction.trechos, correction.decisao, 'pedido' in correction], [[2], DECISAO, false]);
});

test('a decision reopens nothing when her Autonomia is not alta, and nothing is recorded', needsShell, () => {
  const dir = narracaoTravada();
  assert.equal(reabrir(dir, { trechos: [2], decisao: DECISAO }).reason, 'not-eligible');
  assert.equal(fs.existsSync(narracaoFile(dir, 'reabertura.json')), false);
  assert.deepEqual(run('estado', dir).out.projetos[0].videos[0].aprovacoesAutomaticas, []);
});

test('reopening needs a lock, her words, stretches that exist, an open edit, and one reopening at a time', needsShell, () => {
  const unlocked = videoNarrando();
  narrarTudo(unlocked);
  assemble(unlocked);
  assert.equal(reabrir(unlocked, { trechos: [2], pedido: PEDIDO }).reason, 'narracao-not-locked');

  const dir = narracaoTravada();
  for (const request of [{ trechos: [2] }, { trechos: [], pedido: PEDIDO }, { trechos: [9], pedido: PEDIDO }, { trechos: [2, 2], pedido: PEDIDO }, { trechos: [2], pedido: PEDIDO, decisao: DECISAO }]) {
    assert.equal(reabrir(dir, request).reason, 'invalid-request', JSON.stringify(request));
  }
  assert.equal(fs.existsSync(narracaoFile(dir, 'reabertura.json')), false);
  assert.equal(reabrir(dir, { trechos: [2], pedido: PEDIDO }).reopened, true);
  assert.equal(reabrir(dir, { trechos: [3], pedido: PEDIDO }).reason, 'already-reopened');

  const approved = narracaoTravada();
  assert.equal(run('registrar-video', approved, PROJETO, VIDEO, JSON.stringify({ status: 'Aprovado' })).out.recorded, true);
  assert.equal(reabrir(approved, { trechos: [2], pedido: PEDIDO }).reason, 'not-reopenable');
});

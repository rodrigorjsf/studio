// Seam 1: what still works after `limpar-publicado` deleted a published Vídeo's files. The retention
// curve, the calibration and the publication sheet compare files by their bytes, so they read the
// hashes the cleanup wrote; a new Short needs the files themselves, so it is refused.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanedHashOf } from '../plugin/estudio/scripts/lib/limpeza-registro.mjs';
import { dropSpansOf, historyCalibration, noteAt, publishedWithOpinion } from './support/calibracao.mjs';
import { canalAprovado, cleanup, run } from './support/narrado.mjs';
import { json, URL_DO_VIDEO } from './support/publicado.mjs';
import {
  PROJETO, VIDEO, curveInput, curveWith, publishedNarrado, registrarRetencao,
} from './support/retencao.mjs';
import { folha, videoParaEmbalar } from './support/folha.mjs';
import { cleaner, confirmed, exists, THIRTY_DAYS_LATER, write } from './support/limpeza.mjs';
import { novoCurto, stretchOf } from './support/curto.mjs';

after(cleanup);

const late = { now: THIRTY_DAYS_LATER };
const NARRATION = 'narracao/narracao.wav';

test('the retention curve read after the narration left still names the scenes, as it did before', async () => {
  const { dir, video } = publishedNarrado();
  const curve = curveInput(curveWith({ 45: 0.12 }));
  const before = registrarRetencao(dir, curve).curvaDeRetencao;
  assert.notEqual(before.quedas[0].cena, null);

  assert.equal((await confirmed(await cleaner(dir), VIDEO, late)).cleaned, true);
  assert.equal(exists(video, NARRATION), false);
  const after28 = registrarRetencao(dir, curve).curvaDeRetencao;
  assert.deepEqual(after28.quedas, before.quedas);
  assert.equal(after28.motivoSemCena, null);
});

test('a narration that is missing for any other reason, or is not the one that was cleaned, still names no scene', async () => {
  const { dir, video } = publishedNarrado();
  const curve = curveInput(curveWith({ 45: 0.12 }));
  const audio = fs.readFileSync(path.join(video, ...NARRATION.split('/')));
  await confirmed(await cleaner(dir), VIDEO, late);
  write(video, NARRATION, 'outra narração');
  assert.equal(registrarRetencao(dir, curve).curvaDeRetencao.motivoSemCena, 'narracao-changed');
  write(video, NARRATION, audio);
  assert.equal(registrarRetencao(dir, curve).curvaDeRetencao.motivoSemCena, null);
  fs.rmSync(path.join(video, ...NARRATION.split('/')));
  fs.rmSync(path.join(video, 'limpeza.json'));
  assert.equal(registrarRetencao(dir, curve).curvaDeRetencao.motivoSemCena, 'narracao-changed');
});

test('the Calibração do espectador counts a Vídeo the same once its published file left', async () => {
  const dir = canalAprovado(PROJETO);
  const { video } = publishedWithOpinion(dir, 'Pompeia', { pontos: [noteAt('trecho-parado', 262)] });
  const before = historyCalibration(dir);
  assert.equal(before.comparados.length, 1);
  assert.equal(run('registrar-desempenho', dir, PROJETO, 'Pompeia', json({ visualizacoes28dias: 900 })).out.recorded, true);

  const out = await confirmed(await cleaner(dir), 'Pompeia', late);
  assert.equal(out.cleaned, true, json(out));
  assert.equal(exists(video, 'entrega/Pompeia.mp4'), false);
  assert.match(cleanedHashOf(video, 'entrega/Pompeia.mp4'), /^[0-9a-f]{64}$/);
  assert.deepEqual(historyCalibration(dir), before);
  assert.equal(dropSpansOf(dir, 'Pompeia').length, 3);
});

test('the folha de publicação can be made again after the photos left: their credits are still proved', async () => {
  const { dir, video } = videoParaEmbalar({ status: 'Entregue' });
  const before = folha(dir).out;
  assert.equal(before.generated, true, json(before));
  assert.equal(run('publicar', dir, PROJETO, VIDEO, json({ url: URL_DO_VIDEO, publicadoEm: '2026-12-01' })).out.published, true);
  assert.equal((await confirmed(await cleaner(dir), VIDEO, late)).cleaned, true);
  assert.equal(exists(video, 'ativos/vesuvio.png'), false);
  assert.deepEqual(folha(dir).out, before);
});

test('a new Short of a cleaned long Vídeo is refused with the reason, and nothing is created', async () => {
  const { dir, palavras } = publishedNarrado({ duracao: 120, seconds: 10 });
  assert.equal((await confirmed(await cleaner(dir), VIDEO, late)).cleaned, true);
  const out = novoCurto(dir, 'Curto novo', stretchOf(palavras, 20, 130));
  assert.equal(out.created, false);
  assert.equal(out.reason, 'media-cleaned');
  assert.equal(run('estado', dir).out.projetos[0].videos.length, 1);
});

import { test, after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { askRenderCommands } from './support/comandos.mjs';
import { PROJETO, VIDEO } from './support/construcao.mjs';
import { CODIGOS_DO_ESPECTADOR } from './support/espectador.mjs';
import { cleanup, run } from './support/narrado.mjs';
import {
  askFullRender, changePlano, fakeMutedPreview, inVideo, joinPreview, longVideo, planFullRender, planPreview, previaMotivo, previewApproved, previewMade, previewRejected,
  previewTurns, previewVerdictRecord, videoStateOf,
} from './support/previa.mjs';
import { needsFfmpeg } from './support/tools.mjs';

after(cleanup);

const TEXT_OF_FIRST = 'trecho-parado (segundo 23): a imagem fica parada sem nada de novo por onze segundos';

let shared;
let recordOfVideo;

before(() => {
  if (needsFfmpeg.skip) return;
  shared = previewMade();
  recordOfVideo = fs.readFileSync(inVideo(shared.video, 'video.md'), 'utf8');
});

beforeEach(() => {
  if (needsFfmpeg.skip) return;
  fs.writeFileSync(inVideo(shared.video, 'video.md'), recordOfVideo);
  fs.rmSync(previewVerdictRecord(shared), { force: true });
  fs.rmSync(inVideo(shared.video, 'construcao/partes.json'), { force: true });
});

test('a rejection names the second of the preview it is about, and one with no second, with a scene instead, or outside the preview is refused', needsFfmpeg, () => {
  const refused = (motivos) => previewRejected(shared.dir, motivos);
  const noSecond = refused([{ codigo: 'trecho-parado', motivo: 'parado' }]);
  assert.deepEqual([noSecond.recorded, noSecond.reason], [false, 'invalid-turn']);
  assert.match(noSecond.message, /motivos\[0\]\.segundo must be the second of the preview/);
  assert.match(refused([{ codigo: 'trecho-parado', cena: 2, motivo: 'parado' }]).message, /motivos\[0\]\.cena is not a part of a reason \(codigo, segundo, motivo\)/);
  for (const segundo of [60, 61, 600, -1, 12.5, '12']) {
    const out = refused([previaMotivo('trecho-parado', segundo)]);
    assert.equal(out.recorded, false, `segundo ${segundo}: ${JSON.stringify(out)}`);
    assert.equal(out.reason, 'invalid-turn');
  }
  assert.match(refused([previaMotivo('trecho-parado', 60)]).message, /segundo 60 is not in the preview, which lasts 60 s/);
  assert.equal(fs.existsSync(previewVerdictRecord(shared)), false);
  assert.equal(previewRejected(shared.dir, [previaMotivo('trecho-parado', 59)]).recorded, true);
});

test('a code outside the closed list is no reason, and each of the four codes rejects', needsFfmpeg, () => {
  assert.match(previewRejected(shared.dir, [previaMotivo('muito-longo')]).message, /codigo must be one of: trecho-parado, promessa-atrasada, repeticao, sem-valor/);
  assert.equal(fs.existsSync(previewVerdictRecord(shared)), false);
  for (const codigo of CODIGOS_DO_ESPECTADOR) {
    fs.rmSync(previewVerdictRecord(shared), { force: true });
    const out = previewRejected(shared.dir, [previaMotivo(codigo, 3)]);
    assert.deepEqual([out.recorded, out.veredito, out.etapa], [true, 'reprovado', 'previa'], codigo);
  }
});

test('the verdict needs the preview of the current first minute, planned and joined', needsFfmpeg, () => {
  const early = longVideo();
  assert.equal(previewApproved(early.dir).reason, 'no-previa');
  const planned = planPreview(early.dir);
  assert.equal(previewApproved(early.dir).reason, 'previa-not-ready');
  fakeMutedPreview(early, planned);
  assert.equal(joinPreview(early.dir).joined, true);
  changePlano(early, (plano) => { plano.cenas[1].texto = 'Dia dois'; });
  assert.equal(previewApproved(early.dir).reason, 'stale-previa');
  assert.equal(fs.existsSync(previewVerdictRecord(early)), false);
});

test('the first rejection stops the full render and names the reasons; the second in a row lets it go on with the open point recorded', needsFfmpeg, () => {
  const first = previewRejected(shared.dir);
  assert.deepEqual([first.recorded, first.rejeicoesSeguidas, first.cedeu, first.proximo], [true, 1, false, 'corrigir']);

  const refused = planFullRender(shared.dir);
  assert.deepEqual([refused.planned, refused.reason, refused.critico, refused.motivos], [false, 'verdict-rejected', 'critico-do-espectador', [TEXT_OF_FIRST]]);
  assert.equal(fs.existsSync(inVideo(shared.video, 'construcao/partes.json')), false);

  const second = previewRejected(shared.dir, [previaMotivo('promessa-atrasada', 8, 'a promessa só aparece depois de oito segundos')]);
  assert.deepEqual([second.rejeicoesSeguidas, second.cedeu, second.proximo], [2, true, 'seguir']);
  assert.deepEqual(second.pontoEmAberto, ['promessa-atrasada (segundo 8): a promessa só aparece depois de oito segundos']);

  const planned = planFullRender(shared.dir);
  assert.equal(planned.planned, true, JSON.stringify(planned));
  assert.deepEqual(planned.pontoEmAberto, second.pontoEmAberto);
  const [lastTurn] = previewTurns(shared).slice(-1);
  assert.deepEqual([lastTurn.cedeu, lastTurn.motivos], [true, [previaMotivo('promessa-atrasada', 8, 'a promessa só aparece depois de oito segundos')]]);
});

test('the render command of the parts is refused too while a rejection stands, and answers once the Crítico yielded', needsFfmpeg, () => {
  assert.equal(planFullRender(shared.dir).planned, true);
  previewRejected(shared.dir);
  const refused = askFullRender(shared.dir);
  assert.deepEqual([refused.answered, refused.reason, refused.motivos], [false, 'verdict-rejected', [TEXT_OF_FIRST]]);
  previewRejected(shared.dir);
  const answered = askRenderCommands(shared.dir, PROJETO, VIDEO, { partes: true });
  assert.equal(answered.partes.length, 1);
});

test('an approval ends the run of rejections and lets the full render go on with nothing open', needsFfmpeg, () => {
  previewRejected(shared.dir);
  const approved = previewApproved(shared.dir);
  assert.deepEqual([approved.rejeicoesSeguidas, approved.cedeu, approved.proximo, approved.pontoEmAberto], [0, false, 'aprovar', []]);
  const planned = planFullRender(shared.dir);
  assert.equal(planned.planned, true, JSON.stringify(planned));
  assert.equal('pontoEmAberto' in planned, false);
  const again = previewRejected(shared.dir);
  assert.equal(again.rejeicoesSeguidas, 1);
});

test('a verdict from someone who did not watch advises: it never blocks, never counts, and never clears a rejection of one who did', needsFfmpeg, () => {
  const advice = previewRejected(shared.dir, [previaMotivo()], { semAssistir: true });
  assert.deepEqual([advice.recorded, advice.rejeicoesSeguidas, advice.cedeu, advice.proximo], [true, 0, false, 'seguir']);
  assert.equal(planFullRender(shared.dir).planned, true);

  previewRejected(shared.dir);
  const cleared = previewApproved(shared.dir, { semAssistir: true });
  assert.equal(cleared.rejeicoesSeguidas, 1);
  assert.equal(cleared.proximo, 'corrigir');
  assert.equal(planFullRender(shared.dir).reason, 'verdict-rejected');

  const stillOne = previewRejected(shared.dir, [previaMotivo('repeticao', 40, 'a mesma imagem de novo')]);
  assert.equal(stillOne.rejeicoesSeguidas, 2);
  assert.equal(stillOne.cedeu, true);
});

test('the preview verdict has its own count, kept in its own record, and the Plano record is untouched', needsFfmpeg, () => {
  previewRejected(shared.dir);
  assert.equal(fs.existsSync(inVideo(shared.video, 'plano-vereditos.json')), false);
  const state = videoStateOf(shared.dir);
  assert.equal(state.status, 'Construção');
});

test('the preview never opens a Gate and the Vídeo is never waiting for her because of it', needsFfmpeg, () => {
  const before = videoStateOf(shared.dir);
  const recorded = [previewApproved(shared.dir), previewRejected(shared.dir), previewRejected(shared.dir)];
  for (const answer of recorded) assert.equal(answer.gate, null, JSON.stringify(answer));
  const after = videoStateOf(shared.dir);
  assert.deepEqual([after.status, after.waitingForCriadora, after.gates], [before.status, false, before.gates]);
  assert.equal(/^gate: aberto/m.test(fs.readFileSync(inVideo(shared.video, 'video.md'), 'utf8')), false);
  assert.equal(run('estado', shared.dir).out.waiting.length, 0);
});

test('a first minute that changed after a rejection is not blocked by it, but needs its own preview and verdict before the full render', needsFfmpeg, () => {
  const prepared = previewMade();
  previewRejected(prepared.dir);
  assert.equal(planFullRender(prepared.dir).reason, 'verdict-rejected');
  changePlano(prepared, (plano) => { plano.cenas[1].texto = 'Dia dois'; plano.cenas[2].texto = 'Dia três'; });
  const outdated = planFullRender(prepared.dir);
  assert.deepEqual([outdated.planned, outdated.reason, outdated.mudou], [false, 'verdict-outdated', ['primeiro-minuto']]);

  const planned = planPreview(prepared.dir);
  assert.equal(planned.needed, true);
  fakeMutedPreview(prepared, planned);
  assert.equal(joinPreview(prepared.dir).joined, true);
  assert.equal(planFullRender(prepared.dir).reason, 'verdict-outdated');
  const approved = previewApproved(prepared.dir);
  assert.deepEqual([approved.recorded, approved.rejeicoesSeguidas], [true, 0]);
  assert.equal(planFullRender(prepared.dir).planned, true);
});

test('the second rejection in a row counts across previews: one for each first minute is two', needsFfmpeg, () => {
  const prepared = previewMade();
  previewRejected(prepared.dir);
  changePlano(prepared, (plano) => { plano.cenas[1].texto = 'Dia dois'; });
  const planned = planPreview(prepared.dir);
  fakeMutedPreview(prepared, planned);
  assert.equal(joinPreview(prepared.dir).joined, true);
  const second = previewRejected(prepared.dir, [previaMotivo('sem-valor', 31, 'nada para levar')]);
  assert.deepEqual([second.rejeicoesSeguidas, second.cedeu, second.proximo], [2, true, 'seguir']);
  assert.equal(planFullRender(prepared.dir).planned, true);
});

test('a Vídeo with no verdict on its preview is rendered in full as before', needsFfmpeg, () => {
  const prepared = longVideo();
  const planned = planFullRender(prepared.dir);
  assert.equal(planned.planned, true, JSON.stringify(planned));
  assert.equal('pontoEmAberto' in planned, false);
});

test('each verdict adds one turn to the Vídeo counters', needsFfmpeg, () => {
  previewApproved(shared.dir);
  const out = previewApproved(shared.dir);
  assert.equal(out.turnosInternos, 2);
  assert.equal(out.segundosInternos, 190);
});

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CHANNEL_LOOK, VIDEO, planoNarrado, prepararVideo, writePlano, writeQuadros,
} from './support/construcao.mjs';
import { aprovarPlanoDe, statusDoPlano } from './support/espectador.mjs';
import {
  canalAprovado, cleanup, estudio, gravadoWithVideo, run, runWithEnv,
} from './support/narrado.mjs';
import { json } from './support/publicado.mjs';
import { comAutonomiaDe } from './support/roteiro.mjs';
import { ESCOLHA, PROJETO, videoEmIdeia } from './support/tema.mjs';
import { markAsShortOf, videoFolder } from './support/teste-do-youtube.mjs';
import {
  TRAITS_A, TRAITS_B, addLongVideo, channelWithLists, check, historyEntry, register,
} from './support/variedade.mjs';

after(cleanup);

const NOW = '2026-12-20T10:00:00.000Z';

const registerAt = (dir, video, input) => runWithEnv({ ESTUDIO_NOW: NOW }, 'registrar-variedade', dir, PROJETO, video, json(input)).out;

function channelWithARepeat() {
  const dir = channelWithLists();
  addLongVideo(dir, 'Primeiro', { traits: TRAITS_A });
  addLongVideo(dir, 'Atual');
  return dir;
}

test('records the traits of a Vídeo, and the history returns them with the traits read from its own files', () => {
  const dir = channelWithLists();
  addLongVideo(dir, 'Atual', { layouts: ['colagem', 'mapa'], mix: { arquivo: 1, ia: 1 } });
  const answer = register(dir, 'Atual', { etapa: 'tema', tracos: TRAITS_A });
  assert.equal(answer.recorded, true);
  assert.equal(answer.registro, 'variedade.json');
  assert.deepEqual(historyEntry(dir, 'Atual').tracos, {
    ...TRAITS_A, layouts: ['colagem', 'mapa'], mix: { arquivo: 0.5, ia: 0.5, animacao: 0, cartao: 0 },
  });
});

test('a trait given again replaces the earlier one, and the others stay', () => {
  const dir = channelWithLists();
  addLongVideo(dir, 'Atual', { traits: TRAITS_A });
  register(dir, 'Atual', { etapa: 'plano', tracos: { arco: 'investigação' } });
  assert.deepEqual(historyEntry(dir, 'Atual').tracos, { ...TRAITS_A, arco: 'investigação', layouts: null, mix: null });
});

test('keeps the warning of each stage, and that she went on, in the Vídeo and in the history', () => {
  const dir = channelWithARepeat();
  const warned = registerAt(dir, 'Atual', { etapa: 'tema', tracos: TRAITS_A });
  assert.equal(warned.repete, true);
  assert.equal(warned.seguiu, false);
  const wentOn = registerAt(dir, 'Atual', { etapa: 'tema', tracos: TRAITS_A, seguiu: true });
  assert.equal(wentOn.seguiu, true);
  const stages = historyEntry(dir, 'Atual').variedade;
  assert.equal(stages.tema.seguiu, true);
  assert.deepEqual(stages.tema.janela, ['Primeiro']);
  assert.deepEqual(stages.tema.repetido.map(({ traco }) => traco), ['abertura', 'arco', 'formulaDoTitulo']);
  assert.equal(stages.plano, undefined);
  const file = JSON.parse(fs.readFileSync(path.join(videoFolder(dir, 'Atual'), 'variedade.json'), 'utf8'));
  assert.deepEqual(file.tracos, TRAITS_A);
});

test('the two stages are kept apart', () => {
  const dir = channelWithARepeat();
  registerAt(dir, 'Atual', { etapa: 'tema', tracos: TRAITS_A, seguiu: true });
  registerAt(dir, 'Atual', { etapa: 'plano', tracos: TRAITS_B });
  const { tema, plano } = historyEntry(dir, 'Atual').variedade;
  assert.equal(tema.seguiu, true);
  assert.equal(plano.seguiu, false);
  assert.deepEqual(plano.repetido, []);
});

test('going on is recorded only when something repeated', () => {
  const dir = channelWithARepeat();
  const answer = registerAt(dir, 'Atual', { etapa: 'tema', tracos: TRAITS_B, seguiu: true });
  assert.equal(answer.recorded, true);
  assert.equal(answer.seguiu, false);
  assert.equal(historyEntry(dir, 'Atual').variedade.tema.seguiu, false);
});

test('the time of the stage and her words are kept', () => {
  const dir = channelWithARepeat();
  const decisao = 'segui com o mesmo arco porque ela quis';
  assert.equal(registerAt(dir, 'Atual', { etapa: 'tema', tracos: TRAITS_A, seguiu: true, decisao }).recorded, true);
  const stage = historyEntry(dir, 'Atual').variedade.tema;
  assert.equal(stage.decisao, decisao);
  assert.equal(stage.em, NOW);
});

test('under Autonomia alta going on is one of the Diretor\'s decisions and is listed among them', () => {
  const dir = channelWithARepeat();
  comAutonomiaDe(dir, 'alta');
  const refused = registerAt(dir, 'Atual', { etapa: 'tema', tracos: TRAITS_A, seguiu: true });
  assert.equal(refused.recorded, false);
  assert.equal(refused.reason, 'invalid-input');
  assert.equal(historyEntry(dir, 'Atual').variedade, null);
  const decisao = 'segui com o arco e a abertura de sempre; a alternativa era a linha do tempo';
  const answer = registerAt(dir, 'Atual', { etapa: 'tema', tracos: TRAITS_A, seguiu: true, decisao });
  assert.equal(answer.recorded, true);
  assert.equal(answer.seguiu, true);
  const listed = JSON.parse(fs.readFileSync(path.join(videoFolder(dir, 'Atual'), 'aprovacoes-automaticas.json'), 'utf8')).aprovacoes;
  assert.equal(listed.length, 1);
  assert.equal(listed[0].gate, 'decisao');
  assert.equal(listed[0].autonomia, 'alta');
  assert.equal(listed[0].decisao, decisao);
  assert.match(fs.readFileSync(path.join(videoFolder(dir, 'Atual'), 'video.md'), 'utf8'), /^aprovacoesAutomaticas: 1$/m);
});

test('under Autonomia alta a warning she is not asked to go on over lists nothing', () => {
  const dir = channelWithARepeat();
  comAutonomiaDe(dir, 'alta');
  const answer = registerAt(dir, 'Atual', { etapa: 'tema', tracos: TRAITS_A });
  assert.equal(answer.recorded, true);
  assert.equal(fs.existsSync(path.join(videoFolder(dir, 'Atual'), 'aprovacoes-automaticas.json')), false);
});

test('the warning never refuses a topic', () => {
  const dir = canalAprovado(PROJETO);
  addLongVideo(dir, 'Primeiro', { traits: TRAITS_A });
  videoEmIdeia('Pompeia', dir);
  registerAt(dir, 'Pompeia', { etapa: 'tema', tracos: TRAITS_A });
  assert.equal(check(dir, 'Pompeia', { etapa: 'tema' }).repete, true);
  const chosen = run('escolher-tema', dir, PROJETO, 'Pompeia', json(ESCOLHA)).out;
  assert.equal(chosen.chosen, true, json(chosen));
});

test('the warning never refuses a Plano', () => {
  const dir = canalAprovado(PROJETO);
  addLongVideo(dir, 'Primeiro', { traits: TRAITS_A });
  const fixture = prepararVideo(dir, { kit: { canal: { visual: CHANNEL_LOOK.visual, template: { planosPorMinuto: 9, loudnessLufs: -16 } } } });
  writeQuadros(fixture.video);
  writePlano(fixture.video, planoNarrado(fixture));
  const answer = registerAt(fixture.dir, VIDEO, { etapa: 'plano', tracos: TRAITS_A });
  assert.equal(answer.repete, true);
  assert.equal(answer.seguiu, false);
  const approved = aprovarPlanoDe(fixture);
  assert.equal(approved.approved, true, json(approved));
  assert.equal(statusDoPlano(fixture), 'Construção');
});

test('refuses what it cannot record, changing nothing', () => {
  const dir = channelWithARepeat();
  const refusals = [
    [{ tracos: TRAITS_A }, 'invalid-input'],
    [{ etapa: 'roteiro' }, 'invalid-input'],
    [{ etapa: 'tema', tracos: { layouts: ['mapa'] } }, 'invalid-input'],
    [{ etapa: 'tema', tracos: { mix: {} } }, 'invalid-input'],
    [{ etapa: 'tema', tracos: { arco: '' } }, 'invalid-input'],
    [{ etapa: 'tema', tracos: { arco: 'dois\nnomes' } }, 'invalid-input'],
    [{ etapa: 'tema', tracos: 'cinco atos' }, 'invalid-input'],
    [{ etapa: 'tema', seguiu: 'sim' }, 'invalid-input'],
    [{ etapa: 'tema', decisao: '' }, 'invalid-input'],
    [{ etapa: 'tema', outro: 1 }, 'invalid-input'],
  ];
  for (const [input, reason] of refusals) {
    const answer = registerAt(dir, 'Atual', input);
    assert.equal(answer.recorded, false, json(input));
    assert.equal(answer.reason, reason, json(input));
  }
  assert.equal(check(dir, 'Atual', { etapa: 'tema', tracos: 3 }).checked, false);
  assert.equal(historyEntry(dir, 'Atual').variedade, null);
  assert.equal(fs.existsSync(path.join(videoFolder(dir, 'Atual'), 'variedade.json')), false);
});

test('refuses a Vídeo that does not exist, a Short and a Vídeo of a Projeto that is not Narrado', () => {
  const dir = channelWithARepeat();
  assert.equal(registerAt(dir, 'Nenhum', { etapa: 'tema' }).reason, 'unknown-video');
  assert.equal(check(dir, 'Nenhum', { etapa: 'tema' }).reason, 'unknown-video');
  markAsShortOf(dir, 'Atual', 'Primeiro');
  const short = registerAt(dir, 'Atual', { etapa: 'tema', tracos: TRAITS_A });
  assert.equal(short.recorded, false);
  assert.equal(short.reason, 'not-long-video');
  assert.equal(historyEntry(dir, 'Atual').tracos, null);
  assert.equal(historyEntry(dir, 'Atual').variedade, null);

  const gravado = estudio();
  const recording = path.join(path.dirname(gravado), 'gravação.mp4');
  fs.writeFileSync(recording, 'vídeo gravado pela Criadora');
  gravadoWithVideo(gravado, recording);
  assert.equal(run('registrar-variedade', gravado, 'Minha Empresa', 'Dica rápida', json({ etapa: 'tema' })).out.reason, 'not-narrado');
  assert.equal(run('conferir-variedade', gravado, 'Minha Empresa', 'Dica rápida', json({ etapa: 'tema' })).out.reason, 'not-narrado');
  assert.equal('tracos' in run('historico', gravado, 'Minha Empresa').out.videos[0], false);
});

test('a Vídeo from before the traits has none in the history, and the Estúdio reads without an error', () => {
  const dir = channelWithLists();
  addLongVideo(dir, 'Antigo');
  const entry = historyEntry(dir, 'Antigo');
  assert.deepEqual(entry.tracos, {
    abertura: null, arco: null, formulaDoTitulo: null, layouts: null, mix: null,
  });
  assert.equal(entry.variedade, null);
  assert.deepEqual(run('estado', dir).out.errors, []);
});

test('a damaged record of the traits reads as none, and the check still answers', () => {
  const dir = channelWithARepeat();
  fs.writeFileSync(path.join(videoFolder(dir, 'Primeiro'), 'variedade.json'), '{ not json');
  const answer = check(dir, 'Atual', { etapa: 'tema', tracos: TRAITS_A });
  assert.equal(answer.checked, true);
  assert.equal(answer.repete, false);
  assert.deepEqual(answer.semLeitura, [{ video: 'Primeiro', tracos: ['abertura', 'arco', 'formulaDoTitulo'] }]);
});

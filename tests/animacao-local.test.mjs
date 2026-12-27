import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  EXPLANATORY, MODEL, REALISTIC, SHOTS, andamento, animar, conference, conferenceFile, critique, draw, evolve, judge, lastFileOf, point, reachClip, readPlanoOf, receber, registrarAnimador, registrarCritica, registroOf, scriptOf, standingOf, videoComAnimacoes, write, writeConference,
} from './support/animacao.mjs';
import { writePlano } from './support/construcao.mjs';
import { markAsShort } from './support/espectador.mjs';
import { cleanup, runWithEnv } from './support/narrado.mjs';
import { standInBlender } from './support/stand-in-blender.mjs';
import { needsFfmpeg, solidImage, streamsOf, tools } from './support/tools.mjs';
import { spentOn } from '../plugin/estudio/scripts/lib/animacao-custo.mjs';
import { contactSheet, encodeClip, numberFrames } from '../plugin/estudio/scripts/lib/animacao-desenho.mjs';
import { freeRamForBlender, installFoldersIn, pathForBlender } from '../plugin/estudio/scripts/lib/blender.mjs';
import { renderLockFile } from '../plugin/estudio/scripts/lib/render-lock.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

after(cleanup);

const FRAME_RATE = 30;
const ARRIVAL_FRAMES = 18;
const CARD = 'NVIDIA GeForce RTX 3060 (OPTIX)';
const NOBODY = 2 ** 22 + 1;

const inVideo = ({ video }, file) => path.join(video, ...file.split('/'));
const isThere = (prepared, file) => fs.existsSync(inVideo(prepared, file));
const lastRequest = (blender) => blender.requests().at(-1).request;

test('animacao-local says whether this computer has a Blender the studio can use', () => {
  const has = runWithEnv(standInBlender().environment, 'animacao-local', '.').out;
  assert.deepEqual([has.disponivel, has.versao], [true, '5.3.1']);

  const old = runWithEnv(standInBlender({ version: '3.6.2' }).environment, 'animacao-local', '.').out;
  assert.deepEqual([old.disponivel, old.reason, old.versao, old.minima], [false, 'old-blender', '3.6.2', '4.2']);

  const none = runWithEnv({ ESTUDIO_BLENDER: '/nenhum/blender' }, 'animacao-local', '.').out;
  assert.deepEqual([none.disponivel, none.reason], [false, 'no-blender']);
});

test('a Blender installed outside the usual folder is read from the Windows registry', () => {
  const answer = '\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\Blender\r\n    DisplayName    REG_SZ    Blender\r\n    InstallLocation    REG_SZ    F:\\Blender 5.3\\\r\n\r\nEnd of search: 2 match(es) found.\r\n';
  assert.deepEqual(installFoldersIn(answer), ['F:\\Blender 5.3\\']);
});

test('the stills are drawn first, with the Kit colours and the words said during the shot, and no clip is made', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();

  const still = draw(prepared, blender, REALISTIC, { prova: true });

  assert.deepEqual(still.provas.map(({ arquivo }) => arquivo), [1, 2, 3].map((n) => `animacoes/barco/provas/cena-02-${n}.png`));
  still.provas.forEach(({ arquivo }) => assert.ok(isThere(prepared, arquivo), arquivo));
  const [{ request, args }] = blender.requests();
  assert.ok(args.includes('--factory-startup') && args.includes('--offline-mode'), args.join(' '));
  assert.deepEqual([request.largura, request.altura, request.fps, request.meia, request.amostras], [1920, 1080, FRAME_RATE, true, 24]);
  assert.match(request.cores.fundo, /^#[0-9A-F]{6}$/i);
  assert.deepEqual(request.cena.palavras.map(({ indice, s }) => [indice, s]), [[2, 0], [3, 0.5], [4, 1], [5, 1.5]]);
  assert.equal(fs.readdirSync(inVideo(prepared, 'animacoes')).some((name) => name.endsWith('.mp4')), false);
});

test('stills at the size of the clip try its samples and say how long the clip will take', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();

  const still = draw(prepared, blender, REALISTIC, { prova: [0.5, 1.9], inteira: true, amostras: 192 });

  assert.deepEqual([lastRequest(blender).meia, lastRequest(blender).amostras, still.amostras], [false, 192, 192]);
  assert.deepEqual(still.provas.map(({ segundo }) => segundo), [0.5, 1.9]);
  assert.equal(still.minutosDoClipe, Math.ceil((0.5 * (2 * FRAME_RATE + ARRIVAL_FRAMES)) / 60));
});

test('the realistic shot is always drawn by Cycles, and the maquette by EEVEE unless it is asked otherwise', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  const engineOf = (cena, request = {}) => draw(prepared, blender, cena, { prova: true, ...request }).motor;

  assert.equal(engineOf(REALISTIC), 'cycles');
  assert.equal(engineOf(EXPLANATORY), 'eevee');
  assert.equal(engineOf(EXPLANATORY, { motor: 'cycles' }), 'cycles');
  assert.equal(animar(prepared, blender, { cenas: [REALISTIC], prova: true, motor: 'eevee' }).reason, 'invalid-request');
});

test('each draft keeps its movement, its sheet, one frame at the size of the clip and the scripts it came from', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  const folderOf = (round) => `animacoes/${MODEL}/rascunhos/cena-02-r${round}`;

  const draft = draw(prepared, blender, REALISTIC, { rascunho: true });

  assert.deepEqual([draft.arquivo, draft.folha, draft.quadroInteiro], [`${folderOf(1)}/clipe.mp4`, `${folderOf(1)}/folha.jpg`, `${folderOf(1)}/quadro.png`]);
  for (const name of ['clipe.mp4', 'folha.jpg', 'quadro.png', 'modelo.py', 'cena-02.py']) assert.ok(isThere(prepared, `${folderOf(1)}/${name}`), name);
  assert.equal(isThere(prepared, `${folderOf(1)}/cena-04.py`), false, 'the script of another shot has nothing to do here');
  assert.deepEqual([draft.momentos.length, draft.momentos[0], draft.momentos.at(-1) < draft.segundos], [12, 0, true]);
  const { cena, meia, amostras } = lastRequest(blender);
  assert.deepEqual([meia, amostras, cena.quadros, cena.inteiro.amostras], [true, 24, 2 * FRAME_RATE + ARRIVAL_FRAMES, 48]);
  assert.equal(draft.minutosDoClipe, Math.ceil((10 * cena.quadros) / 60), 'measured on the whole frame, not on half of it');

  judge(prepared, REALISTIC, 'rascunho');
  evolve(prepared, REALISTIC);
  assert.equal(draw(prepared, blender, REALISTIC, { rascunho: true }).arquivo, `${folderOf(2)}/clipe.mp4`);
  assert.ok(isThere(prepared, `${folderOf(1)}/clipe.mp4`), 'the earlier round stays to be compared');
});

test('a realistic shot reaches the Plano only through its drafts, its clip and the judgement of both', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  const clip = () => animar(prepared, blender, { cenas: [REALISTIC] });

  assert.deepEqual([clip().reason, clip().olhares], ['draft-not-judged', ['movimento', 'fatos', 'luz']]);
  draw(prepared, blender, REALISTIC, { rascunho: true });
  assert.equal(clip().reason, 'draft-not-judged');
  assert.deepEqual(judge(prepared, REALISTIC, 'rascunho', [{ olhar: 'luz', ...point(REALISTIC) }]), { cena: REALISTIC, proximoPasso: 'nova-execucao', desenhar: 'rascunho' });
  assert.equal(clip().reason, 'draft-not-approved');
  assert.equal(animar(prepared, blender, { cenas: [REALISTIC], rascunho: true }).reason, 'same-as-draft');

  evolve(prepared, REALISTIC);
  assert.equal(clip().reason, 'not-the-judged-draft');
  draw(prepared, blender, REALISTIC, { rascunho: true });
  assert.deepEqual(standingOf(prepared, REALISTIC).olhares, ['luz']);
  assert.equal(judge(prepared, REALISTIC, 'rascunho', [], ['luz']).proximoPasso, 'desenhar-clipe');

  const drawn = clip().cenas[0];
  assert.deepEqual([drawn.arquivo, drawn.amostras, drawn.placa, drawn.reaproveitada], ['animacoes/02_barco.mp4', 48, CARD, false]);
  assert.ok(isThere(prepared, drawn.folha));
  assert.equal(receber(prepared, { [REALISTIC]: drawn.arquivo }).reason, 'clip-not-approved');
  assert.equal(judge(prepared, REALISTIC, 'clipe', [{ olhar: 'luz', ...point(REALISTIC, { peso: 'enfraquece' }) }]).proximoPasso, 'receber');
  assert.deepEqual(receber(prepared, { [REALISTIC]: drawn.arquivo }).escritas, [{ cena: REALISTIC, ativo: drawn.arquivo }]);

  const { proximoPasso, rodadas, relato } = standingOf(prepared, REALISTIC);
  assert.equal(proximoPasso, 'pronta');
  assert.deepEqual(rodadas, [{ etapa: 'rascunho', graves: 1 }, { etapa: 'rascunho', graves: 0 }, { etapa: 'clipe', graves: 0 }]);
  assert.deepEqual(relato, { pontosFracos: [{ segundo: 0.5, ponto: 'o casco não tem sombra de contato' }], naoConferido: [] });
  assert.equal(andamento(prepared).prontas, false, 'the other shot is not ready');
});

test('a maquette has one draft judged, and its new execution is looked at as a draft before it is the clip', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  draw(prepared, blender, EXPLANATORY, { rascunho: true });
  assert.deepEqual(judge(prepared, EXPLANATORY, 'rascunho'), { cena: EXPLANATORY, proximoPasso: 'nova-execucao', desenhar: 'clipe' });
  assert.equal(animar(prepared, blender, { cenas: [EXPLANATORY] }).reason, 'same-as-draft');

  evolve(prepared, EXPLANATORY);
  assert.equal(animar(prepared, blender, { cenas: [EXPLANATORY] }).reason, 'draft-first');
  draw(prepared, blender, EXPLANATORY, { rascunho: true });
  const { arquivo } = draw(prepared, blender, EXPLANATORY);
  judge(prepared, EXPLANATORY, 'clipe');
  assert.deepEqual(receber(prepared, { [EXPLANATORY]: arquivo }).escritas, [{ cena: EXPLANATORY, ativo: 'animacoes/04_barco.mp4' }]);
});

test('the shots of one object open one model, and what is not the shot’s own does not change it', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  const blends = () => new Set(blender.requests().map(({ request }) => request.blend));
  draw(prepared, blender, REALISTIC, { rascunho: true });
  draw(prepared, blender, EXPLANATORY, { prova: true });
  assert.equal(blends().size, 1);

  evolve(prepared, EXPLANATORY);
  assert.equal(draw(prepared, blender, REALISTIC, { rascunho: true }).reaproveitada, true, 'another shot moved, not this one');

  write(prepared.video, `animacoes/${MODEL}/medidas.py`, 'COMPRIMENTO = 24\n');
  assert.equal(animar(prepared, blender, { cenas: [REALISTIC], rascunho: true }).reason, 'rehearse-first', 'nobody judged the draft before it');
  draw(prepared, blender, REALISTIC, { ensaio: [0, 0.5] });
  assert.equal(draw(prepared, blender, REALISTIC, { rascunho: true }).reaproveitada, false, 'a helper of the model is part of it');
  assert.equal(blends().size, 2);
  const work = path.dirname(lastRequest(blender).blend);
  assert.equal(fs.readdirSync(work).filter((name) => name.endsWith('.blend')).length, 1, 'the model built before is taken away');
});

test('a clip is as long as its scene and the longest arrival after it, and is not drawn twice', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  reachClip(prepared, blender, EXPLANATORY);
  draw(prepared, blender, EXPLANATORY);
  const drawings = blender.requests().length;

  const again = draw(prepared, blender, EXPLANATORY);
  assert.deepEqual([again.arquivo, again.reaproveitada], ['animacoes/04_barco.mp4', true]);
  assert.equal(blender.requests().length, drawings);
  assert.equal(JSON.parse(fs.readFileSync(inVideo(prepared, again.arquivo), 'utf8')).frames, 2 * FRAME_RATE + ARRIVAL_FRAMES);

  judge(prepared, EXPLANATORY, 'clipe', [{ olhar: 'fatos', ...point(EXPLANATORY, { codigo: 'escala' }) }]);
  assert.equal(animar(prepared, blender, { cenas: [EXPLANATORY] }).reason, 'clip-rejected');
  evolve(prepared, EXPLANATORY);
  draw(prepared, blender, EXPLANATORY, { rascunho: true });
  assert.equal(draw(prepared, blender, EXPLANATORY).arquivo, 'animacoes/04_barco_v2.mp4');
  assert.ok(isThere(prepared, 'animacoes/04_barco.mp4'), 'the clip a version already shows stays');
});

test('a clip rejected for its noise is drawn from the same scripts with more samples', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  reachClip(prepared, blender, REALISTIC);
  draw(prepared, blender, REALISTIC);
  const next = judge(prepared, REALISTIC, 'clipe', [{ olhar: 'movimento', ...point(REALISTIC, { codigo: 'ruido' }) }]);

  assert.deepEqual(next, { cena: REALISTIC, proximoPasso: 'desenhar-clipe', amostras: 96 });
  const redrawn = draw(prepared, blender, REALISTIC);
  assert.deepEqual([redrawn.arquivo, redrawn.amostras], ['animacoes/02_barco_v2.mp4', 96]);
});

test('a clip of other words, or one nobody drew here, never enters the Plano', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  reachClip(prepared, blender, EXPLANATORY);
  const { arquivo } = draw(prepared, blender, EXPLANATORY);
  judge(prepared, EXPLANATORY, 'clipe');
  write(prepared.video, 'gerados/04_barco.jpg', 'imagem');
  write(prepared.video, 'animacoes/04_outro.mp4', 'clipe');
  const refusalOf = (file) => receber(prepared, { [EXPLANATORY]: file }).reason;

  assert.equal(refusalOf('gerados/04_barco.jpg'), 'not-generated');
  assert.equal(refusalOf('animacoes/04_outro.mp4'), 'unknown-clip');

  const plano = readPlanoOf(prepared);
  plano.cenas[2].fim = 4.5;
  Object.assign(plano.cenas[3], { inicio: 4.5, gatilho: { indice: 9, palavra: 'palavra9' } });
  writePlano(prepared.video, plano);
  const refused = receber(prepared, { [EXPLANATORY]: arquivo });
  assert.deepEqual([refused.reason, refused.passo], ['clip-not-approved', { proximoPasso: 'nova-execucao', desenhar: 'clipe', planoMudou: true }]);
});

test('a finished shot whose sizes are corrected in the Plano is drawn again', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  reachClip(prepared, blender, EXPLANATORY);
  const { arquivo } = draw(prepared, blender, EXPLANATORY);
  judge(prepared, EXPLANATORY, 'clipe');
  receber(prepared, { [EXPLANATORY]: arquivo });
  assert.equal(standingOf(prepared, EXPLANATORY).proximoPasso, 'pronta');

  const plano = readPlanoOf(prepared);
  plano.cenas[3].medidas = ['26 m de comprimento (laudo, p. 9)'];
  writePlano(prepared.video, plano);

  const { proximoPasso, desenhar, planoMudou } = standingOf(prepared, EXPLANATORY);
  assert.deepEqual([proximoPasso, desenhar, planoMudou], ['nova-execucao', 'clipe', true]);
  draw(prepared, blender, EXPLANATORY, { rascunho: true });
  assert.equal(draw(prepared, blender, EXPLANATORY).arquivo, 'animacoes/04_barco_v2.mp4', 'the same scripts answer another order');
  assert.equal(standingOf(prepared, EXPLANATORY).proximoPasso, 'criticar-clipe', 'nobody said that this picture has the corrected size');
});

test('a finished realistic shot whose sizes are corrected goes through a draft again and gets there', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  reachClip(prepared, blender, REALISTIC);
  draw(prepared, blender, REALISTIC);
  judge(prepared, REALISTIC, 'clipe');
  const plano = readPlanoOf(prepared);
  plano.cenas[1].medidas = ['26 m de comprimento (laudo, p. 9)'];
  writePlano(prepared.video, plano);
  const stepOf = () => standingOf(prepared, REALISTIC).proximoPasso;
  const { proximoPasso, desenhar, planoMudou } = standingOf(prepared, REALISTIC);
  assert.deepEqual([proximoPasso, desenhar, planoMudou], ['nova-execucao', 'rascunho', true]);

  draw(prepared, blender, REALISTIC, { rascunho: true });
  assert.equal(stepOf(), 'criticar-rascunho');
  assert.equal(judge(prepared, REALISTIC, 'rascunho').proximoPasso, 'desenhar-clipe');
  const { arquivo } = draw(prepared, blender, REALISTIC);
  assert.equal(stepOf(), 'criticar-clipe', 'the same picture answers another order, so it is judged again');
  assert.equal(judge(prepared, REALISTIC, 'clipe').proximoPasso, 'receber');
  assert.equal(receber(prepared, { [REALISTIC]: arquivo }).received, true);
});

test('only a Short shows a clip nobody judged there, and only while its file is there', () => {
  const ativo = 'animacoes/04_barco.mp4';
  const cenas = structuredClone(SHOTS);
  cenas[3].ativo = ativo;
  const prepared = videoComAnimacoes({ cenas, scripts: false });
  const stepOf = () => standingOf(prepared, EXPLANATORY).proximoPasso;

  write(prepared.video, ativo, 'clipe');
  assert.equal(stepOf(), 'desenhar-rascunho', 'a long Vídeo has every clip judged');

  markAsShort(prepared);
  const { proximoPasso, arquivo, reaproveitada } = standingOf(prepared, EXPLANATORY);
  assert.deepEqual([proximoPasso, arquivo, reaproveitada], ['pronta', ativo, true]);

  fs.rmSync(inVideo(prepared, ativo));
  assert.equal(stepOf(), 'desenhar-rascunho');
});

test('what is written in the sheet of a shot leaves its judged draft as it was', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  write(prepared.video, `animacoes/${MODEL}/ficha-02.md`, 'primeira versão\n');
  reachClip(prepared, blender, REALISTIC);

  write(prepared.video, `animacoes/${MODEL}/ficha-02.md`, 'com as respostas aos pontos\n');

  assert.equal(draw(prepared, blender, REALISTIC).arquivo, 'animacoes/02_barco.mp4');
});

test('a maquette goes on with the engine its last drawing had, unless another is asked', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  const engineOf = (request) => draw(prepared, blender, EXPLANATORY, request).motor;
  assert.equal(engineOf({ rascunho: true, motor: 'cycles' }), 'cycles');
  judge(prepared, EXPLANATORY, 'rascunho');
  evolve(prepared, EXPLANATORY);
  assert.equal(engineOf({ rascunho: true }), 'cycles');
  assert.equal(engineOf({}), 'cycles');
  judge(prepared, EXPLANATORY, 'clipe', [{ olhar: 'fatos', ...point(EXPLANATORY, { codigo: 'ruido' }) }]);

  const again = draw(prepared, blender, EXPLANATORY);

  assert.deepEqual([again.motor, again.amostras], ['cycles', 96]);
  assert.equal(engineOf({ prova: true }), 'cycles');
  assert.equal(engineOf({ prova: true, motor: 'eevee' }), 'eevee');
});

test('the clip of a maquette comes out in the engine of the draft its Animador looked at', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  reachClip(prepared, blender, EXPLANATORY);
  assert.equal(draw(prepared, blender, EXPLANATORY).motor, 'eevee');
  judge(prepared, EXPLANATORY, 'clipe', [{ olhar: 'fatos', ...point(EXPLANATORY, { codigo: 'escala' }) }]);
  evolve(prepared, EXPLANATORY);
  draw(prepared, blender, EXPLANATORY, { rascunho: true, motor: 'cycles' });

  assert.equal(draw(prepared, blender, EXPLANATORY).motor, 'cycles');
});

test('a damaged record of the rounds stops everything and is never written over', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  const { arquivo } = draw(prepared, blender, REALISTIC, { rascunho: true });
  const good = registroOf(prepared);
  write(prepared.video, 'animacoes/02_barco.mp4', 'clipe');
  for (const damaged of ['{"rascunhos": [', JSON.stringify({ ...good, criticas: [{ olhar: 'luz' }] }), JSON.stringify({ ...good, animacoes: undefined })]) {
    write(prepared.video, 'animacoes/animacoes.json', damaged);
    const answers = [
      andamento(prepared),
      animar(prepared, blender, { cenas: [REALISTIC], rascunho: true }),
      registrarCritica(prepared, critique(arquivo, 'rascunho', 'luz')),
      receber(prepared, { [REALISTIC]: 'animacoes/02_barco.mp4' }),
    ];
    assert.deepEqual(answers.map(({ reason }) => reason), Array(4).fill('invalid-animacoes'), damaged);
    assert.equal(fs.readFileSync(inVideo(prepared, 'animacoes/animacoes.json'), 'utf8'), damaged);
  }
});

test('a judgement counts for the file it watched, once, and not for one drawn since', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  const answer = (arquivo, olhar = 'luz') => registrarCritica(prepared, critique(arquivo, 'rascunho', olhar));
  const first = draw(prepared, blender, REALISTIC, { rascunho: true }).arquivo;
  assert.equal(answer(inVideo(prepared, first)).recorded, true, 'a whole path names the same file');
  assert.equal(answer(first).reason, 'already-judged');
  evolve(prepared, REALISTIC);
  const second = draw(prepared, blender, REALISTIC, { rascunho: true }).arquivo;

  const late = answer(first, 'fatos');

  assert.deepEqual([late.recorded, late.reason, late.ultimo], [false, 'not-the-last-file', second]);
  assert.equal(answer(second, 'fatos').recorded, true);
  assert.deepEqual(registroOf(prepared).criticas.map(({ olhar, cenas }) => [olhar, cenas[0].arquivo]), [['luz', first], ['fatos', second]]);
});

test('a rehearsal draws one frame in three of the stretch that changed, at the speed it is seen', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();

  const rehearsal = draw(prepared, blender, REALISTIC, { ensaio: [0.5, 1.5] });

  const { cena, meia, amostras } = lastRequest(blender);
  assert.deepEqual([meia, amostras, cena.trecho, cena.inteiro], [true, 24, { de: 16, ate: 46, passo: 3 }, undefined]);
  assert.deepEqual([rehearsal.arquivo, rehearsal.folha], ['mp4', 'jpg'].map((extension) => `animacoes/${MODEL}/provas/cena-02-ensaio.${extension}`));
  assert.equal(JSON.parse(fs.readFileSync(inVideo(prepared, rehearsal.arquivo), 'utf8')).frames, 11);
  assert.deepEqual([rehearsal.momentos[0], rehearsal.momentos.at(-1)], [0.5, 1.5], 'the seconds are of the shot, not of the stretch');
  assert.equal(standingOf(prepared, REALISTIC).proximoPasso, 'desenhar-rascunho', 'a rehearsal is no round');

  draw(prepared, blender, REALISTIC, { ensaio: [1.5, 2] });
  assert.equal(lastRequest(blender).cena.trecho.ate, 2 * FRAME_RATE, 'the last frame seen');
  write(prepared.video, scriptOf(REALISTIC), 'raise RuntimeError\n');
  assert.equal(animar(prepared, blender, { cenas: [REALISTIC], ensaio: [0, 1] }).reason, 'blender-failed');
  assert.deepEqual(registroOf(prepared).ensaios.map(({ trecho }) => trecho), [[0.5, 1.5], [1.5, 2]]);
  assert.equal(fs.readdirSync(path.dirname(cena.pasta)).some((name) => /^[0-9a-f]+$/.test(name)), false, 'its frames are taken away, whatever happened');
});

test('no shot is drawn in motion before its model is held against the Dossiê, and stills and rehearsals always are', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  const asked = () => animar(prepared, blender, { cenas: [REALISTIC], rascunho: true });
  fs.rmSync(inVideo(prepared, conferenceFile));

  const missing = asked();
  assert.deepEqual([missing.drawn, missing.reason, missing.arquivo, missing.problemas], [false, 'model-not-checked', conferenceFile, []]);
  assert.deepEqual(missing.faltam.map(({ afirmacao }) => afirmacao), ['a01', 'a02', 'a04'], 'what says how it looks, and not the hour of the party');
  draw(prepared, blender, REALISTIC, { prova: true });
  draw(prepared, blender, REALISTIC, { ensaio: [0, 1] });

  writeConference(prepared);
  assert.equal(asked().drawn, true);
  judge(prepared, REALISTIC, 'rascunho');
  writeConference(prepared, { ...conference(), fora: { ...conference().fora, a03: 'não é do barco' } });
  assert.equal(asked().reason, 'same-as-draft', 'the file is no part of the model');
});

test('a shot approved before there was a conference draws its clip from the same draft once the file is written', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  reachClip(prepared, blender, REALISTIC);
  fs.rmSync(inVideo(prepared, conferenceFile));
  assert.equal(animar(prepared, blender, { cenas: [REALISTIC] }).reason, 'model-not-checked');

  writeConference(prepared);

  assert.equal(draw(prepared, blender, REALISTIC).arquivo, 'animacoes/02_barco.mp4');
});

test('the conference names each part whose colour, size, number or era is not what the Dossiê says', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  const problemsWith = (index, change) => {
    const { itens, fora } = conference();
    Object.assign(itens[index], change);
    writeConference(prepared, { itens, fora });
    const out = animar(prepared, blender, { cenas: [EXPLANATORY], rascunho: true });
    assert.equal(out.reason, 'model-not-checked', JSON.stringify(change));
    return out.problemas.join('\n');
  };

  assert.match(problemsWith(0, { modelo: 30 }), /casco, de ponta a ponta \(medida\): the Dossiê says 24 m and the model has 30: correct the model/);
  assert.match(problemsWith(0, { unidade: undefined }), /unidade/);
  assert.match(problemsWith(1, { modelo: '#C1272D' }), /casco \(cor\): #C1272D is in no script of the model/);
  assert.match(problemsWith(1, { modelo: 'vermelho' }), /as #RRGGBB, the name of a colour of the Kit/);
  assert.match(problemsWith(1, { modelo: ['#F2F0EA'] }), /as #RRGGBB, the name of a colour of the Kit/);
  assert.match(problemsWith(1, { modelo: 'destaque' }), /destaque is in no script of the model/);
  assert.match(problemsWith(1, { modelo: '#C8552A' }), /the Dossiê says "O casco era pintado de branco.*" and the model has #C8552A: correct the model/);
  assert.match(problemsWith(1, { afirmacao: 'a99' }), /the Dossiê has no claim a99/);
  assert.match(problemsWith(2, { base: undefined }), /name the claim it comes from/);
  assert.match(problemsWith(2, { afirmacao: 'a04', dossie: 2, modelo: 3 }), /the Dossiê says 2 and the model has 3/);
  assert.match(problemsWith(2, { afirmacao: 'a04', dossie: [2, 3], modelo: 4 }), /the Dossiê says 2 to 3 and the model has 4/);
  assert.match(problemsWith(2, { afirmacao: 'a04', dossie: [2, null], modelo: 1 }), /the Dossiê says 2 or more and the model has 1/);
  assert.match(problemsWith(2, { afirmacao: 'a04', dossie: [null, null], modelo: 1 }), /with null for an end it leaves open/);
  assert.match(problemsWith(3, { aspecto: 'medida', modelo: 6, unidade: 'm' }), /no item says the epoca of anything in the model/);
  assert.match(problemsWith(3, { aspecto: 'forma' }), /aspecto must be one of/);
  assert.deepEqual(blender.requests(), []);

  const missingWith = (content) => {
    writeConference(prepared, content);
    return animar(prepared, blender, { cenas: [EXPLANATORY], rascunho: true }).faltam.map(({ afirmacao, aspectos }) => [afirmacao, aspectos]);
  };
  const { itens, fora } = conference();
  assert.deepEqual(missingWith({ itens }), [['a04', ['quantidade', 'medida']]]);
  const era = itens.map((item) => (item.aspecto === 'cor' ? { ...item, afirmacao: undefined, base: 'fotografia' } : item));
  assert.deepEqual(missingWith({ itens: [...era, { parte: 'casco', aspecto: 'epoca', afirmacao: 'a02', dossie: 'branco', modelo: 'branco' }], fora }), [['a02', ['cor']]], 'a colour is answered by a colour');
  write(prepared.video, conferenceFile, '{"itens": [');
  assert.equal(animar(prepared, blender, { cenas: [EXPLANATORY], rascunho: true }).reason, 'model-not-checked');
});

test('the registry keeps the time of every drawing and the cost of every run, and adds them up', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  draw(prepared, blender, REALISTIC, { prova: true });
  draw(prepared, blender, REALISTIC, { ensaio: [0, 1] });
  const { arquivo } = draw(prepared, blender, REALISTIC, { rascunho: true });
  const registered = (more) => registrarAnimador(prepared, { cenas: [REALISTIC], custo: { tokens: 90000, segundos: 800 }, ...more });

  assert.equal(registered().recorded, true);
  registrarCritica(prepared, { ...critique(arquivo, 'rascunho', 'luz'), custo: { tokens: 1200, segundos: 40 } });
  registrarCritica(prepared, critique(arquivo, 'rascunho', 'fatos'));

  const registro = registroOf(prepared);
  for (const drawn of [registro.provas, registro.ensaios, registro.rascunhos]) assert.ok(drawn.length === 1 && drawn[0].segundosDeRender >= 0, JSON.stringify(drawn));
  assert.deepEqual(registro.trabalhos[0].cenas, [{ cena: REALISTIC, arquivo }]);
  const { gasto } = andamento(prepared);
  assert.deepEqual([gasto.animador, gasto.criticos], [{ tokens: 90000, segundos: 800 }, { tokens: 1200, segundos: 40 }]);
  assert.deepEqual(spentOn({
    ...registro, provas: [{ segundosDeRender: 21.4 }, { segundosDeRender: 30.2 }], ensaios: [], rascunhos: [{ segundosDeRender: 360 }], animacoes: [{}, { segundosDeRender: 3660 }],
  }).segundosDeRender, {
    provas: 52, ensaios: 0, rascunhos: 360, clipes: 3660,
  });

  for (const wrong of [{ cenas: [1] }, { cenas: [] }, { custo: { tokens: 1 } }, { custo: undefined }, { nota: 1 }]) {
    assert.deepEqual([registered(wrong).recorded, registered(wrong).reason], [false, 'invalid-cost'], JSON.stringify(wrong));
  }
});

test('a record of the rounds begun before the rehearsals goes on as it was', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  draw(prepared, blender, EXPLANATORY, { rascunho: true });
  judge(prepared, EXPLANATORY, 'rascunho');
  const { rascunhos, criticas, animacoes } = registroOf(prepared);
  const old = rascunhos.map(({ segundosDeRender, ...drawing }) => drawing);
  write(prepared.video, 'animacoes/animacoes.json', JSON.stringify({ schemaVersion: 1, rascunhos: old, criticas, animacoes }));

  assert.equal(standingOf(prepared, EXPLANATORY).proximoPasso, 'nova-execucao');
  assert.equal(andamento(prepared).gasto.segundosDeRender.rascunhos, 0);
  evolve(prepared, EXPLANATORY);
  draw(prepared, blender, EXPLANATORY, { rascunho: true });
  draw(prepared, blender, EXPLANATORY);
  assert.equal(judge(prepared, EXPLANATORY, 'clipe').proximoPasso, 'receber');
});

test('two trials of one still with other samples stay side by side', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  const trial = (amostras) => draw(prepared, blender, REALISTIC, { prova: [0.5], inteira: true, amostras }).provas[0].arquivo;

  const files = [trial(48), trial(192)];

  assert.deepEqual(files, ['48', '192'].map((samples) => `animacoes/${MODEL}/provas/cena-02-inteira-${samples}-1.png`));
  for (const file of files) assert.ok(isThere(prepared, file));
});

test('the Blender of Windows is given the Windows name of a file nobody wrote yet, or none at all', { skip: process.platform === 'win32' }, () => {
  const bin = newTemporaryFolder('estudio wslpath ');
  // Like wslpath: only what exists has a Windows name.
  fs.writeFileSync(path.join(bin, 'wslpath'), '#!/bin/sh\n[ -e "$2" ] || exit 1\nprintf \'%s\\n\' "\\\\\\\\wsl.localhost\\\\Ubuntu$(printf %s "$2" | tr / \'\\\\\')"\n', { mode: 0o755 });
  const folder = newTemporaryFolder('estudio quadros ');
  const before = process.env.PATH;
  process.env.PATH = `${bin}:${before}`;
  try {
    const nameOf = (file) => pathForBlender({ programa: '/mnt/f/Blender/blender.exe' }, file, { platform: 'linux' });
    assert.equal(nameOf(path.join(folder, 'inteiro.png')), `\\\\wsl.localhost\\Ubuntu${folder.replaceAll('/', '\\')}\\inteiro.png`);
    assert.equal(nameOf(path.join(folder, 'nada', 'inteiro.png')), null);
    assert.equal(pathForBlender({ programa: 'blender' }, '/x/y.png', { platform: 'linux' }), '/x/y.png');
  } finally {
    process.env.PATH = before;
  }
});

test('a judgement names its look, its file and points the studio can act on, and its verdict follows from them', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  draw(prepared, blender, REALISTIC, { rascunho: true });
  draw(prepared, blender, EXPLANATORY, { rascunho: true });
  const [realistic, maquette] = [REALISTIC, EXPLANATORY].map((cena) => lastFileOf(prepared, cena, 'rascunho'));
  const good = critique(realistic, 'rascunho', 'luz', [point(REALISTIC)]);
  const refused = (change) => {
    const out = registrarCritica(prepared, { ...good, ...change });
    assert.deepEqual([out.recorded, out.reason], [false, 'invalid-critique'], JSON.stringify(change));
    return out.message;
  };

  assert.match(refused({ etapa: 'prova' }), /etapa/);
  assert.match(refused({ olhar: 'cor' }), /olhar must be one of: movimento, fatos, luz/);
  assert.match(refused({ etapa: 'clipe' }), /clipe\.mp4 is not a clipe that animar drew/);
  assert.match(refused({ arquivos: [] }), /arquivos must list/);
  assert.match(refused({ arquivos: ['ativos/porto.mp4'], pontos: [] }), /ativos\/porto\.mp4 is not a rascunho/);
  assert.match(refused({ cenas: [REALISTIC] }), /cenas is not a field/);
  assert.match(refused({ arquivos: [maquette], pontos: [], veredito: 'aprovado' }), /cena 4 is explicativa: it is judged with fatos/);
  assert.match(refused({ pontos: [point(EXPLANATORY)] }), /pontos must list/);
  assert.match(refused({ pontos: [point(REALISTIC, { codigo: 'feio' })] }), /codigo/);
  assert.match(refused({ pontos: [point(REALISTIC, { peso: 'grave' })] }), /peso/);
  assert.match(refused({ veredito: 'aprovado' }), /veredito must be reprovado/);
  assert.match(refused({ pontos: [] }), /veredito must be aprovado/);
  assert.match(refused({ naoConferido: 'nada' }), /naoConferido/);
  assert.match(refused({ nota: 9 }), /nota is not a field/);
  assert.match(refused({ custo: { tokens: -1, segundos: 3 } }), /custo/);
  assert.equal(registrarCritica(prepared, { ...good, custo: { tokens: 1200, segundos: 40 } }).recorded, true);
  assert.deepEqual(registroOf(prepared).criticas.map(({ olhar, veredito, custo }) => [olhar, veredito, custo.tokens]), [['luz', 'reprovado', 1200]]);
});

test('Cycles is refused where Blender finds no graphics card, and EEVEE says it named none', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender({ card: null });

  assert.equal(animar(prepared, blender, { cenas: [REALISTIC], rascunho: true }).reason, 'no-graphics-card');
  assert.match(animar(prepared, blender, { cenas: [EXPLANATORY], rascunho: true }).aviso, /named no graphics card/);
});

test('nothing is drawn with too little memory free, and the answer says how much there is', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender({ freeRamMb: 1800 });

  const out = animar(prepared, blender, { cenas: [REALISTIC], prova: true });

  assert.deepEqual([out.reason, out.livreMb, out.precisaMb], ['low-memory', 1800, 2500]);
  assert.deepEqual(blender.requests(), []);
  assert.equal(freeRamForBlender({ programa: '/mnt/f/Blender/blender.exe' }, { env: { ESTUDIO_FREE_RAM_MB: '4000' }, platform: 'linux' }), 4000);
});

test('animar refuses, drawing nothing, what it cannot draw', () => {
  const blender = standInBlender();
  const ready = videoComAnimacoes();
  assert.equal(animar(videoComAnimacoes({ approved: false }), blender, { cenas: [REALISTIC], prova: true }).reason, 'plano-not-approved');
  const other = animar(ready, blender, { cenas: [1], prova: true });
  assert.deepEqual([other.reason, other.cena, other.tipo], ['not-animacao-shot', 1, 'arquivo']);
  assert.deepEqual(animar(videoComAnimacoes({ scripts: false }), blender, { cenas: [REALISTIC], prova: true }).arquivos, [`animacoes/${MODEL}/modelo.py`, scriptOf(REALISTIC)]);
  assert.equal(animar(ready, blender, { cenas: [REALISTIC], rascunho: true }, { ESTUDIO_BLENDER: '/nenhum/blender' }).reason, 'no-blender');
  for (const request of [
    {}, { cenas: [] }, { cenas: [2, 2] }, { cenas: ['2'] }, { cenas: [2], prova: 'sim' }, { cenas: [2], modelo: 'barco' }, { cenas: [2], prova: true, rascunho: true },
    { cenas: [2], motor: 'octane' }, { cenas: [2], inteira: true }, { cenas: [2], amostras: 100 }, { cenas: [2], rascunho: true, amostras: 96 }, { cenas: [2], prova: true, amostras: 96 },
    { cenas: [2], ensaio: true }, { cenas: [2], ensaio: [1] }, { cenas: [2], ensaio: [1.5, 0.5] }, { cenas: [2], ensaio: [0, 0.02] }, { cenas: [2], ensaio: [1.5, 2.1] }, { cenas: [2], ensaio: [-1, 1] }, { cenas: [2, 4], ensaio: [0, 1] },
    { cenas: [2], ensaio: [0, 1], prova: true }, { cenas: [2], ensaio: [0, 1], rascunho: true }, { cenas: [2], ensaio: [0, 1], amostras: 48 }, { cenas: [2], ensaio: [5, 9] },
  ]) assert.equal(animar(ready, blender, request).reason, 'invalid-request', JSON.stringify(request));
  assert.deepEqual(blender.requests(), []);
});

test('a script Blender cannot run comes back with its own message, and the shots drawn before it stay', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  write(prepared.video, scriptOf(EXPLANATORY), 'raise RuntimeError\n');

  const out = animar(prepared, blender, { cenas: [REALISTIC, EXPLANATORY], rascunho: true });

  assert.deepEqual([out.drawn, out.reason, out.cena], [false, 'blender-failed', EXPLANATORY]);
  assert.match(out.message, /no object named mastro/);
  assert.deepEqual(out.cenas.map(({ cena }) => cena), [REALISTIC]);
  assert.equal(registroOf(prepared).rascunhos.length, 1);
});

test('no animation is drawn while another render runs on the same Estúdio, and a Blender left alone is told to stop', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  const lock = renderLockFile(prepared.dir);
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  fs.writeFileSync(lock, `${process.pid}\n`);

  const out = animar(prepared, blender, { cenas: [REALISTIC], rascunho: true });

  assert.deepEqual([out.drawn, out.reason], [false, 'render-running']);
  assert.ok(out.message.includes(String(process.pid)), out.message);
  assert.deepEqual(blender.requests(), []);
  const [abandoned, running] = [`pedido-${NOBODY}.json`, `pedido-${process.pid}.json`].map((name) => path.join(blender.work, name));
  fs.mkdirSync(blender.work, { recursive: true });
  for (const file of [abandoned, running]) fs.writeFileSync(file, '{}');
  assert.equal(animar(prepared, blender, { cenas: [REALISTIC], prova: true }).drawn, true, 'a still is no render');
  assert.deepEqual([fs.existsSync(abandoned), fs.existsSync(running)], [false, true]);
});

test('with the real ffmpeg, the frames become a silent clip of that length and one sheet', needsFfmpeg, () => {
  const pasta = newTemporaryFolder('estudio quadros ');
  for (let frame = 1; frame <= 12; frame += 1) solidImage(path.join(pasta, `${String(frame).padStart(4, '0')}.png`), '#2050A0', '320x180');
  const [clip, sheet] = [path.join(pasta, 'saida', 'clipe.mp4'), path.join(pasta, 'saida', 'folha.jpg')];

  assert.equal(encodeClip(tools, { quadros: 12 }, { pasta, target: clip }), null);
  assert.match(encodeClip(tools, { quadros: 13 }, { pasta, target: clip }), /the clip has 12 frames and the shot needs 13/);
  assert.deepEqual(contactSheet(tools, { noQuadro: 10 }, { pasta, target: sheet }).momentos.length, 10);

  assert.deepEqual(streamsOf(clip).map(({ codec_type: type, nb_frames: frames }) => [type, Number(frames)]), [['video', 12]]);
  assert.ok(fs.existsSync(sheet));
});

test('with the real ffmpeg, the frames of a stretch are numbered again and last what the stretch lasts', needsFfmpeg, () => {
  const pasta = newTemporaryFolder('estudio trecho ');
  for (let frame = 31; frame <= 61; frame += 3) solidImage(path.join(pasta, `${String(frame).padStart(4, '0')}.png`), '#2050A0', '320x180');
  const clip = path.join(pasta, 'saida', 'ensaio.mp4');

  numberFrames(pasta);

  assert.equal(encodeClip(tools, { quadros: 11 }, { pasta, target: clip, fps: 10 }), null);
  const [video] = streamsOf(clip);
  assert.deepEqual([Number(video.nb_frames), Math.round(Number(video.duration) * 10)], [11, 11]);
});

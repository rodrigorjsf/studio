import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  EXPLANATORY, MODEL, REALISTIC, SHOTS, andamento, animar, critique, draw, evolve, judge, point, reachClip, readPlanoOf, receber, registrarCritica, registroOf, scriptOf, standingOf, videoComAnimacoes, write,
} from './support/animacao.mjs';
import { writePlano } from './support/construcao.mjs';
import { cleanup, runWithEnv } from './support/narrado.mjs';
import { standInBlender } from './support/stand-in-blender.mjs';
import { needsFfmpeg, solidImage, streamsOf, tools } from './support/tools.mjs';
import { contactSheet, encodeClip } from '../plugin/estudio/scripts/lib/animacao-desenho.mjs';
import { freeRamForBlender, installFoldersIn } from '../plugin/estudio/scripts/lib/blender.mjs';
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
  assert.deepEqual([meia, amostras, cena.quadros, cena.inteiro.amostras], [true, 24, 2 * FRAME_RATE + ARRIVAL_FRAMES, 96]);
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
  assert.deepEqual([drawn.arquivo, drawn.amostras, drawn.placa, drawn.reaproveitada], ['animacoes/02_barco.mp4', 96, CARD, false]);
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

test('a maquette is drawn as a draft once, and its new execution is the clip', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  draw(prepared, blender, EXPLANATORY, { rascunho: true });
  assert.deepEqual(judge(prepared, EXPLANATORY, 'rascunho'), { cena: EXPLANATORY, proximoPasso: 'nova-execucao', desenhar: 'clipe' });
  assert.equal(animar(prepared, blender, { cenas: [EXPLANATORY] }).reason, 'same-as-draft');

  evolve(prepared, EXPLANATORY);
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
  assert.equal(draw(prepared, blender, EXPLANATORY).arquivo, 'animacoes/04_barco_v2.mp4');
  assert.ok(isThere(prepared, 'animacoes/04_barco.mp4'), 'the clip a version already shows stays');
});

test('a clip rejected for its noise is drawn from the same scripts with more samples', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  reachClip(prepared, blender, REALISTIC);
  draw(prepared, blender, REALISTIC, { amostras: 48 });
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
  assert.deepEqual([refused.reason, refused.passo], ['clip-not-approved', { proximoPasso: 'nova-execucao', desenhar: 'clipe', tempoMudou: true }]);
});

test('a Short shows a clip of its long Vídeo as ready, with no rounds of its own', () => {
  const cenas = structuredClone(SHOTS);
  cenas[3].ativo = 'animacoes/04_barco.mp4';
  const prepared = videoComAnimacoes({ cenas, scripts: false });

  const standing = standingOf(prepared, EXPLANATORY);

  assert.deepEqual([standing.proximoPasso, standing.arquivo, standing.reaproveitada], ['pronta', 'animacoes/04_barco.mp4', true]);
});

test('a judgement names its look, its file and points the studio can act on, and its verdict follows from them', () => {
  const prepared = videoComAnimacoes();
  const blender = standInBlender();
  draw(prepared, blender, REALISTIC, { rascunho: true });
  draw(prepared, blender, EXPLANATORY, { rascunho: true });
  const good = critique(REALISTIC, 'rascunho', 'luz', [point(REALISTIC)]);
  const refused = (change) => {
    const out = registrarCritica(prepared, { ...good, ...change });
    assert.deepEqual([out.recorded, out.reason], [false, 'invalid-critique'], JSON.stringify(change));
    return out.message;
  };

  assert.match(refused({ etapa: 'prova' }), /etapa/);
  assert.match(refused({ olhar: 'cor' }), /olhar must be one of: movimento, fatos, luz/);
  assert.match(refused({ etapa: 'clipe' }), /cena 2 has no clipe to judge/);
  assert.match(refused({ cenas: [1], pontos: [] }), /cena 1 has no rascunho/);
  assert.match(refused({ cenas: [EXPLANATORY], pontos: [], veredito: 'aprovado' }), /cena 4 is explicativa: it is judged with fatos/);
  assert.match(refused({ pontos: [point(EXPLANATORY)] }), /pontos must list/);
  assert.match(refused({ pontos: [point(REALISTIC, { codigo: 'feio' })] }), /codigo/);
  assert.match(refused({ pontos: [point(REALISTIC, { peso: 'grave' })] }), /peso/);
  assert.match(refused({ veredito: 'aprovado' }), /veredito must be reprovado/);
  assert.match(refused({ pontos: [] }), /veredito must be aprovado/);
  assert.match(refused({ naoConferido: 'nada' }), /naoConferido/);
  assert.match(refused({ nota: 9 }), /nota is not a field/);
  assert.match(refused({ custo: { tokens: -1, segundos: 3 } }), /custo/);
  assert.equal(registrarCritica(prepared, { ...good, custo: { tokens: 1200, segundos: 40 } }).recorded, true);
  assert.deepEqual(registroOf(prepared).criticas.map(({ olhar, veredito }) => [olhar, veredito]), [['luz', 'reprovado']]);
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

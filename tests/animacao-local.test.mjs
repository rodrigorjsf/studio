import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROJETO, VIDEO, planoNarrado, prepararVideo, writePlano, writeQuadros,
} from './support/construcao.mjs';
import { canalAprovado, cleanup, runWithEnv } from './support/narrado.mjs';
import { standInBlender } from './support/stand-in-blender.mjs';
import { needsFfmpeg, streamsOf, tools } from './support/tools.mjs';
import { installFoldersIn } from '../plugin/estudio/scripts/lib/blender.mjs';
import { renderLockFile } from '../plugin/estudio/scripts/lib/render-lock.mjs';

after(cleanup);

const APPROVED_AT = '2026-11-30T12:00:00.000Z';
const FRAME_RATE = 30;
const ARRIVAL_FRAMES = 18;
const MODEL = 'barco';
const FIRST = 2;
const SECOND = 4;
const DOCUMENTS = [
  { tipo: 'arquivo', inicio: 0, fim: 1, visual: 'o porto', fonte: 'wikimedia-commons', busca: 'porto', gatilho: { indice: 0, palavra: 'palavra0' } },
  { tipo: 'animacao', inicio: 1, fim: 3, visual: 'o barco de lado', demonstra: 'o peso sobe', modelo: MODEL, gatilho: { indice: 2, palavra: 'palavra2' } },
  { tipo: 'cartao', inicio: 3, fim: 4, visual: 'a data', texto: 'Dia 1', gatilho: { indice: 6, palavra: 'palavra6' } },
  { tipo: 'animacao', inicio: 4, fim: 6, visual: 'o barco inclina', demonstra: 'o barco vira', modelo: MODEL, gatilho: { indice: 8, palavra: 'palavra8' } },
];

function write(video, file, content) {
  const target = path.join(video, ...file.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

function videoComAnimacao({ approved = true, scripts = true, cenas = DOCUMENTS } = {}) {
  const prepared = prepararVideo(canalAprovado(PROJETO), {
    duracao: 6, status: 'Construção', kit: { canal: { template: { planosPorMinuto: 40, loudnessLufs: -16 } }, movimento: { entradaMs: 300 } },
  });
  writeQuadros(prepared.video);
  const plano = planoNarrado({ ...prepared, cenas: structuredClone(cenas) });
  writePlano(prepared.video, approved ? { ...plano, aprovadoEm: APPROVED_AT, quadrosAprovadosEm: APPROVED_AT } : plano);
  if (scripts) {
    write(prepared.video, `animacoes/${MODEL}/modelo.py`, 'def montar(palco): pass\n');
    for (const cena of [FIRST, SECOND]) write(prepared.video, `animacoes/${MODEL}/cena-0${cena}.py`, `def animar(palco): pass  # ${cena}\n`);
  }
  return prepared;
}

const animar = (prepared, blender, request, environment = {}) => runWithEnv(
  { ...blender.environment, ...environment }, 'animar', prepared.dir, PROJETO, VIDEO, tools.ffmpeg ?? 'ffmpeg', tools.ffprobe ?? 'ffprobe', JSON.stringify(request),
).out;

const registroOf = (video) => JSON.parse(fs.readFileSync(path.join(video, 'animacoes', 'animacoes.json'), 'utf8'));

const registrarCritica = (prepared, critique) => runWithEnv({}, 'registrar-critica-3d', prepared.dir, PROJETO, VIDEO, JSON.stringify(critique)).out;

const critiqueOf = (cenas, more = {}) => ({
  veredito: 'reprovado', cenas, pontos: cenas.map((cena) => ({ cena, codigo: 'luz', ponto: `a cena ${cena} está sem sombra de contato` })), ...more,
});

const evolve = ({ video }, cena, body = 'pass') => write(video, `animacoes/${MODEL}/cena-0${cena}.py`, `def animar(palco): ${body}  # ${cena}, segunda execução\n`);

// The draft, its judgement and the scripts evolved from it: what every clip of the edit needs first.
function judgedDraft(prepared, blender, cenas) {
  assert.equal(animar(prepared, blender, { cenas, rascunho: true }).drawn, true);
  assert.equal(registrarCritica(prepared, critiqueOf(cenas)).recorded, true);
  cenas.forEach((cena) => evolve(prepared, cena));
}

test('an animacao shot needs what it demonstrates and the model it uses', () => {
  const cenas = structuredClone(DOCUMENTS);
  delete cenas[1].demonstra;
  cenas[3].modelo = 'O Barco';
  const prepared = videoComAnimacao({ cenas });

  const { out } = runWithEnv({}, 'plano', prepared.dir, PROJETO, VIDEO);

  assert.equal(out.problemas.plano.length, 2, JSON.stringify(out.problemas));
  assert.match(out.problemas.plano[0], /^cena 2: animacao needs demonstra/);
  assert.match(out.problemas.plano[1], /^cena 4: animacao needs modelo/);
  assert.deepEqual(out.mix, { arquivo: 0.25, ia: 0, animacao: 0.5, cartao: 0.25 });
  assert.equal(out.imagensDeIa.usd, 0, 'a local animation is never priced');
});

test('animacao-local says whether this computer has a Blender the studio can use', needsFfmpeg, () => {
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

test('the stills are drawn first, with the Kit colours and the words said during the shot, and no clip is made', needsFfmpeg, () => {
  const prepared = videoComAnimacao();
  const blender = standInBlender();

  const out = animar(prepared, blender, { cenas: [FIRST], prova: true });

  assert.equal(out.drawn, true, JSON.stringify(out));
  assert.deepEqual(out.cenas[0].provas.map(({ arquivo }) => arquivo), [1, 2, 3].map((n) => `animacoes/barco/provas/cena-02-${n}.png`));
  out.cenas[0].provas.forEach(({ arquivo }) => assert.ok(fs.existsSync(path.join(prepared.video, arquivo)), arquivo));
  const [{ request, args }] = blender.requests();
  assert.ok(args.includes('--factory-startup') && args.includes('--offline-mode'), args.join(' '));
  assert.deepEqual([request.largura, request.altura, request.fps], [1920, 1080, FRAME_RATE]);
  assert.match(request.cores.fundo, /^#[0-9A-F]{6}$/i);
  assert.deepEqual(request.cenas[0].palavras.map(({ indice, s }) => [indice, s]), [[2, 0], [3, 0.5], [4, 1], [5, 1.5]]);
  assert.equal(fs.readdirSync(path.join(prepared.video, 'animacoes')).some((name) => name.endsWith('.mp4')), false);
});

test('each shot becomes a muted clip as long as its scene and the longest arrival after it, from one model', needsFfmpeg, () => {
  const prepared = videoComAnimacao();
  const blender = standInBlender();
  judgedDraft(prepared, blender, [FIRST, SECOND]);

  const out = animar(prepared, blender, { cenas: [FIRST, SECOND] });

  assert.equal(out.drawn, true, JSON.stringify(out));
  assert.deepEqual(out.cenas.map(({ cena, arquivo, reaproveitada }) => [cena, arquivo, reaproveitada]), [
    [FIRST, 'animacoes/02_barco.mp4', false], [SECOND, 'animacoes/04_barco.mp4', false],
  ]);
  const streams = streamsOf(path.join(prepared.video, 'animacoes', '02_barco.mp4'));
  assert.deepEqual(streams.map(({ codec_type: type }) => type), ['video']);
  assert.equal(Number(streams[0].nb_frames), 2 * FRAME_RATE + ARRIVAL_FRAMES);
  assert.equal(new Set(blender.requests().map(({ request }) => request.blend)).size, 1, 'the shots open one model file');
  assert.deepEqual(registroOf(prepared.video).animacoes.map(({ cena, blender: version, placa }) => [cena, version, placa]), [
    [FIRST, '5.3.1', 'NVIDIA GeForce RTX 3060 (OPTIX)'], [SECOND, '5.3.1', 'NVIDIA GeForce RTX 3060 (OPTIX)'],
  ]);
  assert.ok(out.cenas.every(({ folha }) => fs.existsSync(path.join(prepared.video, folha))), 'the finished clip has a sheet to look at');
});

test('the draft is the whole movement at half size, on a clip and on one sheet of its moments', needsFfmpeg, () => {
  const prepared = videoComAnimacao();
  const blender = standInBlender();

  const out = animar(prepared, blender, { cenas: [FIRST], rascunho: true, motor: 'cycles' });

  assert.equal(out.drawn, true, JSON.stringify(out));
  const [draft] = out.cenas;
  assert.deepEqual([draft.arquivo, draft.folha], [`animacoes/${MODEL}/rascunho/cena-02.mp4`, `animacoes/${MODEL}/rascunho/cena-02.jpg`]);
  assert.deepEqual([draft.momentos.length, draft.momentos[0], draft.momentos.at(-1) < draft.segundos], [12, 0, true]);
  const [{ request }] = blender.requests();
  assert.deepEqual([request.motor, request.meia, request.cenas[0].quadros], ['cycles', true, 2 * FRAME_RATE + ARRIVAL_FRAMES]);
  assert.deepEqual(registroOf(prepared.video).rascunhos.map(({ cena, arquivo }) => [cena, arquivo]), [[FIRST, draft.arquivo]]);
});

test('no clip is drawn before the Crítico de 3D judged its draft, nor from the scripts of that draft', needsFfmpeg, () => {
  const prepared = videoComAnimacao();
  const blender = standInBlender();
  const clip = () => animar(prepared, blender, { cenas: [FIRST] });

  assert.deepEqual([clip().reason, clip().cena], ['draft-not-judged', FIRST]);
  animar(prepared, blender, { cenas: [FIRST], rascunho: true });
  assert.equal(clip().reason, 'draft-not-judged');
  const judged = registrarCritica(prepared, critiqueOf([FIRST], { naoConferido: ['o som'], custo: { tokens: 1200, segundos: 40 } }));
  assert.deepEqual([judged.recorded, judged.veredito, judged.pontos], [true, 'reprovado', 1]);
  assert.equal(clip().reason, 'same-as-draft');
  assert.equal(blender.requests().length, 1, 'only the draft was drawn');

  evolve(prepared, FIRST);
  assert.equal(clip().drawn, true);
  assert.deepEqual(registroOf(prepared.video).criticas.map(({ veredito, naoConferido }) => [veredito, naoConferido]), [['reprovado', ['o som']]]);
});

test('an approved draft is evolved as well: its judgement names what to improve in every shot', needsFfmpeg, () => {
  const prepared = videoComAnimacao();
  animar(prepared, standInBlender(), { cenas: [FIRST], rascunho: true });
  const refused = (critique) => {
    const out = registrarCritica(prepared, critique);
    assert.deepEqual([out.recorded, out.reason], [false, 'invalid-critique'], JSON.stringify(critique));
    return out.message;
  };

  assert.match(refused(critiqueOf([FIRST], { veredito: 'aprovado', pontos: [] })), /cena 2 has no point/);
  assert.match(refused(critiqueOf([SECOND])), /cena 4 has no draft/);
  assert.match(refused(critiqueOf([FIRST], { veredito: 'bom' })), /veredito/);
  assert.match(refused(critiqueOf([FIRST], { nota: 9 })), /nota is not a field/);
  assert.match(refused(critiqueOf([FIRST], { naoConferido: 'nada' })), /naoConferido/);
  assert.equal(registrarCritica(prepared, critiqueOf([FIRST], { veredito: 'aprovado' })).recorded, true);
});

test('Cycles is refused where Blender finds no graphics card', needsFfmpeg, () => {
  const prepared = videoComAnimacao();
  const blender = standInBlender({ card: null });

  assert.equal(animar(prepared, blender, { cenas: [FIRST], rascunho: true, motor: 'cycles' }).reason, 'no-graphics-card');
  assert.equal(animar(prepared, blender, { cenas: [FIRST], rascunho: true }).drawn, true, 'EEVEE always draws on the card');
});

test('a shot whose scripts did not change is not drawn again, and a changed one gets a file of its own', needsFfmpeg, () => {
  const prepared = videoComAnimacao();
  const blender = standInBlender();
  judgedDraft(prepared, blender, [FIRST]);
  animar(prepared, blender, { cenas: [FIRST] });

  const again = animar(prepared, blender, { cenas: [FIRST] });
  assert.deepEqual(again.cenas.map(({ arquivo, reaproveitada }) => [arquivo, reaproveitada]), [['animacoes/02_barco.mp4', true]]);
  assert.equal(blender.requests().length, 2, 'the draft and the clip');

  write(prepared.video, `animacoes/${MODEL}/cena-02.py`, 'def animar(palco): palco.look("noite")\n');
  const redone = animar(prepared, blender, { cenas: [FIRST] });
  assert.equal(redone.cenas[0].arquivo, 'animacoes/02_barco_v2.mp4');
  assert.ok(fs.existsSync(path.join(prepared.video, 'animacoes', '02_barco.mp4')), 'the clip a version already shows stays');
});

test('animar refuses, drawing nothing, what it cannot draw', needsFfmpeg, () => {
  const blender = standInBlender();
  const ready = videoComAnimacao();
  assert.equal(animar(videoComAnimacao({ approved: false }), blender, { cenas: [FIRST] }).reason, 'plano-not-approved');
  assert.deepEqual([animar(ready, blender, { cenas: [1] })].map(({ reason, cena, tipo }) => [reason, cena, tipo]), [['not-animacao-shot', 1, 'arquivo']]);
  assert.deepEqual(animar(videoComAnimacao({ scripts: false }), blender, { cenas: [FIRST] }).arquivos, ['animacoes/barco/modelo.py', 'animacoes/barco/cena-02.py']);
  assert.equal(animar(ready, blender, { cenas: [FIRST], rascunho: true }, { ESTUDIO_BLENDER: '/nenhum/blender' }).reason, 'no-blender');
  for (const request of [{}, { cenas: [] }, { cenas: [2, 2] }, { cenas: ['2'] }, { cenas: [2], prova: 'sim' }, { cenas: [2], modelo: 'barco' }, { cenas: [2], prova: true, rascunho: true }, { cenas: [2], motor: 'octane' }]) {
    assert.equal(animar(ready, blender, request).reason, 'invalid-request', JSON.stringify(request));
  }
  assert.deepEqual(blender.requests(), []);
});

test('a script Blender cannot run comes back with its own message, and the shots drawn before it stay', needsFfmpeg, () => {
  const prepared = videoComAnimacao();
  const blender = standInBlender();
  judgedDraft(prepared, blender, [FIRST, SECOND]);
  evolve(prepared, SECOND, 'raise RuntimeError');

  const out = animar(prepared, blender, { cenas: [FIRST, SECOND] });

  assert.deepEqual([out.drawn, out.reason, out.cena], [false, 'blender-failed', SECOND]);
  assert.match(out.message, /no object named mastro/);
  assert.deepEqual(out.cenas.map(({ arquivo }) => arquivo), ['animacoes/02_barco.mp4']);
});

test('no animation is drawn while another render runs on the same Estúdio', needsFfmpeg, () => {
  const prepared = videoComAnimacao();
  const blender = standInBlender();
  judgedDraft(prepared, blender, [FIRST]);
  const lock = renderLockFile(prepared.dir);
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  fs.writeFileSync(lock, `${process.pid}\n`);

  const out = animar(prepared, blender, { cenas: [FIRST] });

  assert.deepEqual([out.drawn, out.reason], [false, 'render-running']);
  assert.ok(out.message.includes(String(process.pid)), out.message);
  assert.equal(blender.requests().length, 1, 'only the draft before it');
  assert.equal(animar(prepared, blender, { cenas: [FIRST], prova: true }).drawn, true, 'a still is no render');
});

test('receber-imagens-geradas records the clip of an animacao shot, and only a clip of animacoes', needsFfmpeg, () => {
  const prepared = videoComAnimacao();
  const blender = standInBlender();
  judgedDraft(prepared, blender, [FIRST]);
  animar(prepared, blender, { cenas: [FIRST] });
  write(prepared.video, 'gerados/02_barco.jpg', 'imagem');
  write(prepared.video, 'animacoes/02_barco.png', 'imagem');
  const receber = (files) => runWithEnv({}, 'receber-imagens-geradas', prepared.dir, PROJETO, VIDEO, JSON.stringify(files)).out;

  assert.equal(receber({ [FIRST]: 'gerados/02_barco.jpg' }).reason, 'not-generated');
  assert.equal(receber({ [FIRST]: 'animacoes/02_barco.png' }).reason, 'not-generated');
  assert.deepEqual(receber({ [FIRST]: 'animacoes/02_barco.mp4' }).escritas, [{ cena: FIRST, ativo: 'animacoes/02_barco.mp4' }]);
});

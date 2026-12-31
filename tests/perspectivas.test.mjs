// The Perspectivas are configuration: each kind of Projeto is one file of `perspectivas/`. These tests
// hold the files against the package, every command against the Recursos of each kind, and prove that
// a new kind is a new file, with no change to the others.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { checkPerspectivas } from '../scripts/lib/check-perspectivas.mjs';
import {
  answerBriefing, answerChannel, briefingOf, canalAprovado, cleanup, cli, gravadoWithVideo, pluginRoot, projetoDir, readKit, run,
} from './support/narrado.mjs';
import { elencoPronto, PROJETO, VIDEO, videoEmRoteiro } from './support/ficcao.mjs';
import {
  NOMES_COMUNS, ROTEIRO, VOZ, listarNomes,
} from './support/narracao.mjs';
import { filesUnder } from './support/files-under.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

after(cleanup);

const readPerspectiva = (name, root = pluginRoot) => JSON.parse(fs.readFileSync(path.join(root, 'perspectivas', name), 'utf8'));
const COMUM = readPerspectiva('comum.json');
const KINDS = fs.readdirSync(path.join(pluginRoot, 'perspectivas')).filter((name) => name !== 'comum.json');

function packageCopy() {
  const root = path.join(newTemporaryFolder('estudio-perspectivas-'), 'estudio');
  fs.cpSync(pluginRoot, root, { recursive: true });
  return root;
}

function errorsAfter(change) {
  const root = packageCopy();
  change(root);
  const errors = [];
  checkPerspectivas(root, 'estudio', errors);
  return errors.map((message) => message.replace('estudio: perspectivas/', ''));
}

function editPerspectiva(name, edit) {
  return (root) => {
    const perspectiva = readPerspectiva(name, root);
    edit(perspectiva);
    fs.writeFileSync(path.join(root, 'perspectivas', name), JSON.stringify(perspectiva));
  };
}

test('the Perspectivas of the package agree with its commands, personas, stages and guides', () => {
  assert.deepEqual(errorsAfter(() => {}), []);
});

const MISTAKES = [
  ['a persona nobody placed', editPerspectiva('gravado.json', (p) => delete p.foraDoFluxo['animador-3d']), /^gravado\.json does not say whether the persona animador-3d is in its flow/],
  ['a persona left out with no reason', editPerspectiva('gravado.json', (p) => { p.foraDoFluxo['animador-3d'] = ''; }), /^gravado\.json leaves the persona animador-3d out without a reason/],
  ['a persona both in and out', editPerspectiva('narrado.json', (p) => { p.foraDoFluxo.finalizador = 'no'; }), /^narrado\.json has the persona finalizador both in a stage and in foraDoFluxo/],
  ['a persona that does not exist', editPerspectiva('narrado.json', (p) => p.etapas[0].fazem.push('fantasma')), /^narrado\.json names the persona fantasma/],
  ['a Crítico that makes', editPerspectiva('narrado.json', (p) => p.etapas[2].fazem.push('critico-de-roteiro')), /^narrado\.json has the Crítico critico-de-roteiro making something/],
  ['an Autor that judges', editPerspectiva('narrado.json', (p) => p.etapas[2].julgam.push('motion-designer')), /^narrado\.json has motion-designer judging/],
  ['a guide that moved', editPerspectiva('gravado.json', (p) => { p.etapas[0].guia = 'skills/novo-video/SKILL.md#nowhere'; }), /^gravado\.json the stage Briefing names the guide .*#nowhere, which has no such heading/],
  ['stages out of order', editPerspectiva('narrado.json', (p) => p.etapas.reverse()), /^narrado\.json goes through its stages in another order/],
  ['a Status that does not exist', editPerspectiva('narrado.json', (p) => { p.etapas[1].status = 'Sonho'; }), /^narrado\.json has the stage Sonho/],
  ['a Recurso without the one it works on', editPerspectiva('narrado.json', (p) => { p.recursos = p.recursos.filter((id) => id !== 'canal'); }), /^narrado\.json has the Recurso narracao without canal, which it stands on/],
  ['a channel with nothing about it in the Kit', editPerspectiva('narrado.json', (p) => delete p.kit.canal), /^narrado\.json needs both or neither: the Recurso canal and the canal block/],
  ['a music folder nobody creates', editPerspectiva('narrado.json', (p) => { p.pastas = []; }), /^narrado\.json keeps its music in musica, which is not one of its pastas/],
  ['a Recurso that does not exist', editPerspectiva('narrado.json', (p) => p.recursos.push('telepatia')), /^narrado\.json has the Recurso telepatia/],
  ['a setting whose command is of another kind', editPerspectiva('gravado.json', (p) => { p.configura[1].comando = 'nova-serie'; }), /^gravado\.json configures Kit de marca with nova-serie/],
  ['a file that keeps another name', editPerspectiva('gravado.json', (p) => { p.tipo = 'gravada'; }), /^gravado\.json has the tipo gravada/],
  ['two defaults', editPerspectiva('narrado.json', (p) => { p.padrao = true; }), /needs exactly one Perspectiva with padrao true/],
  ['a command nobody classified', editPerspectiva('comum.json', (p) => p.recursos.canal.comandos.shift()), /^comum\.json does not say which Recurso the command dissecar serves/],
  ['a command listed twice', editPerspectiva('comum.json', (p) => p.comandosGerais.push('dissecar')), /^comum\.json lists the command dissecar twice/],
  ['a Recurso nobody has', editPerspectiva('comum.json', (p) => { p.recursos.vazio = { descricao: 'x', recusa: 'y', comandos: [] }; }), /^comum\.json defines the Recurso vazio, which no Perspectiva has/],
];

test('each thing a Perspectiva can forget is named by the check', () => {
  for (const [what, mistake, expected] of MISTAKES) {
    const errors = errorsAfter(mistake);
    assert.ok(errors.some((message) => expected.test(message)), `${what}: ${JSON.stringify(errors)}`);
  }
});

const VIDEO_ARGUMENTS = ['"<vídeo>"', '"<vídeo longo>"', '"<curto>"'];

function commandsWithArguments() {
  const { error } = JSON.parse(spawnSync(process.execPath, [cli], { encoding: 'utf8' }).stdout);
  return new Map(error.replace('usage: estudio.mjs ', '').split(' | ')
    .map((line) => line.match(/"<[^>]*>"|<[^>]*>|'<json>'|\S+/g))
    .map(([name, , ...args]) => [name, args.map((arg) => arg.replace(/^\[|\]$/g, ''))]));
}

const digestsOf = (dir) => Object.fromEntries(filesUnder(dir)
  .filter((file) => !file.endsWith('versoes-do-plugin.json'))
  .map((file) => [file, createHash('sha256').update(fs.readFileSync(path.join(dir, file))).digest('hex')]));

function refusesWhatItLacks(tipo, dir, projeto, video) {
  const { recursos } = readPerspectiva(`${tipo}.json`);
  const args = commandsWithArguments();
  const before = digestsOf(dir);
  const lacking = Object.entries(COMUM.recursos).filter(([id]) => !recursos.includes(id)).flatMap(([, { comandos }]) => comandos);
  const onAVideo = lacking.filter((name) => args.get(name).some((arg) => VIDEO_ARGUMENTS.includes(arg)));
  assert.ok(onAVideo.length > 0);
  for (const name of onAVideo) {
    const given = args.get(name).map((arg) => {
      if (arg === '"<projeto>"') return projeto;
      if (VIDEO_ARGUMENTS.includes(arg)) return video;
      return arg === "'<json>'" ? '{}' : 'nada';
    });
    const { code, out } = run(name, dir, ...given);
    assert.equal(code, 0, name);
    assert.equal(typeof out.reason, 'string', `${name} did not refuse a ${tipo} Vídeo: ${JSON.stringify(out)}`);
  }
  assert.deepEqual(digestsOf(dir), before, `a command refused to a ${tipo} Vídeo wrote in the Estúdio`);
}

test('every command of a Recurso a Gravado Projeto lacks refuses its Vídeo and writes nothing', () => {
  const dir = canalAprovado();
  const recording = path.join(dir, 'gravação.mp4');
  fs.writeFileSync(recording, 'x');
  gravadoWithVideo(dir, recording);
  refusesWhatItLacks('gravado', dir, 'Minha Empresa', 'Dica rápida');
});

test('every command of a Recurso a Narrado Projeto lacks refuses its Vídeo and writes nothing', () => {
  const dir = canalAprovado();
  run('novo-video', dir, 'Minutos Finais', 'O último voo');
  refusesWhatItLacks('narrado', dir, 'Minutos Finais', 'O último voo');
});

test('every command of a Recurso a Ficção Projeto lacks refuses its Vídeo and writes nothing', () => {
  refusesWhatItLacks('ficcao', videoEmRoteiro(), PROJETO, VIDEO);
});

test('no module of the CLI compares the kind of a Projeto with a name: each asks for a Recurso', () => {
  const lib = path.join(pluginRoot, 'scripts', 'lib');
  const comparing = fs.readdirSync(lib)
    .filter((file) => file.endsWith('.mjs'))
    .filter((file) => /(?:[!=]==\s*'(?:gravado|narrado|ficcao)')|(?:'(?:gravado|narrado|ficcao)'\s*[!=]==)/.test(fs.readFileSync(path.join(lib, file), 'utf8')));
  assert.deepEqual(comparing, []);
});

test('perspectivas lists the kinds a Projeto can have, with the words to offer each and how far it goes', () => {
  const { perspectivas } = run('perspectivas', '.').out;
  const kinds = KINDS.map((name) => readPerspectiva(name)).sort((a, b) => a.ordem - b.ordem);
  assert.deepEqual(perspectivas.map(({ tipo, padrao }) => ({ tipo, padrao })), kinds.map(({ tipo, padrao = false }) => ({ tipo, padrao })));
  assert.equal(perspectivas.find(({ tipo }) => tipo === 'narrado').vaiAte, 'Publicado');
  for (const { escolha } of perspectivas) assert.match(escolha, /\S/);
});

test('fluxo says who works and who judges at the stage of a Vídeo, what is configured and who stays out', () => {
  const dir = videoEmRoteiro(elencoPronto());
  const { out } = run('fluxo', dir, PROJETO, VIDEO);
  assert.equal(out.read, true);
  assert.equal(out.agora.status, 'Roteiro');
  assert.ok(out.agora.julgam.includes('critico-de-roteiro'));
  assert.ok(fs.existsSync(path.join(pluginRoot, out.agora.guia.split('#')[0])));
  assert.equal(out.configura.find(({ arquivo }) => arquivo === 'kit.json').existe, true);
  assert.match(out.foraDoFluxo['verificador-de-fatos'], /\S/);
  assert.equal(run('fluxo', dir, PROJETO).out.agora, undefined);
  assert.equal(run('fluxo', dir, 'Nenhum').out.reason, 'unknown-projeto');
  assert.equal(run('fluxo', dir, PROJETO, 'Nenhum').out.reason, 'unknown-video');
});

test('a new Perspectiva is one new file: its Projeto, interview, folders, stages, narration and refusals follow from it', () => {
  const root = packageCopy();
  const narrado = readPerspectiva('narrado.json');
  fs.writeFileSync(path.join(root, 'perspectivas', 'aula.json'), JSON.stringify({
    ...narrado,
    tipo: 'aula',
    nome: 'Aula',
    ordem: 9,
    recursos: ['canal', 'narracao', 'dossie', 'montagem'],
    pastas: [...narrado.pastas, 'personagens'],
    kit: { ...narrado.kit, formato: '1:1', entregaveis: { formatos: ['1:1'], overlays: false } },
    entrevista: ['Matéria', 'Turma'],
    configura: narrado.configura.slice(0, 2),
    etapas: narrado.etapas.filter(({ status }) => status !== 'Ideia'),
    foraDoFluxo: { ...narrado.foraDoFluxo },
  }));
  const errors = [];
  checkPerspectivas(root, 'estudio', errors);
  assert.deepEqual(errors, []);

  const inTheCopy = (...args) => JSON.parse(spawnSync(process.execPath, [path.join(root, 'scripts', 'estudio.mjs'), ...args], { encoding: 'utf8' }).stdout);
  const dir = canalAprovado();
  assert.equal(run('novo-projeto', dir, 'Física', 'aula').out.reason, 'invalid-tipo');
  assert.equal(inTheCopy('novo-projeto', dir, 'Física', 'aula').created, true);
  const projeto = projetoDir(dir, 'Física');
  assert.ok(fs.existsSync(path.join(projeto, 'personagens')));
  assert.deepEqual([...briefingOf(dir, 'Física').matchAll(/^## (.+)$/gm)].map((m) => m[1]), ['Matéria', 'Turma']);
  answerBriefing(dir, 'Física');
  answerChannel(dir, 'Física');
  const kit = inTheCopy('aprovar-kit', dir, 'Física');
  assert.equal(kit.approved, true, JSON.stringify(kit));
  assert.equal(readKit(dir, 'Física').formato, '1:1');

  assert.equal(inTheCopy('escolher-voz', dir, 'Física', JSON.stringify(VOZ)).chosen, true);

  const video = inTheCopy('novo-video', dir, 'Física', 'Aula 1');
  assert.equal(video.status, 'Pesquisa');
  assert.equal(inTheCopy('novo-video', dir, 'Física', 'Aula 2', cli).reason, 'aula-has-no-recording');
  assert.equal(inTheCopy('bloco-de-creditos', dir, 'Física', 'Aula 1').reason, 'not-narrado');
  assert.equal(inTheCopy('dossie', dir, 'Física', 'Aula 1').reason, 'no-dossie');
  assert.equal(inTheCopy('fluxo', dir, 'Física', 'Aula 1').agora.status, 'Pesquisa');

  // As far as the narration, which reads the voice in the block of the channel.
  assert.equal(inTheCopy('registrar-video', dir, 'Física', 'Aula 1', '{"status":"Narração"}').recorded, true);
  const pasta = path.join(projeto, 'videos', 'Aula 1');
  fs.writeFileSync(path.join(pasta, 'roteiro.md'), ROTEIRO);
  listarNomes(pasta, { comuns: NOMES_COMUNS });
  const narracao = inTheCopy('narracao', dir, 'Física', 'Aula 1');
  assert.equal(narracao.checked, true, JSON.stringify(narracao));
  assert.equal(narracao.voz.voz, VOZ.voz);
  assert.ok(narracao.trechos.length > 0);
  assert.deepEqual(inTheCopy('estado', dir).errors, []);
  // The kinds that were there answer as before, and the plugin without the new file does not know it.
  assert.deepEqual(readPerspectiva('narrado.json', root), narrado);
  assert.equal(run('narracao', dir, 'Física', 'Aula 1').out.reason, 'invalid-tipo');
});

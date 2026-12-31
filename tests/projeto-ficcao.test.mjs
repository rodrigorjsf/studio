import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  briefingOf, canalAprovado, cleanup, cli, estudio, gravadoWithVideo, pluginRoot, projetoDir, readKit, run, writeKit,
} from './support/narrado.mjs';
import { recursoDoComando, tem } from '../plugin/estudio/scripts/lib/perspectiva.mjs';
import { defaultKit, validateKit } from '../plugin/estudio/scripts/lib/kit.mjs';
import { filesUnder } from './support/files-under.mjs';
import {
  PROJETO, VIDEO, elencoPronto, ficcaoAprovada, ficcaoCriada, ok, veredito, videoDir, videoEmRoteiro,
} from './support/ficcao.mjs';

after(cleanup);

test('a Ficção Projeto is created with its own interview, folders for series and characters, and no channel block', () => {
  const dir = ficcaoCriada();
  const kit = readKit(dir, PROJETO);
  assert.equal(kit.formato, '16:9');
  assert.deepEqual(kit.entregaveis.formatos, ['16:9', '9:16']);
  assert.equal('canal' in kit, false);
  for (const folder of ['series', 'personagens', 'vozes', 'trilha', 'kit']) assert.ok(fs.statSync(path.join(projetoDir(dir, PROJETO), folder)).isDirectory());
  assert.equal(fs.existsSync(path.join(projetoDir(dir, PROJETO), 'musica')), false);
  assert.deepEqual([...briefingOf(dir, PROJETO).matchAll(/^## (.+)$/gm)].map((m) => m[1]), [
    'Universo e público', 'Séries', 'Regras do canal', 'Tom das histórias', 'Referências', 'Estilos visuais',
    'Vozes e jeito de falar', 'Ritmo', 'Legendas', 'Cores', 'Som', 'Música', 'Entregáveis',
  ]);
  const { projetos, errors, nextStep } = run('estado', dir).out;
  assert.deepEqual(errors, []);
  assert.equal(projetos[0].tipo, 'ficcao');
  assert.deepEqual(projetos[0].series, []);
  assert.deepEqual(projetos[0].personagens, []);
  assert.deepEqual(nextStep, { action: 'concluir-projeto', projeto: PROJETO });
});

test('a Ficção Kit refuses the channel block of a Narrado Projeto', () => {
  const dir = ficcaoAprovada();
  writeKit(dir, PROJETO, { ...readKit(dir, PROJETO), canal: {} });
  assert.deepEqual(run('estado', dir).out.errors.map(({ message }) => message), ['canal is only for a Narrado Projeto']);
});

test('the other kinds report no series and no characters', () => {
  const dir = canalAprovado();
  const [projeto] = run('estado', dir).out.projetos;
  assert.equal('series' in projeto, false);
  assert.equal('personagens' in projeto, false);
});

test('a Ficção Vídeo takes no recording, starts at Ideia and moves only through its own stages', () => {
  const dir = ficcaoAprovada();
  assert.deepEqual(run('novo-video', dir, PROJETO, VIDEO, cli).out, { created: false, reason: 'ficcao-has-no-recording', projeto: PROJETO });
  const created = ok(run('novo-video', dir, PROJETO, VIDEO), 'created');
  assert.equal(created.tipo, 'ficcao');
  assert.equal(created.status, 'Ideia');
  for (const status of ['Pesquisa', 'Narração', 'Planejamento', 'Construção', 'Briefing', 'Entregue']) {
    const { out } = run('registrar-video', dir, PROJETO, VIDEO, JSON.stringify({ status }));
    assert.equal(out.recorded, false, status);
    assert.equal(out.message, 'status must be one of: Ideia, Roteiro, Pré-produção, Geração, Arquivado');
  }
  ok(run('registrar-video', dir, PROJETO, VIDEO, '{"status":"Roteiro"}'), 'recorded');
});

test('an approved Ficção script is still the next step: its voices, music and shots come after it', () => {
  const dir = videoEmRoteiro();
  assert.equal(run('estado', dir).out.nextStep.video, VIDEO);
  ok(veredito(dir), 'recorded');
  ok(run('aprovar-roteiro-de-ficcao', dir, PROJETO, VIDEO), 'approved');
  assert.equal(run('estado', dir).out.nextStep.video, VIDEO);
});

// A command of a Recurso this kind has, or of every kind, may answer; the others must refuse.
const isOfAnotherKind = (name) => {
  const recurso = recursoDoComando(name);
  return recurso !== null && !tem('ficcao', recurso);
};
const VIDEO_ARGUMENTS = ['"<vídeo>"', '"<vídeo longo>"', '"<curto>"'];
const NOT_BUILT = 'ficcao-stage-not-built';

function videoCommands() {
  const { error } = JSON.parse(spawnSync(process.execPath, [cli], { encoding: 'utf8' }).stdout);
  return error.replace('usage: estudio.mjs ', '').split(' | ')
    .map((line) => line.match(/"<[^>]*>"|<[^>]*>|'<json>'|\S+/g))
    .map(([name, , ...args]) => ({ name, args: args.map((arg) => arg.replace(/^\[|\]$/g, '')) }))
    .filter(({ name, args }) => args.some((arg) => VIDEO_ARGUMENTS.includes(arg)) && isOfAnotherKind(name));
}

const digestsOf = (dir) => Object.fromEntries(filesUnder(dir)
  .filter((file) => !file.endsWith('versoes-do-plugin.json'))
  .map((file) => [file, createHash('sha256').update(fs.readFileSync(path.join(dir, file))).digest('hex')]));

test('every command of a stage fiction does not have refuses a Ficção Vídeo and writes nothing', () => {
  const dir = videoEmRoteiro();
  const before = digestsOf(dir);
  const commands = videoCommands();
  assert.ok(commands.length > 60, `only ${commands.length} commands read from the usage text`);
  for (const { name, args } of commands) {
    const given = args.map((arg) => {
      if (arg === '"<projeto>"') return PROJETO;
      if (VIDEO_ARGUMENTS.includes(arg)) return VIDEO;
      return arg === "'<json>'" ? '{}' : 'nada';
    });
    const { code, out } = run(name, dir, ...given);
    assert.equal(code, 0, name);
    assert.equal(typeof out.reason, 'string', `${name} did not refuse: ${JSON.stringify(out)}`);
    assert.deepEqual(digestsOf(dir), before, `${name} wrote in the Estúdio`);
  }
});

test('only the modules that work on fiction look up a Vídeo of any kind', () => {
  const lib = path.join(pluginRoot, 'scripts', 'lib');
  const users = fs.readdirSync(lib).filter((file) => fs.readFileSync(path.join(lib, file), 'utf8').includes('findVideoOfAnyKind'));
  assert.deepEqual(users, ['caderno.mjs', 'ficcao.mjs', 'fluxo.mjs', 'leituras.mjs', 'registros.mjs', 'veredito.mjs', 'video.mjs']);
});

test('the refusal of a stage that is not built says so', () => {
  const dir = videoEmRoteiro();
  const refusals = [
    run('plano', dir, PROJETO, VIDEO).out,
    run('dossie', dir, PROJETO, VIDEO).out,
    run('aprovar-custo', dir, PROJETO, VIDEO).out,
    run('zona-do-rosto', dir, PROJETO, VIDEO).out,
  ];
  assert.deepEqual(refusals.map(({ reason }) => reason), refusals.map(() => NOT_BUILT));
});

test('the readings kept from YouTube are still checked and deleted when the Estúdio has a Ficção Vídeo', () => {
  const dir = videoEmRoteiro();
  assert.equal(run('conferir-leituras', dir).out.read, true);
  assert.equal(run('esquecer-leituras', dir, '{}').out.forgotten, true);
});

test('the fiction commands refuse a Projeto of another kind', () => {
  const dir = canalAprovado('Canal');
  const recording = path.join(dir, 'gravação.mp4');
  fs.writeFileSync(recording, 'x');
  gravadoWithVideo(dir, recording);
  for (const projeto of ['Canal', 'Minha Empresa']) {
    for (const command of [['nova-serie', projeto, 'S'], ['nova-ficha', projeto, 'P'], ['elenco', projeto], ['roteiro-de-ficcao', projeto, 'V']]) {
      assert.equal(run(command[0], dir, ...command.slice(1)).out.reason, 'not-ficcao', command.join(' '));
    }
  }
  assert.equal(run('elenco', dir, 'Nenhum').out.reason, 'unknown-projeto');
  assert.equal(run('elenco', estudio(), PROJETO).out.reason, 'unknown-projeto');
});

test('a note about a Ficção Vídeo still goes to the Caderno', () => {
  const dir = videoEmRoteiro(elencoPronto());
  const entry = {
    acao: 'anexar', camada: 'projeto', secao: 'elogios', texto: 'gostou da abertura', persona: 'diretor', projeto: PROJETO, video: VIDEO,
  };
  const { out } = run('caderno', dir, JSON.stringify(entry));
  assert.equal(out.reason, undefined, JSON.stringify(out));
  assert.ok(fs.existsSync(videoDir(dir)));
});

test('music of its own is a choice of the kinds that make it: a Ficção Kit takes it, and a Gravado Kit is not offered it', () => {
  const kit = (tipo) => ({ ...defaultKit(tipo), musica: { politica: 'trilha-propria' } });
  const problemOf = (tipo) => validateKit(kit(tipo), pluginRoot, tipo).filter((problem) => problem.startsWith('musica.politica'));
  assert.deepEqual(problemOf('ficcao'), []);
  for (const tipo of ['gravado', 'narrado']) assert.deepEqual(problemOf(tipo), ['musica.politica must be one of: no-app, arquivo-dela, sem-musica']);
});

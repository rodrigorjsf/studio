import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tools } from '../plugin/estudio/mcp/tools.mjs';
import { NO_SOURCE_ENTRY, PHOTO_ENTRY } from './support/archive-search.mjs';
import { PROJETO, VIDEO, planoNarrado, videoPlanejando, writePlano } from './support/construcao.mjs';
import { cleanup, run } from './support/narrado.mjs';
import { between, narradoBuild } from './support/edicao-skill.mjs';

after(cleanup);

const sourcing = between(narradoBuild, '1. **Start the archive search', '2. **Mix the audio');
const archiveSearch = sourcing.slice(sourcing.indexOf('**The archive search.**'));
const stepOf = (title) => {
  const start = archiveSearch.indexOf(`**${title}`);
  assert.notEqual(start, -1, `the archive search never has the step "${title}"`);
  const next = archiveSearch.slice(start + 1).search(/\n {3}\d\. \*\*/);
  return next === -1 ? archiveSearch.slice(start) : archiveSearch.slice(start, start + 1 + next);
};

const SERVICES_PREFIX = 'mcp__plugin_estudio_services__';
const ARCHIVE_TOOLS = ['start_archive_search', 'poll_archive_search', 'conclude_archive_search'];
const INTAKE_COMMAND = 'receber-lista-de-arquivo';

test('the Construção step hands the arquivo shots to the Pesquisador de arquivo and names the start, poll and conclude tools of the services server', () => {
  assert.ok(sourcing.includes('Pesquisador de arquivo'), 'the step never names the Pesquisador de arquivo');
  assert.ok(sourcing.includes('`pesquisador-de-arquivo` agent'), 'the step never names the persona file');
  for (const name of ARCHIVE_TOOLS) {
    assert.ok(sourcing.includes(`${SERVICES_PREFIX}${name}`), `the step never calls ${name}`);
    assert.ok(tools.some((tool) => tool.name === name), `${name} is not a tool of the services server`);
  }
});

test('the search receives the footage each shot of the Plano asks for, and a clip that would freeze or blur has an answer in the build', () => {
  const start = stepOf('Start each range');
  for (const field of ['`visual`', '`midia`', '`registro`', '`pagina`']) assert.ok(start.includes(field), `the start step never passes ${field}`);
  const refusals = narradoBuild.match(/`clips-not-ready`/g) ?? [];
  assert.equal(refusals.length, 2, 'the full render and the preview both refuse clips-not-ready');
  for (const problem of ['clip-too-enlarged', 'clip-too-short', 'clip-unreadable']) {
    assert.ok(narradoBuild.includes(`\`${problem}\``), `the build never says what to do with ${problem}`);
  }
});

test('the Diretor splits the shots into contiguous ranges and runs at most three at once', () => {
  const split = stepOf('Split');
  assert.ok(split.includes('contiguous'), 'the ranges are not contiguous');
  assert.ok(split.includes('at most three'), 'the step never limits the runs at once');
});

test('the Diretor tells her on start the shots, the runs, the instrument and, on the fallback, the cost to her Claude window', () => {
  const told = stepOf('Tell her');
  for (const token of ['shots', 'runs', 'instrument', 'Claude window']) {
    assert.ok(told.includes(token), `the message of the start never says ${token}`);
  }
  assert.ok(told.includes('`mensagemParaEla`'), 'the message never rests on what the start answered');
  assert.ok(archiveSearch.indexOf('**Tell her') < archiveSearch.indexOf('**Follow the search'), 'she is told only after the wait began');
});

test('an agy run is polled, a claude answer spawns the persona on its folder, each range is concluded on its own and an unknown-run is started again', () => {
  const started = stepOf('Start') + stepOf('Follow the search');
  for (const token of ['instrumento', '`agy`', '`claude`', 'poll_archive_search', '`pesquisador-de-arquivo` agent', 'two Caderno paths']) {
    assert.ok(started.includes(token), `starting a range never mentions ${token}`);
  }
  const concluded = stepOf('Conclude');
  for (const token of ['on its own', '`unknown-run`', 'start']) {
    assert.ok(concluded.includes(token), `concluding a range never mentions ${token}`);
  }
});

test('the Diretor re-reads the licence page of five shots of each Lista', () => {
  const sample = stepOf('Re-read');
  assert.ok(sample.includes('five shots'), 'the sample is not five shots');
  assert.ok(sample.includes('licence page'), 'the sample never reads the licence page');
});

test('the card rule is written down and every card is listed, with its text and reason, when her review opens and in the closing message', () => {
  const rule = stepOf('Write the card texts');
  for (const token of ['name, place or date', 'at most 8 words', 'no new sentence']) {
    assert.ok(rule.includes(token), `the card rule never says ${token}`);
  }
  const listed = stepOf('List every card');
  for (const token of ['when her review opens', 'closing message', 'text', 'reason', 'Claude window']) {
    assert.ok(listed.includes(token), `listing the cards never says ${token}`);
  }
});

test('the intake command writes the ativo, fonte and busca of each found shot and replaces the hand-written ativo', () => {
  const intake = stepOf('Receive the Lista');
  assert.ok(intake.includes(INTAKE_COMMAND), 'the step never runs the intake command');
  assert.ok(intake.includes('`ativo`, `fonte` and `busca`'), 'the step never says what the intake command writes');
});

test('the step no longer sends the search to generic agents, to the Diretor herself or a shot with no source back as an ia shot', () => {
  for (const forbidden of ['generic', 'subagent', 'yourself', 'Roteirista', 'fontes-de-midia', 'find the file']) {
    assert.ok(!sourcing.includes(forbidden), `the step still mentions "${forbidden}"`);
  }
});

test('an AI image for a shot with no free source is made only when she asks, by the route of a change during the build', () => {
  const rule = stepOf('Write the card texts');
  const image = rule.slice(rule.indexOf('AI image'));
  assert.ok(image.includes('when she asks for it'), 'the step never says that she asks for the AI image');
  assert.ok(image.includes('(#a-change-to-the-plano-during-the-build)'), 'the step never points to the change during the build');
});

test('the intake call the step documents, with its arguments in the documented order, receives a Lista into the Registro and the Plano', () => {
  const line = sourcing.split('\n').find((candidate) => candidate.includes(`estudio.mjs" ${INTAKE_COMMAND} `));
  assert.ok(line, 'the step documents no call of the intake command');
  const documented = [...line.slice(line.indexOf(INTAKE_COMMAND) + INTAKE_COMMAND.length).matchAll(/"([^"]*)"|'([^']*)'/g)].map((match) => match[1] ?? match[2]);
  assert.equal(documented.length, 5, `the documented call has ${documented.length} arguments, the command takes 5`);

  const prepared = videoPlanejando();
  writePlano(prepared.video, { ...planoNarrado(prepared), aprovadoEm: '2026-11-30T12:00:00.000Z', quadrosAprovadosEm: '2026-11-30T12:00:00.000Z' });
  fs.mkdirSync(path.join(prepared.video, 'ativos'), { recursive: true });
  fs.writeFileSync(path.join(prepared.video, 'ativos', 'cena-1.jpg'), 'a photograph');
  const listaFile = path.join(path.dirname(prepared.dir), 'lista.json');
  fs.writeFileSync(listaFile, JSON.stringify({ lista: [{ ...PHOTO_ENTRY, cena: 1, arquivo: 'ativos/cena-1.jpg' }, { ...NO_SOURCE_ENTRY, cena: 3 }] }));
  const values = { '.': prepared.dir, '<projeto>': PROJETO, '<nome do vídeo>': VIDEO, '<lista>': listaFile };
  const argumentsOfTheCall = documented.map((argument) => (argument.startsWith('{') ? JSON.stringify({ 3: 'Pompeia, 79 d.C.' }) : values[argument]));
  assert.ok(argumentsOfTheCall.every((argument) => argument !== undefined), `the documented call names an argument this test cannot fill: ${documented.join(' | ')}`);

  const { code, out } = run(INTAKE_COMMAND, ...argumentsOfTheCall);

  assert.equal(code, 0, JSON.stringify(out));
  assert.equal(out.received, true, JSON.stringify(out));
  assert.deepEqual(out.escritas.map((written) => written.cena), [1]);
  assert.deepEqual(out.cartoes.map((card) => [card.cena, card.texto]), [[3, 'Pompeia, 79 d.C.']]);
});

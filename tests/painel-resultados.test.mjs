import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROJECT, VIDEO, clockOf, eventsFolder, eventsOf, filesUnder, hookedEventsOf, livePainel, painelFolderIn, reportAll, request, stateAt, stopPainel,
} from './support/painel.mjs';
import { pluginRoot } from './support/mcp-session.mjs';
import { agentIdOf, sessionOf } from './support/painel-sessao.mjs';
import { browserMissing, openBrowser } from './support/navegador.mjs';

const T0 = Date.parse('2026-12-20T12:00:00.000Z');
const MINUTE = 60 * 1000;
const STEP_MS = 2000;

const scene = ({ now = T0 + MINUTE, videos = [] } = {}) => livePainel({ videos, now, clockAt: T0, step: STEP_MS });

const resultsOf = ({ personas }) => Object.fromEntries(personas.map((persona) => [persona.id, persona.result]));

const CRITIC_VERDICTS = [
  ['critico-de-roteiro', 'aprovado', 'aprovado'],
  ['critico-de-roteiro', 'reprovado\nsem-gancho: "Olá, pessoal" the opening greets\nsem-promessa: "Hoje vamos falar" no promise', 'reprovou: sem gancho, sem promessa'],
  ['critico-de-roteiro', 'reprovado\nritmo: "uma frase" a rhythm note that is no code of the table', 'reprovou'],
  ['critico-do-espectador', JSON.stringify({ veredito: 'aprovado', resumo: 'ok', motivos: [], comentarios: [] }), 'aprovado'],
  ['critico-do-espectador', JSON.stringify({ veredito: 'reprovado', resumo: 'slow', motivos: [{ codigo: 'trecho-parado', cena: 3, motivo: 'nothing changes' }] }), 'reprovou: trecho parado'],
  ['critico-do-espectador', JSON.stringify({ resumo: 'sem assistir', pontos: [{ codigo: 'sem-valor', segundo: 40, motivo: 'a pause' }], comentarios: [] }), 'terminou'],
  ['verificador-de-fatos', 'aprovado', 'aprovado'],
  ['verificador-de-fatos', 'reprovado\nmissing-source: claim c1 lists no source', 'reprovou: fonte faltando'],
  ['verificador-de-fatos', 'duvidas\n"A multidão entrou em pânico": is it a fact or colour?', 'ficou em dúvida'],
  ['qc-tecnico', '**reprovado**\n- duration: the render lasts 61 s, the Master 60 s\n- loudness: measures -20 LUFS', 'reprovou: duração, volume'],
  ['guardiao-da-marca', 'Aprovado.', 'aprovado'],
  ['guardiao-da-marca', "reprovado\ncor: at 12 s the title is #2A6FDB; the Kit's cores are #111111, #FFD400", 'reprovou: cor'],
  ['revisor-de-plataforma', 'reprovado\narea-livre: at 18 s the caption ends inside the bottom 420 px', 'reprovou: área livre'],
  ['critico-de-3d', 'reprovado\nescala: at 2.4 s the wall is 40 px beside a 4 m truck of 60 px\nmaterial: at 3 s, lower left, the mud looks like plastic\nMust survive: the light of the first second', 'reprovou: tamanho errado, materiais'],
  ['critico-de-3d', 'aprovado\ncor: at 1 s the grass is a little grey', 'aprovado'],
  ['critico-de-ficcao', 'reprovado\nrepete-historia: the turn of I03 again\nsem-conflito: nobody wants anything', 'reprovou: história repetida, sem conflito'],
  ['critico-de-roteiro', 'Preciso de mais um dia para decidir', 'terminou'],
  ['critico-de-roteiro', '', 'terminou'],
  ['motion-designer', 'aprovado', 'terminou'],
  ['pesquisador-de-arquivo', 'reprovado\ncor: not a Crítico', 'terminou'],
  [undefined, 'aprovado', 'terminou'],
];

test('the recorded Crítico de roteiro shows "aprovado" when it approves and the reason in plain words when it rejects with a code of its table', async () => {
  for (const [fixture, expected] of [['persona-in-background', 'aprovado'], ['critic-rejects', 'reprovou: sem gancho']]) {
    const live = scene();
    reportAll(eventsOf(fixture), live);
    const state = await stateAt(live.painel.address);
    assert.deepEqual(state.personas.map(({ persona, status, result }) => ({ persona, status, result })), [{ persona: 'critico-de-roteiro', status: 'finished', result: expected }], fixture);
    assert.deepEqual(state.events.map(({ kind, name, text }) => [kind, name, text]), [['started', 'Crítico de roteiro', 'começou'], ['finished', 'Crítico de roteiro', expected]], fixture);
    stopPainel(live.painel);
  }
});

test('each Crítico shows its approval, a rejection with the codes of its own table, a doubt, and "terminou" for a message it cannot read, and a persona that is no Crítico always shows "terminou"', async () => {
  const live = scene();
  const session = sessionOf(1);
  const events = [session.started(), session.prompted()];
  CRITIC_VERDICTS.forEach(([persona, message], index) => {
    events.push(session.personaStarted(index + 1, persona), session.personaStopped(index + 1, persona, message));
  });
  reportAll(events, live);
  const results = resultsOf(await stateAt(live.painel.address));
  const found = CRITIC_VERDICTS.map(([persona, , expected], index) => [persona, results[agentIdOf(index + 1)], expected]);
  assert.deepEqual(found.map(([persona, , expected]) => [persona, expected]), found.map(([persona, shown]) => [persona, shown]));
  stopPainel(live.painel);
});

test('a log line that names a code outside its Crítico\'s table, or a verdict for a persona that is no Crítico, shows only the words of the table', async () => {
  const live = scene();
  const session = sessionOf(1);
  reportAll([session.started(), session.prompted(), session.personaStarted(1, 'critico-de-roteiro'), session.personaStarted(2, 'motion-designer')], live);
  const logFile = path.join(painelFolderIn(live.data), 'sessoes', `${session.id}.jsonl`);
  const stop = (agent, persona, fields) => JSON.stringify({ t: T0 + 30 * 1000, session: session.id, type: 'persona-stop', agent: agentIdOf(agent), persona, ...fields });
  fs.appendFileSync(logFile, [
    stop(1, 'critico-de-roteiro', { verdict: 'rejected', codes: ['<b>sem-gancho</b>', 'sem-gancho', 'cor', '__proto__', 7] }),
    stop(2, 'motion-designer', { verdict: 'approved', codes: [] }),
  ].map((line) => `${line}\n`).join(''));
  const state = await stateAt(live.painel.address);
  assert.deepEqual(resultsOf(state), { [agentIdOf(1)]: 'reprovou: sem gancho', [agentIdOf(2)]: 'terminou' });
  stopPainel(live.painel);
});

const CRITICS = ['critico-de-roteiro', 'critico-do-espectador', 'verificador-de-fatos', 'qc-tecnico', 'guardiao-da-marca', 'revisor-de-plataforma', 'critico-de-3d', 'critico-de-ficcao'];
const CODE_TABLE_HEADER = /^\| (?:`codigo`|`check`|Code) \|/;

function codesOfBrief(persona) {
  const lines = fs.readFileSync(path.join(pluginRoot, 'agents', `${persona}.md`), 'utf8').replace(/\r\n/g, '\n').split('\n');
  const codes = new Set();
  let inCodeTable = false;
  for (const line of lines) {
    if (CODE_TABLE_HEADER.test(line)) inCodeTable = true;
    else if (!line.startsWith('|')) inCodeTable = false;
    else if (inCodeTable) for (const [, code] of line.split('|')[1].matchAll(/`([a-z]+(?:-[a-z]+)*)`/g)) codes.add(code);
  }
  return [...codes];
}

test('every code the brief of a Crítico lists in a table gets its plain words, so a rejection never drops one to a bare "reprovou"', async () => {
  const live = scene();
  const session = sessionOf(1);
  const briefs = CRITICS.map((persona) => [persona, codesOfBrief(persona)]);
  assert.ok(briefs.every(([, codes]) => codes.length >= 3), JSON.stringify(briefs));
  const events = [session.started(), session.prompted()];
  briefs.forEach(([persona, codes], index) => {
    const message = ['reprovado', ...codes.map((code) => `${code}: the reason in English`)].join('\n');
    events.push(session.personaStarted(index + 1, persona), session.personaStopped(index + 1, persona, message));
  });
  reportAll(events, live);
  const results = resultsOf(await stateAt(live.painel.address));
  for (const [index, [persona, codes]] of briefs.entries()) {
    const result = results[agentIdOf(index + 1)];
    assert.ok(result.startsWith('reprovou: '), `${persona}: ${result}`);
    assert.equal(result.slice('reprovou: '.length).split(', ').length, codes.length, `${persona} lists ${codes.join(', ')} and shows ${result}`);
  }
  stopPainel(live.painel);
});

const REAL_SESSIONS = [
  ['real-critic-rejects', 'critico-de-roteiro', 'Crítico de roteiro', 'reprovou: sem gancho, sem promessa, promessa não paga'],
  ['real-critic-approves', 'critico-de-roteiro', 'Crítico de roteiro', 'aprovado'],
  ['real-fact-checker-rejects', 'verificador-de-fatos', 'Verificador de fatos', 'reprovou: fonte que não sustenta, além das fontes, fato disfarçado de cena'],
];

test('the real Crítico de roteiro and the real Verificador de fatos, recorded with a real model, show their verdict and the reasons their briefs name', async () => {
  for (const [fixture, persona, name, expected] of REAL_SESSIONS) {
    const live = scene();
    reportAll(hookedEventsOf(fixture), live);
    const state = await stateAt(live.painel.address);
    assert.deepEqual(state.personas.map((entry) => [entry.persona, entry.status, entry.result]), [[persona, 'finished', expected]], fixture);
    assert.deepEqual(state.events.map(({ kind, text }) => [kind, text]), [['started', 'começou'], ['finished', expected]], fixture);
    assert.equal(state.events[0].name, name, fixture);
    stopPainel(live.painel);
  }
});

const REAL_MESSAGES = JSON.parse(fs.readFileSync(path.join(eventsFolder, 'real-critic-messages.json'), 'utf8'));

test('the final message of each Crítico in the live runs shows its verdict and the codes of its rejections, and no code of a check it says it passed', async () => {
  const live = scene();
  const session = sessionOf(1);
  const events = [session.started(), session.prompted()];
  REAL_MESSAGES.forEach(({ persona, message }, index) => events.push(session.personaStarted(index + 1, persona), session.personaStopped(index + 1, persona, message)));
  reportAll(events, live);
  const results = resultsOf(await stateAt(live.painel.address));
  assert.deepEqual(
    REAL_MESSAGES.map(({ persona, run }, index) => `${persona} ${run}: ${results[agentIdOf(index + 1)]}`),
    REAL_MESSAGES.map(({ persona, run, shows }) => `${persona} ${run}: ${shows}`),
  );
  stopPainel(live.painel);
});

const MARKS = ['SEGREDO-DA-FRASE-81', 'SEGREDO-DA-DUVIDA-82', 'SEGREDO-DO-RESUMO-83', 'SEGREDO-DO-DEVANEIO-84'];
const note = (mark) => `chave sk-${mark} e senha ${mark}`;

test('a Crítico message full of marked secrets gives its result and leaves no word of it in the logs, the answers or the page', async () => {
  const live = scene();
  const session = sessionOf(1);
  const messages = [
    ['critico-de-roteiro', `reprovado\nsem-gancho: "${note(MARKS[0])}" the opening greets`, 'reprovou: sem gancho'],
    ['verificador-de-fatos', `duvidas\n"${note(MARKS[1])}": is it a fact?`, 'ficou em dúvida'],
    ['critico-do-espectador', JSON.stringify({ veredito: 'reprovado', resumo: note(MARKS[2]), motivos: [{ codigo: 'sem-valor', cena: 1, motivo: note(MARKS[2]) }] }), 'reprovou: sem valor'],
    ['critico-de-roteiro', `Pensando em ${note(MARKS[3])} ainda`, 'terminou'],
  ];
  const events = [session.started(), session.prompted()];
  messages.forEach(([persona, message], index) => events.push(session.personaStarted(index + 1, persona), session.personaStopped(index + 1, persona, message)));
  reportAll(events, live);
  const state = await stateAt(live.painel.address);
  assert.deepEqual(messages.map(([, , expected], index) => [expected, resultsOf(state)[agentIdOf(index + 1)]]), messages.map(([, , expected]) => [expected, expected]));
  const everything = [
    ...filesUnder(path.join(live.data, 'painel')).filter((file) => !file.endsWith('painel.json')).map((file) => fs.readFileSync(file, 'utf8')),
    JSON.stringify(state),
    (await request(live.painel.address, '')).body,
    (await request(live.painel.address, 'painel.js')).body,
  ].join('\n');
  assert.ok(everything.includes('sem-gancho'));
  for (const mark of MARKS) assert.equal(everything.includes(mark), false, mark);
  stopPainel(live.painel);
});

test('the list holds the latest 20 events in order, each with its time, and starts and ends of personas are the events', async () => {
  const live = scene();
  const session = sessionOf(1);
  const names = ['motion-designer', 'critico-de-roteiro', 'verificador-de-fatos'];
  const shown = { 'motion-designer': 'Motion designer', 'critico-de-roteiro': 'Crítico de roteiro', 'verificador-de-fatos': 'Verificador de fatos' };
  const events = [];
  for (let agent = 1; agent <= 14; agent += 1) {
    const persona = names[agent % 3];
    events.push(session.personaStarted(agent, persona), session.personaStopped(agent, persona, persona === 'motion-designer' ? 'pronto' : 'aprovado'));
  }
  reportAll(events, live);
  const state = await stateAt(live.painel.address);
  assert.equal(state.events.length, 20);
  const expected = [];
  for (let agent = 5; agent <= 14; agent += 1) {
    const persona = names[agent % 3];
    expected.push(['started', shown[persona], 'começou'], ['finished', shown[persona], persona === 'motion-designer' ? 'terminou' : 'aprovado']);
  }
  assert.deepEqual(state.events.map(({ kind, name, text }) => [kind, name, text]), expected);
  assert.deepEqual(state.events.map(({ t }) => t), Array.from({ length: 20 }, (_, index) => T0 + STEP_MS * (8 + index)));
  stopPainel(live.painel);
});

test('a persona cut off by the end of its session is an event too, and a persona still working has only its start', async () => {
  const live = scene();
  const session = sessionOf(1);
  reportAll([
    session.started(), session.prompted(),
    session.personaStarted(1, 'motion-designer'), session.personaStarted(2, 'critico-de-roteiro'), session.personaStopped(2, 'critico-de-roteiro', 'aprovado'),
    session.ended(),
  ], live);
  const { events } = await stateAt(live.painel.address);
  assert.deepEqual(events.map(({ kind, name, text }) => [kind, name, text]), [
    ['started', 'Motion designer', 'começou'],
    ['started', 'Crítico de roteiro', 'começou'],
    ['finished', 'Crítico de roteiro', 'aprovado'],
    ['cut-off', 'Motion designer', 'parou sem terminar'],
  ]);
  stopPainel(live.painel);
});

const START = 'mcp__plugin_estudio_services__start_archive_search';
const POLL = 'mcp__plugin_estudio_services__poll_archive_search';
const CONCLUDE = 'mcp__plugin_estudio_services__conclude_archive_search';
const REVIEW = 'mcp__plugin_estudio_services__review_video';
const RUN = '6f1c0a52-3c52-4a53-a0b5-1b2f9d3c7e10';

const answerOf = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value });
const videoFolderOf = (estudio) => path.join(estudio, 'projetos', PROJECT, 'videos', VIDEO);
const searchInput = (estudio) => ({ folder: videoFolderOf(estudio), range: { from: 1, to: 3 }, shots: [], kit: 'o kit', dossie: 'o dossiê' });
const startedOnAgy = { ok: true, instrumento: 'agy', runId: RUN, mensagemParaEla: 'Busco 3 cenas na Antigravity' };

const workOutsideOf = (state) => state.personas.map(({ persona, status, outsideKind }) => ({ persona, status, outsideKind }));
const outsideOf = (state) => state.personas.map(({ persona, status, outsideKind, project, video }) => ({ persona, status, outsideKind, project, video }));
const directorStatesOf = (state) => state.directors.map(({ status }) => status);

test('an archive search on agy keeps the Pesquisador de arquivo at work from its start to its end across the Diretor\'s turns, and never as one that gave no news', async () => {
  const live = scene({ now: T0 + 40 * MINUTE });
  const session = sessionOf(1);
  const input = searchInput(live.estudio);
  const working = [{ persona: 'pesquisador-de-arquivo', status: 'working', outsideKind: 'archive-search', project: PROJECT, video: VIDEO }];

  reportAll([
    session.started(), session.prompted(),
    session.toolStarted(1, START, input), session.toolAnswered(1, START, input, answerOf(startedOnAgy)),
    session.stopped(),
  ], live);
  const afterFirstTurn = await stateAt(live.painel.address);
  assert.deepEqual(outsideOf(afterFirstTurn), working);
  assert.equal(afterFirstTurn.personas[0].sentence, 'Buscando fotos e clipes de arquivo, fora da conversa');
  assert.deepEqual(directorStatesOf(afterFirstTurn), ['waiting-others']);

  reportAll([
    session.prompted(),
    session.toolStarted(2, POLL, { runId: RUN }), session.toolAnswered(2, POLL, { runId: RUN }, answerOf({ ok: true, status: 'running', elapsedSeconds: 600, filesInWorkFolder: [] })),
    session.stopped(),
  ], live);
  const afterSecondTurn = await stateAt(live.painel.address);
  assert.deepEqual(outsideOf(afterSecondTurn), working);
  assert.deepEqual(directorStatesOf(afterSecondTurn), ['waiting-others']);

  reportAll([
    session.prompted(),
    session.toolStarted(3, POLL, { runId: RUN }), session.toolAnswered(3, POLL, { runId: RUN }, answerOf({ ok: true, status: 'finished', lista: [] })),
    session.stopped(),
  ], live);
  const afterEnd = await stateAt(live.painel.address);
  assert.deepEqual(outsideOf(afterEnd), [{ ...working[0], status: 'finished' }]);
  assert.equal(afterEnd.personas[0].result, 'terminou');
  assert.deepEqual(directorStatesOf(afterEnd), ['free']);
  assert.deepEqual(afterEnd.events.map(({ kind, name, text }) => [kind, name, text]), [['started', 'Pesquisador de arquivo', 'começou'], ['finished', 'Pesquisador de arquivo', 'terminou']]);
  stopPainel(live.painel);
});

test('the archive search recorded on agy keeps the Pesquisador de arquivo at work outside the conversation until the poll that reports it finished', async () => {
  const live = scene();
  const events = hookedEventsOf('real-archive-search');
  const answered = (tool) => events.map((event, index) => [event, index])
    .filter(([event]) => event.hook_event_name === 'PostToolUse' && event.tool_name === tool);
  const [[, started]] = answered(START);
  const [[last, ended]] = answered(POLL).slice(-1);
  assert.equal(JSON.parse(last.tool_response).status, 'finished');
  assert.ok(ended - started > 10);
  const working = [{ persona: 'pesquisador-de-arquivo', status: 'working', outsideKind: 'archive-search' }];

  reportAll(events.slice(0, started + 1), live);
  assert.deepEqual(workOutsideOf(await stateAt(live.painel.address)), working);

  reportAll(events.slice(started + 1, ended), live);
  assert.deepEqual(workOutsideOf(await stateAt(live.painel.address)), working);

  reportAll([events[ended]], live);
  const finished = await stateAt(live.painel.address);
  assert.deepEqual(workOutsideOf(finished), [{ ...working[0], status: 'finished' }]);
  assert.equal(finished.personas[0].result, 'terminou');
  assert.deepEqual(finished.events.map(({ kind, name, text }) => [kind, name, text]), [['started', 'Pesquisador de arquivo', 'começou'], ['finished', 'Pesquisador de arquivo', 'terminou']]);
  stopPainel(live.painel);
});

test('a search that concludes, one that fails, one the server forgot and the end of the session each end the Pesquisador de arquivo, and a search left to Claude shows no one on its own', async () => {
  const endings = [
    ['concluded', (session, input) => [session.toolStarted(2, CONCLUDE, { folder: input.folder, runId: RUN }), session.toolAnswered(2, CONCLUDE, { folder: input.folder, runId: RUN }, answerOf({ ok: true, listaFile: '/x' }))], 'finished'],
    ['failed', (session) => [session.toolAnswered(2, POLL, { runId: RUN }, answerOf({ ok: true, status: 'failed', reason: 'failed', message: 'o agy caiu' }))], 'finished'],
    ['forgotten', (session) => [session.toolAnswered(2, POLL, { runId: RUN }, answerOf({ ok: true, status: 'unknown-run' }))], 'finished'],
    ['session ended', (session) => [session.ended()], 'cut-off'],
    ['interrupted turn', (session) => [session.interrupted()], 'working'],
    ['still running', (session) => [session.toolAnswered(2, POLL, { runId: RUN }, answerOf({ ok: true, status: 'running', elapsedSeconds: 5, filesInWorkFolder: [] }))], 'working'],
  ];
  for (const [what, ending, status] of endings) {
    const live = scene();
    const session = sessionOf(1);
    const input = searchInput(live.estudio);
    reportAll([session.started(), session.prompted(), session.toolAnswered(1, START, input, answerOf(startedOnAgy)), ...ending(session, input)], live);
    assert.deepEqual(outsideOf(await stateAt(live.painel.address)).map((entry) => entry.status), [status], what);
    stopPainel(live.painel);
  }
  const left = scene();
  const session = sessionOf(1);
  const input = searchInput(left.estudio);
  const toClaude = { ok: true, instrumento: 'claude', folder: '/tmp/estudio-arquivo-x', reason: 'agy-not-installed', message: 'o agy não está pronto' };
  reportAll([session.started(), session.prompted(), session.toolStarted(1, START, input), session.toolAnswered(1, START, input, answerOf(toClaude))], left);
  assert.deepEqual((await stateAt(left.painel.address)).personas, []);
  stopPainel(left.painel);
});

test('the answer of the search tools is read whatever shape the app gives it: structured, a list of content blocks, a text, or the object itself', async () => {
  const shapes = [
    ['structured only', (value) => ({ structuredContent: value })],
    ['content blocks only', (value) => [{ type: 'text', text: JSON.stringify(value) }]],
    ['content in an object', (value) => ({ content: [{ type: 'text', text: JSON.stringify(value) }] })],
    ['a text', (value) => JSON.stringify(value)],
    ['the object', (value) => value],
  ];
  for (const [what, shape] of shapes) {
    const live = scene();
    const session = sessionOf(1);
    const input = searchInput(live.estudio);
    reportAll([
      session.started(), session.prompted(),
      session.toolAnswered(1, START, input, shape(startedOnAgy)),
      session.toolAnswered(2, POLL, { runId: RUN }, shape({ ok: true, status: 'finished', lista: [] })),
    ], live);
    assert.deepEqual(outsideOf(await stateAt(live.painel.address)).map((entry) => entry.status), ['finished'], what);
    stopPainel(live.painel);
  }
});

test('a poll made by a helper of the Diretor ends the search all the same', async () => {
  const live = scene();
  const session = sessionOf(1);
  const input = searchInput(live.estudio);
  const runningAnswer = answerOf({ ok: true, status: 'running', elapsedSeconds: 5, filesInWorkFolder: [] });
  reportAll([
    session.started(), session.prompted(),
    session.toolAnswered(1, START, input, answerOf(startedOnAgy)),
    session.personaStarted(1),
    session.toolAnswered(2, POLL, { runId: RUN }, runningAnswer, 1),
  ], live);
  const running = await stateAt(live.painel.address);
  assert.deepEqual(running.personas.map(({ persona, status }) => [persona, status]), [['pesquisador-de-arquivo', 'working'], ['helper', 'working']]);
  reportAll([session.toolAnswered(3, POLL, { runId: RUN }, answerOf({ ok: true, status: 'finished', lista: [] }), 1)], live);
  assert.deepEqual((await stateAt(live.painel.address)).personas.map(({ persona, status }) => [persona, status]), [['helper', 'working'], ['pesquisador-de-arquivo', 'finished']]);
  stopPainel(live.painel);
});

test('a second opinion keeps the QC técnico at work from its call to its answer, a quote asks nobody, and an interrupt or the end of the session cuts it off', async () => {
  const live = scene({ now: T0 + 40 * MINUTE });
  const session = sessionOf(1);
  const quote = { folder: videoFolderOf(live.estudio), render: 'revisao/v01/render.mp4', estimateOnly: true };
  const watch = { folder: videoFolderOf(live.estudio), render: 'revisao/v01/render.mp4', brief: 'um vídeo sobre faróis' };
  const working = [{ persona: 'qc-tecnico', status: 'working', outsideKind: 'second-opinion', project: PROJECT, video: VIDEO }];

  reportAll([session.started(), session.prompted(), session.toolStarted(1, REVIEW, quote), session.toolAnswered(1, REVIEW, quote, answerOf({ ok: true, instrument: 'agy', cost: 0 }))], live);
  assert.deepEqual((await stateAt(live.painel.address)).personas, []);

  reportAll([session.toolStarted(2, REVIEW, watch)], live);
  const asking = await stateAt(live.painel.address);
  assert.deepEqual(outsideOf(asking), working);
  assert.equal(asking.personas[0].sentence, 'Esperando a segunda opinião de outra IA sobre o render');
  assert.deepEqual(directorStatesOf(asking), ['working']);

  reportAll([session.toolAnswered(2, REVIEW, watch, answerOf({ ok: true, veredito: 'aprovado' }))], live);
  const answered = await stateAt(live.painel.address);
  assert.deepEqual(outsideOf(answered), [{ ...working[0], status: 'finished' }]);
  assert.equal(answered.personas[0].result, 'terminou');

  reportAll([session.toolStarted(3, REVIEW, watch), session.interrupted()], live);
  assert.deepEqual(outsideOf(await stateAt(live.painel.address)).map((entry) => entry.status), ['cut-off', 'finished']);
  reportAll([session.ended()], live);
  stopPainel(live.painel);

  const ended = scene();
  const secondSession = sessionOf(2);
  reportAll([secondSession.started(), secondSession.prompted(), secondSession.toolStarted(1, REVIEW, watch), secondSession.ended()], ended);
  assert.deepEqual(outsideOf(await stateAt(ended.painel.address)).map((entry) => entry.status), ['cut-off']);
  stopPainel(ended.painel);
});

const RESULT = "document.querySelector('.persona .resultado')?.textContent ?? ''";
const EVENT_LIST = "[...document.querySelectorAll('#eventos > li')].map((item) => item.textContent.replace(/^\\d\\d:\\d\\d:\\d\\d · /, '')).join(' | ')";

test('the page shows each result and the latest events as text while the events arrive', { skip: browserMissing() }, async () => {
  const live = scene({ now: Date.now() });
  const session = sessionOf(1);
  const scenario = { ...live, clock: clockOf(Date.now(), 50) };
  const page = await openBrowser();
  try {
    await page.open(live.painel.address);
    await page.until('document.getElementById("eventos") !== null', true);
    assert.equal(await page.evaluate(EVENT_LIST), '');
    reportAll([session.started(), session.prompted(), session.personaStarted(1, 'critico-de-roteiro')], scenario);
    await page.until(EVENT_LIST, 'Crítico de roteiro · começou');
    reportAll([session.personaStopped(1, 'critico-de-roteiro', 'reprovado\nsem-gancho: "Olá" the opening greets')], scenario);
    await page.until(RESULT, 'Resultado: reprovou: sem gancho');
    await page.until(EVENT_LIST, 'Crítico de roteiro · começou | Crítico de roteiro · reprovou: sem gancho');
  } finally {
    await page.close();
    stopPainel(live.painel);
  }
});

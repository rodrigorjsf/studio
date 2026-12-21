import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROJECT, VIDEO, clockOf, dataFolderWithNode, estudioWithVideos, eventsOf, filesUnder, openPainel, painelFolderIn, reasonsIn, report, reportAll, stateAt, stopPainel,
} from './support/painel.mjs';
import { agentIdOf, sessionOf } from './support/painel-sessao.mjs';

const T0 = Date.parse('2026-12-20T12:00:00.000Z');
const MINUTE = 60 * 1000;

const writeVideoDocument = (estudio, status, extra = '') => fs.writeFileSync(
  path.join(estudio, 'projetos', PROJECT, 'videos', VIDEO, 'video.md'),
  `---\nstatus: ${status}\nnivel: 1\n${extra}---\n# Um vídeo\n`,
);

function scene({ now = T0 + MINUTE, videos = [], document } = {}) {
  const estudio = estudioWithVideos(...videos);
  if (document) writeVideoDocument(estudio, ...document);
  const data = dataFolderWithNode();
  const painel = openPainel(estudio, data, { now });
  return { estudio, data, painel, clock: clockOf(T0) };
}

const directorsOf = async (painel) => (await stateAt(painel.address)).directors.map(({ status, reason }) => ({ status, reason }));
const indexOfEvent = (events, name, from = 0) => events.findIndex((event, index) => index >= from && event.hook_event_name === name);

test('the Diretor is working in a turn, waiting for the others when his turn ends with a persona running, free when it ran out, and working again when it answers', async () => {
  const live = scene();
  const events = eventsOf('persona-still-running-at-turn-end');
  const firstStop = indexOfEvent(events, 'Stop');
  const personaStop = indexOfEvent(events, 'SubagentStop');
  const secondPrompt = indexOfEvent(events, 'UserPromptSubmit', 2);
  const secondStop = indexOfEvent(events, 'Stop', firstStop + 1);
  let fed = 0;
  const feedUntil = async (end) => {
    reportAll(events.slice(fed, end), live);
    fed = end;
    return directorsOf(live.painel);
  };

  assert.deepEqual(await feedUntil(firstStop), [{ status: 'working', reason: null }]);
  assert.deepEqual(await feedUntil(firstStop + 1), [{ status: 'waiting-others', reason: null }]);
  assert.deepEqual(await feedUntil(personaStop + 1), [{ status: 'free', reason: null }]);
  assert.deepEqual(await feedUntil(secondPrompt + 1), [{ status: 'working', reason: null }]);
  assert.deepEqual(await feedUntil(secondStop + 1), [{ status: 'free', reason: null }]);
  assert.deepEqual(await feedUntil(events.length), [], 'the session ended');
  stopPainel(live.painel);
});

const WAITING_TITLE = 'Esperando por você · Painel do Estúdio';
const PLAIN_TITLE = 'Painel do Estúdio';

async function traceOf(events, live) {
  const trace = [];
  for (const event of events) {
    reportAll([event], live);
    const { directors, title } = await stateAt(live.painel.address);
    trace.push([event.hook_event_name, ...directors.map(({ status, reason }) => (reason ? `${status}:${reason}` : status)), title === WAITING_TITLE ? 'title says so' : 'plain title']);
  }
  return trace;
}

test('a question to her, a permission request allowed, one denied and one cut by an interrupt each show the Diretor waiting for her until the next event of the session, and the title says so', async () => {
  const live = scene();
  const waiting = (status) => [status, 'title says so'];
  const working = ['working', 'plain title'];
  const free = ['free', 'plain title'];

  assert.deepEqual(await traceOf(eventsOf('question-to-her'), live), [
    ['SessionStart', 'free', 'plain title'],
    ['UserPromptSubmit', ...working],
    ['PreToolUse', ...working],
    ['PermissionRequest', ...waiting('waiting-her:question')],
    ['Notification', ...waiting('waiting-her:question')],
    ['PostToolUse', ...working],
    ['Stop', ...free],
    ['SessionEnd', 'plain title'],
  ]);
  assert.deepEqual(await traceOf(eventsOf('permission-request-allowed'), live), [
    ['SessionStart', ...free],
    ['UserPromptSubmit', ...working],
    ['PreToolUse', ...working],
    ['PermissionRequest', ...waiting('waiting-her:permission')],
    ['Notification', ...waiting('waiting-her:permission')],
    ['PostToolUse', ...working],
    ['Stop', ...free],
    ['SessionEnd', 'plain title'],
  ]);
  assert.deepEqual(await traceOf(eventsOf('permission-request-denied'), live), [
    ['SessionStart', ...free],
    ['UserPromptSubmit', ...working],
    ['PreToolUse', ...working],
    ['PermissionRequest', ...waiting('waiting-her:permission')],
    ['Stop', ...free],
    ['SessionEnd', 'plain title'],
  ]);
  assert.deepEqual(await traceOf(eventsOf('interrupted-at-permission-request'), live), [
    ['SessionStart', ...free],
    ['UserPromptSubmit', ...working],
    ['PreToolUse', ...working],
    ['PermissionRequest', ...waiting('waiting-her:permission')],
    ['Interrupt', ...free],
    ['SessionEnd', 'plain title'],
  ]);
  stopPainel(live.painel);
});

test('a persona that asks for a permission while the Diretor works makes the studio wait for her until that persona goes on, and the title says so', async () => {
  const live = scene();
  const session = sessionOf(1);
  reportAll([
    session.started(), session.prompted(),
    session.launched(1, 1, 'motion-designer', 'Monte o Vídeo'), session.personaStarted(1, 'motion-designer'),
    session.toolStarted(2, 'Bash', { command: 'sleep 1' }, 1, 'motion-designer'),
    session.permissionRequested('Bash', { command: 'sleep 1' }, 1, 'motion-designer'),
  ], live);
  const asked = await stateAt(live.painel.address);
  assert.deepEqual(asked.directors.map(({ status, reason }) => ({ status, reason })), [{ status: 'waiting-her', reason: 'permission' }]);
  assert.equal(asked.title, WAITING_TITLE);
  reportAll([session.toolEnded(2, 'Bash', { command: 'sleep 1' }, 1, 'motion-designer')], live);
  const answered = await stateAt(live.painel.address);
  assert.deepEqual(answered.directors.map(({ status }) => status), ['working']);
  assert.equal(answered.title, PLAIN_TITLE);
  stopPainel(live.painel);
});

const sessionIdle = (live) => {
  const session = sessionOf(1);
  reportAll([session.started(), session.prompted(), session.stopped()], live);
  return session;
};

test('a Vídeo that estado reports as waiting for her makes the idle Diretor wait for her, names the Vídeo and puts it in the title, and a Vídeo that does not wait leaves him free', async () => {
  const quiet = scene({ document: ['Construção'] });
  sessionIdle(quiet);
  const free = await stateAt(quiet.painel.address);
  assert.deepEqual({ directors: free.directors.map(({ status }) => status), waiting: free.waiting, title: free.title }, { directors: ['free'], waiting: [], title: PLAIN_TITLE });
  stopPainel(quiet.painel);

  for (const [status, extra] of [['Revisão', ''], ['Briefing', ''], ['Construção', 'gate: aberto\n']]) {
    const live = scene({ document: [status, extra] });
    sessionIdle(live);
    const state = await stateAt(live.painel.address);
    assert.deepEqual(state.directors.map(({ status: directorStatus, reason }) => ({ status: directorStatus, reason })), [{ status: 'waiting-her', reason: 'video' }], status);
    assert.deepEqual(state.waiting, [{ project: PROJECT, video: VIDEO, status }], status);
    assert.equal(state.title, WAITING_TITLE, status);
    stopPainel(live.painel);
  }
});

test('a Vídeo waiting for her makes the studio wait for her while the Diretor works or waits for the others, without changing his state, and with no session known at all it still does', async () => {
  const live = scene({ document: ['Revisão'] });
  const bare = await stateAt(live.painel.address);
  assert.deepEqual({ directors: bare.directors, needed: bare.needed, neededReason: bare.neededReason, title: bare.title }, { directors: [], needed: true, neededReason: 'video', title: WAITING_TITLE });

  const session = sessionOf(1);
  reportAll([session.started(), session.prompted()], live);
  const busy = await stateAt(live.painel.address);
  assert.deepEqual(
    { directors: busy.directors.map(({ status }) => status), waiting: busy.waiting.length, needed: busy.needed, neededReason: busy.neededReason, title: busy.title },
    { directors: ['working'], waiting: 1, needed: true, neededReason: 'video', title: WAITING_TITLE },
  );
  reportAll([
    session.launching(1, 'motion-designer', 'Trabalhe'), session.launched(1, 1, 'motion-designer', 'Trabalhe'), session.personaStarted(1, 'motion-designer'), session.stopped(1),
  ], live);
  const others = await stateAt(live.painel.address);
  assert.deepEqual(
    { directors: others.directors.map(({ status }) => status), needed: others.needed, neededReason: others.neededReason, title: others.title },
    { directors: ['waiting-others'], needed: true, neededReason: 'video', title: WAITING_TITLE },
  );
  stopPainel(live.painel);
});

const personaSummary = ({ sessionNumber, persona, project, video, status }) => ({ sessionNumber, persona, project, video, status });
const byPersona = (first, second) => first.sessionNumber - second.sessionNumber || first.persona.localeCompare(second.persona) || String(first.video).localeCompare(String(second.video));

test('two personas at once, one persona on two Vídeos and two sessions of one Estúdio are each shown apart, each Diretor with his own state', async () => {
  const live = scene({ videos: [[PROJECT, VIDEO], [PROJECT, 'video-dois']] });
  const first = sessionOf(1);
  const second = sessionOf(2);
  const promptFor = (video) => `Trabalhe no vídeo projetos/${PROJECT}/videos/${video}`;
  reportAll([
    first.started(), first.prompted(),
    first.launching(1, 'motion-designer', promptFor(VIDEO)), first.launching(2, 'motion-designer', promptFor('video-dois')), first.launching(3, 'critico-de-roteiro', promptFor(VIDEO)),
    first.launched(1, 1, 'motion-designer', promptFor(VIDEO)), first.launched(2, 2, 'motion-designer', promptFor('video-dois')), first.launched(3, 3, 'critico-de-roteiro', promptFor(VIDEO)),
    first.personaStarted(1, 'motion-designer'), first.personaStarted(2, 'motion-designer'), first.personaStarted(3, 'critico-de-roteiro'),
    first.stopped(3),
    second.started(), second.prompted(),
    second.launching(1, 'verificador-de-fatos', promptFor('video-dois')), second.launched(1, 1, 'verificador-de-fatos', promptFor('video-dois')), second.personaStarted(1, 'verificador-de-fatos'),
    first.personaStopped(3, 'critico-de-roteiro', 'aprovado'),
  ], live);
  const state = await stateAt(live.painel.address);
  assert.deepEqual(state.personas.map(personaSummary).sort(byPersona), [
    { sessionNumber: 1, persona: 'critico-de-roteiro', project: PROJECT, video: VIDEO, status: 'finished' },
    { sessionNumber: 1, persona: 'motion-designer', project: PROJECT, video: 'video-dois', status: 'working' },
    { sessionNumber: 1, persona: 'motion-designer', project: PROJECT, video: VIDEO, status: 'working' },
    { sessionNumber: 2, persona: 'verificador-de-fatos', project: PROJECT, video: 'video-dois', status: 'working' },
  ]);
  assert.equal(new Set(state.personas.map((persona) => `${persona.session}/${persona.id}`)).size, 4);
  assert.deepEqual(state.directors.map(({ sessionNumber, status }) => ({ sessionNumber, status })), [{ sessionNumber: 1, status: 'waiting-others' }, { sessionNumber: 2, status: 'working' }]);
  stopPainel(live.painel);
});

test('the Vídeo of a persona comes from its prompt, then from the paths its tools use, and it is absent when neither names a folder of the Estúdio', async () => {
  const live = scene({ videos: [[PROJECT, VIDEO], [PROJECT, 'video-dois'], [PROJECT, 'vídeo com espaço']] });
  const session = sessionOf(1);
  const pathOf = (video) => `/home/criadora/Meu Estúdio/projetos/${PROJECT}/videos/${video}/roteiro.md`;
  const personas = [
    [1, 'Faça o trabalho', [['Read', { file_path: pathOf('video-dois') }]]],
    [2, `Trabalhe no vídeo projetos/${PROJECT}/videos/${VIDEO}`, [['Read', { file_path: pathOf('video-dois') }]]],
    [3, 'Faça o trabalho', [['Read', { file_path: pathOf('inventado') }], ['Grep', { pattern: 'projetos/*/videos/*' }]]],
    [4, 'Faça o trabalho', [['Bash', { command: `cat "${pathOf('vídeo com espaço')}" | head -5` }]]],
    [5, 'Faça o trabalho', [['mcp__plugin_estudio_services__narrate', { provider: 'kokoro', voice: 'pm_alex', folder: `/home/criadora/Meu Estúdio/projetos/${PROJECT}/videos/${VIDEO}/narracao`, pendentes: true }]]],
    [6, 'Faça o trabalho', [['Write', { file_path: '/tmp/fora.md', content: `projetos/${PROJECT}/videos/video-dois/roteiro.md` }]]],
    [7, 'Faça o trabalho', []],
  ];
  const events = [session.started(), session.prompted()];
  for (const [agent, prompt, tools] of personas) {
    events.push(session.launching(agent, 'motion-designer', prompt), session.launched(agent, agent, 'motion-designer', prompt), session.personaStarted(agent, 'motion-designer'));
    tools.forEach(([tool, input], index) => events.push(session.toolStarted(agent * 10 + index, tool, input, agent, 'motion-designer')));
  }
  reportAll(events, live);
  const state = await stateAt(live.painel.address);
  const videoOf = (agent) => state.personas.find((persona) => persona.id === agentIdOf(agent)).video;
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(videoOf), ['video-dois', VIDEO, null, 'vídeo com espaço', VIDEO, null, null]);
  stopPainel(live.painel);
});

test('the work of a persona comes from its tool, a render, a check and a narration from the command of a Bash call, and its sentence from a fixed pt-BR table', async () => {
  const live = scene();
  const session = sessionOf(1);
  const estudioCommand = (name) => `node "/plugin/scripts/estudio.mjs" ${name} "/home/criadora/Meu Estúdio" "canal" "video"`;
  const tools = [
    ['Read', { file_path: 'x' }, 'reading', 'Lendo o plano do Vídeo'],
    ['Write', { file_path: 'x' }, 'writing', 'Montando a edição do Vídeo'],
    ['Bash', { command: 'npx remotion render src/index.ts Vertical "entrega/v.mp4"' }, 'rendering', 'Renderizando a edição do Vídeo'],
    ['Bash', { command: 'cd estudio && npx remotion still src/index.ts Vertical foto.png --frame=75' }, 'rendering', 'Renderizando a edição do Vídeo'],
    ['Bash', { command: estudioCommand('partes-do-render') }, 'rendering', 'Renderizando a edição do Vídeo'],
    ['Bash', { command: estudioCommand('qc') }, 'checking', 'Conferindo o Vídeo'],
    ['Bash', { command: estudioCommand('prova') }, 'checking', 'Conferindo o Vídeo'],
    ['Bash', { command: estudioCommand('montar-narracao') }, 'narrating', 'Gerando a narração do Vídeo'],
    ['Bash', { command: 'cat roteiro.md' }, 'reading', 'Lendo o plano do Vídeo'],
    ['Bash', { command: 'sleep 3' }, 'working', 'Construindo a edição do Vídeo'],
    ['WebSearch', { query: 'segredo' }, 'searching', 'Buscando na internet'],
    ['mcp__plugin_estudio_services__narrate', {}, 'narrating', 'Gerando a narração do Vídeo'],
    ['mcp__plugin_estudio_services__generate_image', {}, 'imaging', 'Criando imagens para o Vídeo'],
    ['mcp__plugin_estudio_services__review_video', {}, 'checking', 'Conferindo o Vídeo'],
  ];
  const events = [session.started(), session.prompted()];
  tools.forEach(([tool, input], index) => events.push(session.personaStarted(index + 1, 'motion-designer'), session.toolStarted(index + 1, tool, input, index + 1, 'motion-designer')));
  reportAll(events, live);
  const { personas } = await stateAt(live.painel.address);
  const seen = tools.map((_, index) => personas.find((persona) => persona.id === agentIdOf(index + 1))).map(({ work, sentence }) => [work, sentence]);
  assert.deepEqual(seen, tools.map(([, , work, sentence]) => [work, sentence]));
  stopPainel(live.painel);
});

const SILENCE_LIMIT_MS = 5 * MINUTE;
const STEP_MS = 2000;

const personaWorking = (session, agent, { endWith } = {}) => [
  session.started(), session.prompted(),
  session.launching(agent, 'motion-designer', 'Trabalhe'), session.launched(agent, agent, 'motion-designer', 'Trabalhe'), session.personaStarted(agent, 'motion-designer'),
  session.toolStarted(agent, 'Read', { file_path: 'x' }, agent, 'motion-designer'),
  ...(endWith ?? []),
];

test('a session that ends mid-work ends its personas as cut off, leaves the ones that finished as finished and takes his Diretor away', async () => {
  const live = scene();
  const session = sessionOf(1);
  reportAll([
    ...personaWorking(session, 1), session.personaStarted(2, 'critico-de-roteiro'), session.personaStopped(2, 'critico-de-roteiro', 'aprovado'), session.ended(),
  ], live);
  const state = await stateAt(live.painel.address);
  assert.deepEqual(state.directors, []);
  assert.deepEqual(state.personas.map(({ persona, status }) => ({ persona, status })).sort((first, second) => first.persona.localeCompare(second.persona)), [
    { persona: 'critico-de-roteiro', status: 'finished' },
    { persona: 'motion-designer', status: 'cut-off' },
  ]);
  const cutOff = state.personas.find((persona) => persona.status === 'cut-off');
  assert.equal(cutOff.until, T0 + 8 * STEP_MS);
  stopPainel(live.painel);
});

const FETCH = { url: 'https://example.com' };
const DELEGATION = { subagent_type: 'web-fetch', prompt: 'Abra a página' };
const foregroundHelper = (session, agent, answer = { status: 'completed' }) => [
  session.started(), session.prompted(),
  session.toolStarted(1, 'Agent', DELEGATION),
  session.toolStarted(2, 'WebFetch', FETCH, agent), session.toolEnded(2, 'WebFetch', FETCH, agent),
  session.toolAnswered(1, 'Agent', DELEGATION, { ...answer, agentId: agentIdOf(agent), agentType: 'web-fetch' }),
];

test('a foreground helper whose start and stop never reach the Painel is working while its call is open and finished when the call answers completed, and the end of the session does not cut it off', async () => {
  const live = scene();
  const session = sessionOf(1);
  const shown = async () => (await stateAt(live.painel.address)).personas.map(({ persona, status, endText }) => ({ persona, status, endText }));

  reportAll(foregroundHelper(session, 7).slice(0, -1), live);
  assert.deepEqual(await shown(), [{ persona: 'helper', status: 'working', endText: null }]);

  reportAll([...foregroundHelper(session, 7).slice(-1), session.stopped(), session.ended()], live);
  assert.deepEqual(await shown(), [{ persona: 'helper', status: 'finished', endText: 'terminou' }]);
  stopPainel(live.painel);
});

test('a recorded foreground helper, with its start and its stop taken away, still ends when the call that started it answers', async () => {
  const live = scene();
  const recorded = eventsOf('foreground-helper').filter((event) => !['SubagentStart', 'SubagentStop', 'SessionEnd'].includes(event.hook_event_name));
  reportAll(recorded, live);
  const { personas } = await stateAt(live.painel.address);
  assert.deepEqual(personas.map(({ persona, status, endText }) => ({ persona, status, endText })), [{ persona: 'helper', status: 'finished', endText: 'terminou' }]);
  stopPainel(live.painel);
});

test('a foreground persona that answers completed keeps the verdict of its own stop, whichever of the two arrives first', async () => {
  const stopFirst = scene();
  const session = sessionOf(1);
  const judging = { subagent_type: 'estudio:critico-de-roteiro', prompt: `Julgue projetos/${PROJECT}/videos/${VIDEO}/roteiro.md` };
  const delegated = (stops) => [
    session.started(), session.prompted(),
    session.toolStarted(1, 'Agent', judging),
    session.personaStarted(3, 'critico-de-roteiro'), session.toolStarted(2, 'Read', { file_path: 'x' }, 3, 'critico-de-roteiro'),
    ...stops,
  ];
  const answered = session.toolAnswered(1, 'Agent', judging, { status: 'completed', agentId: agentIdOf(3), agentType: 'estudio:critico-de-roteiro' });
  const stopped = session.personaStopped(3, 'critico-de-roteiro', 'aprovado');

  reportAll(delegated([stopped, answered]), stopFirst);
  const [first] = (await stateAt(stopFirst.painel.address)).personas;
  assert.deepEqual({ status: first.status, verdict: first.verdict, result: first.result }, { status: 'finished', verdict: 'approved', result: 'aprovado' });
  stopPainel(stopFirst.painel);

  const answerFirst = scene();
  reportAll(delegated([answered]), answerFirst);
  const [working] = (await stateAt(answerFirst.painel.address)).personas;
  assert.equal(working.status, 'working', 'a Crítico ends with its own stop, which carries the verdict');
  reportAll([stopped], answerFirst);
  const [done] = (await stateAt(answerFirst.painel.address)).personas;
  assert.deepEqual({ status: done.status, verdict: done.verdict, result: done.result }, { status: 'finished', verdict: 'approved', result: 'aprovado' });
  stopPainel(answerFirst.painel);
});

test('a persona with no news for the limit and no tool running is shown with no news, one that is inside the limit or has a tool running is not, and a late event brings it back', async () => {
  const session = sessionOf(1);
  const quiet = personaWorking(session, 1, { endWith: [session.toolEnded(1, 'Read', { file_path: 'x' }, 1, 'motion-designer'), session.stopped(1)] });
  const running = personaWorking(session, 1, { endWith: [session.stopped(1)] });
  const lastNews = T0 + 6 * STEP_MS;
  const lastNewsRunning = T0 + 5 * STEP_MS;
  const statusAt = async (events, now) => {
    const live = scene({ now });
    reportAll(events, live);
    const { personas, directors } = await stateAt(live.painel.address);
    stopPainel(live.painel);
    return { status: personas[0].status, lastNews: personas[0].lastNews, director: directors[0].status };
  };
  assert.deepEqual(await statusAt(quiet, lastNews + SILENCE_LIMIT_MS), { status: 'working', lastNews, director: 'waiting-others' });
  assert.deepEqual(await statusAt(quiet, lastNews + SILENCE_LIMIT_MS + 1), { status: 'silent', lastNews, director: 'free' });
  assert.deepEqual(await statusAt(running, lastNewsRunning + 60 * MINUTE), { status: 'working', lastNews: lastNewsRunning, director: 'waiting-others' });

  const live = scene({ now: lastNews + SILENCE_LIMIT_MS + 1 });
  reportAll(quiet, live);
  assert.equal((await stateAt(live.painel.address)).personas[0].status, 'silent');
  live.clock.at = lastNews + SILENCE_LIMIT_MS + 1;
  reportAll([session.toolStarted(9, 'Bash', { command: 'sleep 1' }, 1, 'motion-designer')], live);
  assert.equal((await stateAt(live.painel.address)).personas[0].status, 'working');
  stopPainel(live.painel);
});

const withoutNow = ({ now, ...state }) => state;
const reasonOf = ({ from, reason, event, type }) => ({ from, reason, ...(event ? { event } : {}), ...(type ? { type } : {}) });

test('events out of order leave the state as the events in order would, and the log names each one', async () => {
  const live = scene({ now: T0 + 60 * MINUTE });
  live.clock = clockOf(T0, 100);
  const session = sessionOf(1);
  const prompt = `Trabalhe no vídeo projetos/${PROJECT}/videos/${VIDEO}`;
  reportAll([
    session.started(), session.prompted(),
    session.launched(1, 1, 'motion-designer', prompt), session.launching(1, 'motion-designer', prompt),
    session.toolEnded(2, 'Read', { file_path: 'x' }, 1, 'motion-designer'), session.toolStarted(2, 'Read', { file_path: 'x' }, 1, 'motion-designer'),
    session.personaStopped(1, 'motion-designer'), session.toolEnded(3, 'Read', { file_path: 'x' }, 1, 'motion-designer'), session.personaStarted(1, 'motion-designer'),
    session.personaStarted(2, 'critico-de-roteiro'), session.toolEnded(5, 'Read', { file_path: 'x' }, 2, 'critico-de-roteiro'), session.toolStarted(5, 'Read', { file_path: 'x' }, 2, 'critico-de-roteiro'),
    session.stopped(),
  ], live);
  const state = await stateAt(live.painel.address);
  assert.deepEqual(state.personas.map(({ persona, project, video, status }) => ({ persona, project, video, status })), [
    { persona: 'critico-de-roteiro', project: null, video: null, status: 'silent' },
    { persona: 'motion-designer', project: PROJECT, video: VIDEO, status: 'finished' },
  ]);
  assert.deepEqual(state.directors.map(({ status }) => status), ['free']);
  const outOfOrder = reasonsIn(live.data).filter(({ reason }) => reason === 'out-of-order').map(reasonOf);
  assert.deepEqual(outOfOrder, [
    { from: 'server', reason: 'out-of-order', type: 'launch' },
    { from: 'server', reason: 'out-of-order', type: 'tool-end' },
    { from: 'server', reason: 'out-of-order', type: 'tool-end' },
    { from: 'server', reason: 'out-of-order', type: 'persona-start' },
    { from: 'server', reason: 'out-of-order', type: 'tool-end' },
  ]);
  stopPainel(live.painel);
});

test('an unknown event, an unknown kind of record and damaged lines leave the state as it was, and the log names the reason of each one without a word of them', async () => {
  const live = scene();
  const session = sessionOf(1);
  const inOrder = [session.started(), session.prompted(), session.launching(1, 'motion-designer', 'Trabalhe'), session.launched(1, 1, 'motion-designer', 'Trabalhe'), session.personaStarted(1, 'motion-designer')];
  reportAll(inOrder, live);
  const before = withoutNow(await stateAt(live.painel.address));

  const damaged = ['{"hook_event_name": "PostToolUse", "session_id"', '', 'SEGREDO não é json', '[]', 'null', '42', '{}', '{"hook_event_name":"PostToolUse"}', '{"session_id":"../../fora","hook_event_name":"Stop"}'];
  const feed = (input) => report({ hook_event_name: 'Stop' }, { ...live, input });
  for (const input of damaged) assert.equal(feed(input).status, 0, input);
  feed(JSON.stringify({ ...session.started(), hook_event_name: 'Eclipse SEGREDO' }));
  feed(JSON.stringify({ ...session.started(), hook_event_name: 'Eclipse' }));
  feed(JSON.stringify({
    ...session.started(), hook_event_name: 'PostToolUse', tool_name: 'Agent', tool_use_id: 'toolu_x', tool_input: { subagent_type: 'estudio:motion-designer' }, tool_response: {},
  }));
  const logFile = filesUnder(painelFolderIn(live.data)).find((file) => file.endsWith(`${session.id}.jsonl`));
  fs.appendFileSync(logFile, [
    'SEGREDO {not json',
    JSON.stringify({ t: T0, session: session.id, type: 'teletransporte' }),
    JSON.stringify({ type: 'prompt', session: session.id }),
    JSON.stringify({ t: T0, type: 'prompt', session: 'não é um id', agent: 'a1' }),
    JSON.stringify([1, 2]),
  ].map((line) => `${line}\n`).join(''));
  const after = withoutNow(await stateAt(live.painel.address));
  assert.deepEqual(after, before);

  const reasons = reasonsIn(live.data).filter(({ reason }) => reason !== 'out-of-order').map(reasonOf);
  assert.deepEqual(reasons.filter(({ from }) => from === 'reporter'), [
    ...Array(6).fill({ from: 'reporter', reason: 'damaged-event' }),
    ...Array(3).fill({ from: 'reporter', reason: 'no-session' }),
    { from: 'reporter', reason: 'unknown-event' },
    { from: 'reporter', reason: 'unknown-event', event: 'Eclipse' },
    { from: 'reporter', reason: 'no-agent-id', event: 'PostToolUse' },
  ]);
  assert.deepEqual(reasons.filter(({ from }) => from === 'server'), [
    { from: 'server', reason: 'damaged-line' },
    { from: 'server', reason: 'unknown-record', type: 'teletransporte' },
    { from: 'server', reason: 'damaged-record', type: 'prompt' },
    { from: 'server', reason: 'damaged-record', type: 'prompt' },
    { from: 'server', reason: 'damaged-line' },
  ]);
  assert.equal(JSON.stringify(reasonsIn(live.data)).includes('SEGREDO'), false);
  stopPainel(live.painel);
});

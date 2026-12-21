import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  dataFolderWithNode, estudioWithVideos, eventsOf, openPainel, reportAll, stopPainel,
} from './support/painel.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const journeyPainel = path.join(repoRoot, 'scripts', 'journey-painel.mjs');

const waitUntil = async (check, what, limitMs = 15000) => {
  const deadline = Date.now() + limitMs;
  for (;;) {
    const found = check();
    if (found) return found;
    if (Date.now() > deadline) throw new Error(`never happened: ${what}`);
    await new Promise((resolve) => { setTimeout(resolve, 100); });
  }
};

const observedLines = (evidence) => {
  const file = path.join(evidence, 'painel', 'estados.jsonl');
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
};

const observedStates = (evidence) => observedLines(evidence).filter((line) => line.state);

function startObserving(evidence, data) {
  const child = spawn(process.execPath, [journeyPainel, 'observe', evidence, data], { stdio: ['ignore', 'pipe', 'pipe'] });
  const ended = new Promise((resolve) => { child.on('close', (status, signal) => resolve({ status, signal })); });
  return {
    stop: async () => {
      child.kill('SIGTERM');
      return ended;
    },
  };
}

test('the observer records what the Painel sent, with the time it arrived, from before the Painel opened until the last event', async () => {
  const evidence = newTemporaryFolder('estudio-journey-painel-');
  const estudio = estudioWithVideos();
  const data = dataFolderWithNode();
  const observer = startObserving(evidence, data);

  const painel = openPainel(estudio, data);
  const events = eventsOf('critic-rejects');
  reportAll(events, { estudio, data });

  const finished = await waitUntil(
    () => observedStates(evidence).find(({ state }) => state.personas.some((persona) => persona.status === 'finished')),
    'a state with the Crítico finished',
  );
  const ended = await observer.stop();
  stopPainel(painel);

  assert.deepEqual(ended, { status: 0, signal: null });
  const [critic] = finished.state.personas;
  assert.deepEqual(
    { persona: critic.persona, video: critic.video, status: critic.status, verdict: critic.verdict, result: critic.result },
    { persona: 'critico-de-roteiro', video: 'video-um', status: 'finished', verdict: 'rejected', result: 'reprovou: sem gancho' },
  );
  assert.match(finished.at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  assert.deepEqual(observedLines(evidence).filter((line) => line.event === 'connected').map((line) => line.port), [painel.port]);
  const recorded = fs.readFileSync(path.join(evidence, 'painel', 'estados.jsonl'), 'utf8');
  assert.doesNotMatch(recorded, new RegExp(painel.token), 'the token of the address never reaches the evidence');
});

const runCli = (...args) => spawnSync(process.execPath, [journeyPainel, ...args], { encoding: 'utf8' });

const taskStarted = (id, agentType, prompt, writtenAt) => ({
  type: 'system', subtype: 'task_started', task_id: id, task_type: 'local_agent', subagent_type: agentType, description: 'a persona', prompt, written_at: writtenAt,
});
const taskEnded = (id, status, summary, writtenAt) => [
  { type: 'system', subtype: 'task_updated', task_id: id, patch: { status, end_time: Date.parse(writtenAt) }, written_at: writtenAt },
  { type: 'system', subtype: 'task_notification', task_id: id, status, summary, written_at: writtenAt },
];

function writeTurn(evidence, events, number = '01') {
  const folder = path.join(evidence, 'turns');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, `${number}.jsonl`), `${events.map((event) => JSON.stringify(event)).join('\n')}\n`);
}

function writeObserved(evidence, moments) {
  fs.mkdirSync(path.join(evidence, 'painel'), { recursive: true });
  const lines = moments.map(([at, personas, directors = []]) => JSON.stringify({ at, state: { now: Date.parse(at), personas, directors } }));
  fs.writeFileSync(path.join(evidence, 'painel', 'estados.jsonl'), `${lines.join('\n')}\n`);
}

const shownPersona = (fields) => ({
  persona: 'critico-de-roteiro', name: 'Crítico de roteiro', project: 'canal', video: 'video-um', status: 'working', verdict: null, result: null, ...fields,
});

test('the comparison lines a persona of the transcript up with what the Painel showed of it, from a recorded session', async () => {
  const evidence = newTemporaryFolder('estudio-journey-painel-');
  const estudio = estudioWithVideos();
  const data = dataFolderWithNode();
  const observer = startObserving(evidence, data);
  const painel = openPainel(estudio, data);
  reportAll(eventsOf('critic-rejects'), { estudio, data });
  await waitUntil(
    () => observedStates(evidence).find(({ state }) => state.personas.some((persona) => persona.status === 'finished')),
    'a state with the Crítico finished',
  );
  await observer.stop();
  stopPainel(painel);
  const prompt = 'Leia o roteiro projetos/canal-teste/videos/video-um/roteiro.md e dê o veredito';
  writeTurn(evidence, [
    taskStarted('a0000000000000001', 'estudio:critico-de-roteiro', prompt, '2026-12-21T01:00:00.000Z'),
    ...taskEnded('a0000000000000001', 'completed', '**Veredito: reprovado**\n\nsem-gancho: a abertura não prende.', '2026-12-21T01:00:30.000Z'),
  ]);

  const ran = runCli('compare', evidence);
  assert.equal(ran.status, 0, ran.stderr);
  const [row] = JSON.parse(ran.stdout).rows;
  assert.deepEqual(row.problems, []);
  assert.deepEqual(
    { persona: row.painel.persona, video: row.painel.video, status: row.painel.status, result: row.painel.result },
    { persona: 'critico-de-roteiro', video: 'video-um', status: 'finished', result: 'reprovou: sem gancho' },
  );
  assert.deepEqual(row.transcript, { status: 'completed', video: 'video-um', verdict: 'rejected', firstLine: '**Veredito: reprovado**' });
});

test('the comparison names each miss: a persona never shown, one on the wrong Vídeo, one that ended another way, a wrong result and one the transcript never had', () => {
  const evidence = newTemporaryFolder('estudio-journey-painel-');
  const videoOneFolder = 'projetos/canal/videos/video-um/';
  const videoTwoFolder = 'projetos/canal/videos/video-dois/';
  writeTurn(evidence, [
    taskStarted('a1', 'estudio:critico-de-roteiro', videoOneFolder, '2026-12-21T01:00:00.000Z'),
    ...taskEnded('a1', 'completed', 'Veredito: aprovado', '2026-12-21T01:00:10.000Z'),
    taskStarted('a2', 'estudio:verificador-de-fatos', videoOneFolder, '2026-12-21T01:00:01.000Z'),
    ...taskEnded('a2', 'completed', 'Veredito: duvidas', '2026-12-21T01:00:11.000Z'),
    taskStarted('a3', 'estudio:critico-de-roteiro', videoTwoFolder, '2026-12-21T01:00:02.000Z'),
    ...taskEnded('a3', 'stopped', '', '2026-12-21T01:00:12.000Z'),
    taskStarted('a4', 'estudio:critico-de-roteiro', videoOneFolder, '2026-12-21T01:00:03.000Z'),
    ...taskEnded('a4', 'completed', 'Veredito: aprovado', '2026-12-21T01:00:13.000Z'),
    taskStarted('a5', 'web-fetch', 'Read https://example.org', '2026-12-21T01:00:04.000Z'),
    ...taskEnded('a5', 'completed', 'I read the page.', '2026-12-21T01:00:14.000Z'),
  ]);
  writeObserved(evidence, [
    ['2026-12-21T01:00:02.000Z', [
      shownPersona({ id: 'a1' }),
      shownPersona({ id: 'a3', video: 'video-um' }),
      shownPersona({ id: 'a4' }),
      shownPersona({ id: 'a5', persona: 'helper', name: 'Ajudante', video: null }),
      shownPersona({ id: 'a9', persona: 'motion-designer', name: 'Motion designer' }),
    ]],
    ['2026-12-21T01:00:12.000Z', [
      shownPersona({ id: 'a1', status: 'finished', verdict: 'approved', result: 'aprovado' }),
      shownPersona({ id: 'a3', video: 'video-um', status: 'finished', verdict: 'finished', result: 'terminou' }),
      shownPersona({ id: 'a4', status: 'finished', verdict: 'rejected', result: 'reprovou' }),
      shownPersona({ id: 'a5', persona: 'helper', name: 'Ajudante', video: null, status: 'finished', verdict: 'finished', result: 'terminou' }),
      shownPersona({ id: 'a9', persona: 'motion-designer', name: 'Motion designer', status: 'working' }),
    ], [{ status: 'working' }]],
    ['2026-12-21T01:00:13.000Z', [], [{ status: 'free' }, { status: 'working' }]],
  ]);

  const ran = runCli('compare', evidence);
  assert.equal(ran.status, 0, ran.stderr);
  const report = JSON.parse(ran.stdout);
  assert.deepEqual(report.rows.map((row) => [row.id, row.problems]), [
    ['a1', []],
    ['a2', ['not-shown']],
    ['a3', ['wrong-video', 'wrong-end']],
    ['a4', ['wrong-result']],
    ['a5', []],
  ]);
  assert.deepEqual(report.onlyInPainel.map((persona) => persona.id), ['a9']);
  assert.deepEqual(report.directorStates, ['free', 'working']);
  assert.deepEqual(report.summary, {
    personas: 5, shown: 4, notShown: 1, wrongPersona: 0, wrongVideo: 1, wrongEnd: 1, wrongResult: 1, onlyInPainel: 1,
  });
  assert.equal(report.rows[0].painel.appearedAfter, 2);
  assert.equal(report.rows[0].painel.endShownAfter, 2);
});

test('a persona the transcript has not seen end is no miss while the Painel shows it working, and is one when the Painel says it finished', () => {
  const evidence = newTemporaryFolder('estudio-journey-painel-');
  writeTurn(evidence, [
    taskStarted('a1', 'estudio:motion-designer', '', '2026-12-21T01:00:00.000Z'),
    taskStarted('a2', 'estudio:critico-de-roteiro', '', '2026-12-21T01:00:01.000Z'),
  ]);
  writeObserved(evidence, [['2026-12-21T01:00:05.000Z', [
    shownPersona({ id: 'a1', persona: 'motion-designer', name: 'Motion designer', video: null }),
    shownPersona({ id: 'a2', video: null, status: 'finished', verdict: 'finished', result: 'terminou' }),
  ]]]);

  const { rows } = JSON.parse(runCli('compare', evidence).stdout);
  assert.deepEqual(rows.map((row) => [row.id, row.endedAt, row.problems]), [['a1', null, []], ['a2', null, ['wrong-end']]]);
});

test('the comparison as a table says each miss in words and totals them', () => {
  const evidence = newTemporaryFolder('estudio-journey-painel-');
  writeTurn(evidence, [taskStarted('a1', 'estudio:motion-designer', '', '2026-12-21T01:00:00.000Z'), ...taskEnded('a1', 'completed', 'pronto', '2026-12-21T01:00:05.000Z')]);
  writeObserved(evidence, [['2026-12-21T01:00:01.000Z', []]]);

  const ran = runCli('compare', evidence, '--markdown');
  assert.equal(ran.status, 0, ran.stderr);
  assert.match(ran.stdout, /^\| Persona in the transcript \|/);
  assert.match(ran.stdout, /\| estudio:motion-designer \| - \| 0 \| 5 \| completed \| pronto \| - \| - \| - \| - \| - \| not-shown \|/);
  assert.match(ran.stdout, /0 of 1 personas shown; not shown 1,/);
});

test('the comparison refuses a folder with no observed Painel and says why', () => {
  const evidence = newTemporaryFolder('estudio-journey-painel-');
  writeTurn(evidence, []);
  const ran = runCli('compare', evidence);
  assert.equal(ran.status, 2);
  assert.match(ran.stderr, /^journey-painel: .* is not a verify-estudio evidence folder: it has no painel\/estados\.jsonl\n$/);
});

function writeTurnResults(evidence, results) {
  const folder = path.join(evidence, 'turns');
  fs.mkdirSync(folder, { recursive: true });
  results.forEach((result, index) => fs.writeFileSync(path.join(folder, `${String(index + 1).padStart(2, '0')}.json`), JSON.stringify(result)));
}

const resultOfSession = (session, cost, models) => ({
  type: 'result', session_id: session, total_cost_usd: cost, num_turns: 3,
  modelUsage: Object.fromEntries(Object.entries(models).map(([model, [input, output, cacheRead, cacheCreation]]) => [model, {
    inputTokens: input, outputTokens: output, cacheReadInputTokens: cacheRead, cacheCreationInputTokens: cacheCreation, costUSD: 0,
  }])),
});

function runWith(cost, output) {
  const evidence = newTemporaryFolder('estudio-journey-painel-');
  writeTurnResults(evidence, [
    resultOfSession('s1', cost / 2, { opus: [1, output / 4, 100, 10] }),
    resultOfSession('s1', cost, { opus: [10, output, 1000, 100], sonnet: [5, 50, 500, 50] }),
  ]);
  return evidence;
}

test('the token use of a run is the last result of each session, which holds the whole session including the personas', () => {
  const evidence = newTemporaryFolder('estudio-journey-painel-');
  writeTurnResults(evidence, [
    resultOfSession('s1', 1, { opus: [1, 10, 100, 10] }),
    resultOfSession('s1', 3, { opus: [10, 100, 1000, 100], sonnet: [5, 50, 500, 50] }),
    resultOfSession('s2', 2, { opus: [2, 20, 200, 20] }),
  ]);

  const ran = runCli('tokens', `open=${evidence}`, `closed=${evidence}`);
  assert.equal(ran.status, 0, ran.stderr);
  const [run] = JSON.parse(ran.stdout).runs;
  assert.deepEqual(
    { sessions: run.sessions, costUSD: run.costUSD, outputTokens: run.outputTokens, freshInputTokens: run.freshInputTokens, cacheReadTokens: run.cacheReadTokens },
    { sessions: 2, costUSD: 5, outputTokens: 170, freshInputTokens: 10 + 100 + 5 + 50 + 2 + 20, cacheReadTokens: 1000 + 500 + 200 },
  );
});

test('the difference between the Painel open and closed is told beside the spread of runs with the same Painel, which is the noise', () => {
  const open = runWith(10, 1000);
  const closedOne = runWith(11, 1100);
  const closedTwo = runWith(9, 900);

  const ran = runCli('tokens', `open=${open}`, `closed=${closedOne}`, `closed=${closedTwo}`);
  assert.equal(ran.status, 0, ran.stderr);
  const report = JSON.parse(ran.stdout);
  assert.deepEqual(report.noise, { costUSD: 2, outputTokens: 200, freshInputTokens: 0, cacheReadTokens: 0 });
  assert.deepEqual(report.difference, { costUSD: 0, outputTokens: 0, freshInputTokens: 0, cacheReadTokens: 0 });
  assert.deepEqual(report.withinNoise, { costUSD: true, outputTokens: true, freshInputTokens: true, cacheReadTokens: true });

  const dearer = runWith(14, 1000);
  const beyond = JSON.parse(runCli('tokens', `open=${dearer}`, `closed=${closedOne}`, `closed=${closedTwo}`).stdout);
  assert.equal(beyond.difference.costUSD, 4);
  assert.equal(beyond.withinNoise.costUSD, false);
});

test('with one run for each Painel the noise is not known and the table says so', () => {
  const ran = runCli('tokens', `open=${runWith(10, 1000)}`, `closed=${runWith(9, 900)}`, '--markdown');
  assert.equal(ran.status, 0, ran.stderr);
  assert.match(ran.stdout, /\| within the noise \| \| n\/a \| n\/a \| n\/a \| n\/a \|/);
  assert.match(ran.stdout, /\| open minus closed \(mean\) \| \| 1 \| 100 \|/);
});

test('the token comparison needs one run with the Painel open and one with it closed', () => {
  const ran = runCli('tokens', `open=${runWith(10, 1000)}`);
  assert.equal(ran.status, 2);
  assert.match(ran.stderr, /usage: /);
});

test('the results of a run are its personas with their Vídeo, end and verdict, and where each Vídeo stood at the end, with no Painel needed', () => {
  const evidence = newTemporaryFolder('estudio-journey-painel-');
  writeTurn(evidence, [
    taskStarted('a1', 'estudio:critico-de-roteiro', 'projetos/canal/videos/video-um/', '2026-12-21T01:00:00.000Z'),
    ...taskEnded('a1', 'completed', '**Verdict: reprovado**\n\nsem-gancho: flat', '2026-12-21T01:00:10.000Z'),
    taskStarted('a2', 'general-purpose', 'Read a page', '2026-12-21T01:00:01.000Z'),
    ...taskEnded('a2', 'stopped', '', '2026-12-21T01:00:12.000Z'),
  ]);
  fs.mkdirSync(path.join(evidence, 'estado'));
  fs.writeFileSync(path.join(evidence, 'estado', 'final.json'), JSON.stringify({
    projetos: [{ id: 'canal', videos: [{ id: 'video-um', status: 'Narração' }, { id: 'video-dois', status: 'Roteiro' }] }],
  }));

  const ran = runCli('results', evidence);
  assert.equal(ran.status, 0, ran.stderr);
  assert.deepEqual(JSON.parse(ran.stdout), {
    personas: [
      { agentType: 'estudio:critico-de-roteiro', video: 'video-um', status: 'completed', verdict: 'rejected' },
      { agentType: 'general-purpose', video: null, status: 'stopped', verdict: null },
    ],
    videos: [{ project: 'canal', video: 'video-um', status: 'Narração' }, { project: 'canal', video: 'video-dois', status: 'Roteiro' }],
  });
});

const progressOf = (id, tokens) => ({ type: 'system', subtype: 'task_progress', task_id: id, usage: { total_tokens: tokens, tool_uses: 1, duration_ms: 1000 } });

function runWithPersonas(...personas) {
  const evidence = newTemporaryFolder('estudio-journey-painel-');
  writeTurnResults(evidence, [resultOfSession('s1', 1, { opus: [1, 1, 1, 1] })]);
  writeTurn(evidence, personas.flatMap(([agentType, ...tokens], index) => tokens.flatMap((total, round) => {
    const id = `a${index}-${round}`;
    return [taskStarted(id, agentType, '', '2026-12-21T01:00:00.000Z'), progressOf(id, total - 10), progressOf(id, total)];
  })));
  return evidence;
}

test('the token use of each kind of persona is its tokens at the end of each run, so a run that took more rounds does not hide a difference', () => {
  const critic = 'estudio:critico-de-roteiro';
  const checker = 'estudio:verificador-de-fatos';
  const open = runWithPersonas([critic, 6400, 6500], [checker, 15000]);
  const closedOne = runWithPersonas([critic, 6500, 6600, 6700, 6500], [checker, 15100, 15300]);
  const closedTwo = runWithPersonas([critic, 6300, 6500]);

  const report = JSON.parse(runCli('tokens', `open=${open}`, `closed=${closedOne}`, `closed=${closedTwo}`).stdout);
  assert.deepEqual(report.personas[critic], {
    open: { runs: 2, tokensPerRun: 6450 }, closed: { runs: 6, tokensPerRun: 6516.7 }, noise: 175, difference: -66.7, withinNoise: true,
  });
  assert.deepEqual(report.personas[checker], {
    open: { runs: 1, tokensPerRun: 15000 }, closed: { runs: 2, tokensPerRun: 15200 }, noise: null, difference: -200, withinNoise: null,
  });

  const dearer = JSON.parse(runCli('tokens', `open=${runWithPersonas([critic, 7600, 7800])}`, `closed=${closedOne}`, `closed=${closedTwo}`).stdout);
  assert.equal(dearer.personas[critic].withinNoise, false);
});

test('the token table names each kind of persona with its tokens for each run and the noise', () => {
  const critic = 'estudio:critico-de-roteiro';
  const ran = runCli('tokens', `open=${runWithPersonas([critic, 6400])}`, `closed=${runWithPersonas([critic, 6500])}`, `closed=${runWithPersonas([critic, 6300])}`, '--markdown');
  assert.equal(ran.status, 0, ran.stderr);
  assert.match(ran.stdout, /\| Persona \| Painel open \| Painel closed \| Open minus closed \| Noise \| Within the noise \|/);
  assert.match(ran.stdout, /\| critico-de-roteiro \| 6400 \(1 runs\) \| 6400 \(2 runs\) \| 0 \| 200 \| yes \|/);
});

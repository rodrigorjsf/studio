import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const journeyTiming = path.join(repoRoot, 'scripts', 'journey-timing.mjs');

const roots = [];
after(() => roots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

const START = Date.parse('2026-12-01T10:00:00Z');
const SECOND = 1000;
const at = (seconds) => new Date(START + seconds * SECOND).toISOString();
const localTime = (seconds) => new Date(START + seconds * SECOND - 3 * 3600 * SECOND).toISOString().replace(/\.\d+Z$/, '-03:00');

let sequence = 0;
const nextUuid = () => `event-${sequence += 1}`;
const toolUse = (id, name, input) => ({ type: 'tool_use', id, name, input });
const assistant = (seconds, messageId, ...blocks) => ({
  type: 'assistant', uuid: nextUuid(), timestamp: at(seconds), message: { id: messageId, role: 'assistant', content: blocks },
});
const toolResults = (seconds, ...ids) => ({
  type: 'user', uuid: nextUuid(), timestamp: at(seconds), message: { role: 'user', content: ids.map((id) => ({ type: 'tool_result', tool_use_id: id, content: 'ok' })) },
});
const creatorPrompt = (seconds, text) => ({ type: 'user', uuid: nextUuid(), timestamp: at(seconds), message: { role: 'user', content: text } });
const talk = (seconds, messageId) => assistant(seconds, messageId, { type: 'text', text: 'pronto' });
const estudio = (command) => `"/node" "/plugin/estudio/scripts/estudio.mjs" ${command} "." "Projeto" "Vídeo"`;

const writeJsonl = (file, events) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${events.map((event) => JSON.stringify(event)).join('\n')}\n`);
};

function evidenceFolder({ turns, main, subagents = {} }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-journey-'));
  roots.push(root);
  const log = turns.flatMap(([from, to], index) => {
    const number = String(index + 1).padStart(2, '0');
    return [`turn ${number}: ${localTime(from)} started`, `turn ${number}: ${localTime(to)} exit 0`];
  });
  fs.writeFileSync(path.join(root, 'turns.log'), `${log.join('\n')}\n`);
  const session = path.join(root, 'transcripts', 'sandbox-folder', 'session-1');
  writeJsonl(`${session}.jsonl`, main.map((event) => ({ ...event, isSidechain: false })));
  for (const [name, events] of Object.entries(subagents)) {
    writeJsonl(path.join(session, 'subagents', `agent-${name}.jsonl`), events.map((event) => ({ ...event, isSidechain: true })));
  }
  return root;
}

const timing = (root, ...flags) => spawnSync(process.execPath, [journeyTiming, root, '--kind', 'narrado', ...flags], { encoding: 'utf8' });
const reportOf = (root) => {
  const run = timing(root);
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout);
};
const phaseOf = (report, name) => report.phases.find((phase) => phase.phase === name);

function twoPhaseJourney() {
  return evidenceFolder({
    turns: [[0, 600], [1800, 1860]],
    main: [
      creatorPrompt(5, '/estudio:novo-video'),
      assistant(20, 'm1', toolUse('b1', 'Bash', { command: estudio('novo-video') })),
      toolResults(50, 'b1'),
      assistant(120, 'm2', toolUse('a1', 'Agent', { subagent_type: 'general-purpose', description: 'Find sources' })),
      toolResults(295, 'a1'),
      assistant(300, 'm3', toolUse('b2', 'Bash', { command: estudio('nova-versao') })),
      toolResults(310, 'b2'),
      talk(540, 'm4'),
      creatorPrompt(1805, 'aprovar'),
      talk(1830, 'm5'),
    ],
    subagents: {
      x: [assistant(150, 'mx', toolUse('s1', 'Bash', { command: 'sleep 60' })), toolResults(210, 's1')],
      y: [assistant(180, 'my', toolUse('s2', 'Bash', { command: 'sleep 60' })), toolResults(240, 's2')],
    },
  });
}

test('wall time is split per phase into commands and model, with commands that overlap counted once and the gap between turns left out', () => {
  const report = reportOf(twoPhaseJourney());

  assert.equal(report.kind, 'narrado');
  assert.equal(report.turns, 2);
  assert.equal(report.wallMs, 660 * SECOND);
  assert.deepEqual(report.phases.map((phase) => phase.phase), ['Setup', 'Ideia', 'v01 build']);
  assert.deepEqual(
    report.phases.map(({ wallMs, modelMs, commandMs, webMs }) => [wallMs, modelMs, commandMs, webMs].map((ms) => ms / SECOND)),
    [[5, 5, 0, 0], [290, 170, 120, 0], [365, 355, 10, 0]],
  );
  assert.deepEqual(report.total.wallMs, 660 * SECOND);
  assert.equal(report.total.commandMs, 130 * SECOND);
});

test('each phase counts its tool calls by kind and its model turns, subagents included', () => {
  const report = reportOf(twoPhaseJourney());

  assert.deepEqual(phaseOf(report, 'Ideia').toolCalls, { total: 4, bash: 3, mcp: 0, web: 0, agent: 1, other: 0 });
  assert.equal(phaseOf(report, 'Ideia').modelTurns, 4);
  assert.deepEqual(phaseOf(report, 'v01 build').toolCalls, { total: 1, bash: 1, mcp: 0, web: 0, agent: 0, other: 0 });
  assert.equal(phaseOf(report, 'v01 build').modelTurns, 3);
  assert.deepEqual(report.total.toolCalls, { total: 5, bash: 4, mcp: 0, web: 0, agent: 1, other: 0 });
  assert.equal(report.total.modelTurns, 7);
});

test('the model turn that issues a phase\'s first command belongs to that phase, and the time before the first creator message and after the last answer is the process overhead', () => {
  const report = reportOf(twoPhaseJourney());

  assert.equal(phaseOf(report, 'Setup').wallMs, 5 * SECOND);
  assert.equal(report.turnOverheadMs, 100 * SECOND);
});

test('a phase never starts again once a later one began, and a web search overlapping a service call adds only the time the service call does not cover', () => {
  const root = evidenceFolder({
    turns: [[0, 400]],
    main: [
      assistant(20, 'm1', toolUse('b1', 'Bash', { command: estudio('nova-versao') })),
      toolResults(30, 'b1'),
      assistant(100, 'm2', toolUse('n1', 'mcp__plugin_estudio_services__narrate', { folder: '.' }), toolUse('w1', 'WebSearch', { query: 'titanic' })),
      toolResults(160, 'n1'),
      toolResults(200, 'w1'),
      assistant(250, 'm3', toolUse('b2', 'Bash', { command: estudio('novo-video') })),
      toolResults(251, 'b2'),
    ],
  });

  const report = reportOf(root);

  assert.deepEqual(report.phases.map((phase) => phase.phase), ['Setup', 'v01 build']);
  const build = phaseOf(report, 'v01 build');
  assert.deepEqual([build.commandMs, build.webMs].map((ms) => ms / SECOND), [71, 40]);
  assert.deepEqual(build.toolCalls, { total: 4, bash: 2, mcp: 1, web: 1, agent: 0, other: 0 });
});

test('a studio command run through shell variables starts its phase like one written out', () => {
  const root = evidenceFolder({
    turns: [[0, 100]],
    main: [
      assistant(10, 'm1', toolUse('b1', 'Bash', { command: 'N="/node"; S="/plugin/estudio/scripts/estudio.mjs"; "$N" "$S" nova-versao "." "Projeto" "Vídeo"' })),
      toolResults(20, 'b1'),
    ],
  });

  assert.deepEqual(reportOf(root).phases.map((phase) => phase.phase), ['Setup', 'v01 build']);
});

test('the markdown table reads minutes and seconds and names every kind of call a phase made', () => {
  const run = timing(twoPhaseJourney(), '--markdown');

  assert.equal(run.status, 0, run.stderr);
  const lines = run.stdout.trim().split('\n');
  assert.equal(lines[0], '| Phase | Wall | Model and orchestration | Commands | Web | Tool calls | Model turns |');
  assert.ok(lines.includes('| Ideia | 4:50 | 2:50 | 2:00 | 0:00 | 4 (3 Bash, 1 Agent) | 4 |'), run.stdout);
  assert.ok(lines.includes('| v01 build | 6:05 | 5:55 | 0:10 | 0:00 | 1 (1 Bash) | 3 |'), run.stdout);
  assert.ok(lines.includes('| Total | 11:00 | 8:50 | 2:10 | 0:00 | 5 (4 Bash, 1 Agent) | 7 |'), run.stdout);
});

test('a journey kind it does not know is refused with the known ones', () => {
  const run = spawnSync(process.execPath, [journeyTiming, twoPhaseJourney(), '--kind', 'podcast'], { encoding: 'utf8' });

  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /gravado, narrado/);
});

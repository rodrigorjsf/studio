import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = path.join(path.dirname(fileURLToPath(import.meta.url)), 'painel-eventos');

const eventsOf = (name) => fs.readFileSync(path.join(folder, `${name}.jsonl`), 'utf8')
  .replace(/\r\n/g, '\n').split('\n').filter(Boolean).map((line) => JSON.parse(line));

const kinds = (events) => events.map((event) => event.hook_event_name);

const ofKind = (events, kind) => events.filter((event) => event.hook_event_name === kind);

const FIXTURES = [
  'persona-in-background',
  'persona-still-running-at-turn-end',
  'critic-rejects',
  'question-to-her',
  'permission-request-allowed',
  'permission-request-denied',
  'interrupted-turn',
  'interrupted-at-permission-request',
  'windows-persona-in-background',
  'foreground-helper',
  'real-critic-rejects',
  'real-critic-approves',
  'real-fact-checker-rejects',
  'real-archive-search',
];

const CRITIC = 'estudio:critico-de-roteiro';
const MOTION_DESIGNER = 'estudio:motion-designer';
const VIDEO_FOLDER = 'projetos/canal-teste/videos/video-um';
const SERVICES = 'mcp__plugin_estudio_services__';

test('every recorded fixture is a list of Claude Code events with no private content in it', () => {
  const forbidden = [/rodrigo/i, /\/home\/(?!criadora\b)/, /Users\\+(?!Criadora\b)[^\\\s"]/, /sk-ant-/, /\beyJ/, /@/, /OAUTH/i];
  for (const name of FIXTURES) {
    const text = fs.readFileSync(path.join(folder, `${name}.jsonl`), 'utf8');
    for (const pattern of forbidden) assert.doesNotMatch(text, pattern, `${name} matches ${pattern}`);
    for (const event of eventsOf(name)) {
      assert.equal(typeof event.hook_event_name, 'string', name);
      assert.match(event.session_id, /^00000000-0000-4000-8000-0000000000\d\d$/, name);
    }
  }
});

test('the final messages of Críticos kept from the live runs hold no private content either', () => {
  const forbidden = [/rodrigo/i, /\/home\//, /Users\\+/, /sk-ant-/, /\beyJ/, /@/, /OAUTH/i];
  const text = fs.readFileSync(path.join(folder, 'real-critic-messages.json'), 'utf8');
  for (const pattern of forbidden) assert.doesNotMatch(text, pattern);
});

test('a real Crítico de roteiro and a real Verificador de fatos end with their verdict in a real model\'s words, as their briefs ask', () => {
  const expected = [
    ['real-critic-rejects', CRITIC, 'reprovado'],
    ['real-critic-approves', CRITIC, 'aprovado'],
    ['real-fact-checker-rejects', 'estudio:verificador-de-fatos', 'reprovado'],
  ];
  for (const [name, persona, verdict] of expected) {
    const [stop] = ofKind(eventsOf(name), 'SubagentStop');
    assert.equal(stop.agent_type, persona, name);
    assert.ok(stop.last_assistant_message.replace(/[*`]/g, '').startsWith(`Verdict: ${verdict}`), name);
    assert.ok(stop.last_assistant_message.split('\n').length > 5, name);
  }
});

test('the answer of an MCP tool reaches PostToolUse as one string holding the JSON of its answer, with the same run id in each call that follows', () => {
  const events = ofKind(eventsOf('real-archive-search'), 'PostToolUse');
  const [start] = events.filter((event) => event.tool_name === `${SERVICES}start_archive_search`);
  assert.equal(typeof start.tool_response, 'string');
  const answer = JSON.parse(start.tool_response);
  assert.equal(answer.ok, true);
  assert.equal(answer.instrumento, 'agy');
  assert.match(answer.runId, /^00000000-0000-4000-8000-\d{12}$/);
  const polls = events.filter((event) => event.tool_name === `${SERVICES}poll_archive_search`);
  assert.ok(polls.length > 2);
  assert.ok(polls.every((poll) => poll.tool_input.runId === answer.runId));
  assert.deepEqual(polls.map((poll) => JSON.parse(poll.tool_response).status), [...polls.slice(1).map(() => 'running'), 'finished']);
});

test('a plugin persona reports its scoped name and its id on its start, tool calls and stop, and the main thread reports neither', () => {
  const events = eventsOf('persona-in-background');
  const [start] = ofKind(events, 'SubagentStart');
  assert.equal(start.agent_type, CRITIC);
  assert.match(start.agent_id, /^a\d{16}$/);
  const ownEvents = events.filter((event) => event.agent_id === start.agent_id);
  assert.deepEqual(kinds(ownEvents), ['SubagentStart', 'PreToolUse', 'PostToolUse', 'SubagentStop']);
  assert.ok(ownEvents.every((event) => event.agent_type === CRITIC));
  const mainThread = events.filter((event) => !('agent_id' in event));
  assert.ok(mainThread.every((event) => !('agent_type' in event)));
  assert.ok(kinds(mainThread).includes('Stop'));
});

test('the call that starts a persona carries its id and the prompt that names its Vídeo folder', () => {
  const events = eventsOf('persona-in-background');
  const [start] = ofKind(events, 'SubagentStart');
  const [launch] = ofKind(events, 'PostToolUse').filter((event) => event.tool_name === 'Agent');
  assert.equal(launch.tool_response.agentId, start.agent_id);
  assert.match(launch.tool_response.prompt, new RegExp(VIDEO_FOLDER));
  assert.equal(launch.tool_input.subagent_type, CRITIC);
});

test('the persona that stops carries its last message, where a Crítico states its verdict', () => {
  const [approved] = ofKind(eventsOf('persona-in-background'), 'SubagentStop');
  const [rejected] = ofKind(eventsOf('critic-rejects'), 'SubagentStop');
  assert.equal(approved.last_assistant_message, 'aprovado');
  assert.equal(rejected.last_assistant_message, 'reprovou: sem-gancho');
});

test('a turn can end while a persona still runs, and the stop event lists the running work', () => {
  const events = eventsOf('persona-still-running-at-turn-end');
  const [start] = ofKind(events, 'SubagentStart');
  const mainStop = events.findIndex((event) => event.hook_event_name === 'Stop' && !('agent_id' in event));
  const [running] = events[mainStop].background_tasks;
  assert.equal(start.agent_type, MOTION_DESIGNER);
  assert.deepEqual({ id: running.id, status: running.status, agent_type: running.agent_type }, { id: start.agent_id, status: 'running', agent_type: MOTION_DESIGNER });
  assert.ok(events.findIndex((event) => event.hook_event_name === 'SubagentStop') > mainStop);
});

test('hooks that start a moment apart can arrive in a different order than they fired', () => {
  assert.deepEqual(kinds(eventsOf('persona-in-background')).slice(2, 5), ['PreToolUse', 'PostToolUse', 'SubagentStart']);
  assert.deepEqual(kinds(eventsOf('windows-persona-in-background')).slice(2, 5), ['PreToolUse', 'SubagentStart', 'PostToolUse']);
});

test('a permission request comes with its tool call, then a notification after the wait, then the tool call result', () => {
  assert.deepEqual(kinds(eventsOf('permission-request-allowed')), [
    'SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'Notification', 'PostToolUse', 'Stop', 'SessionEnd',
  ]);
  const [notification] = ofKind(eventsOf('permission-request-allowed'), 'Notification');
  assert.equal(notification.notification_type, 'permission_prompt');
  const [request] = ofKind(eventsOf('permission-request-allowed'), 'PermissionRequest');
  assert.equal(request.tool_name, 'Bash');
});

test('a permission request she denies ends with no tool call result, and the next event is the turn end', () => {
  assert.deepEqual(kinds(eventsOf('permission-request-denied')), [
    'SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'Stop', 'SessionEnd',
  ]);
});

test('a question to her is a permission request of the AskUserQuestion tool, and its result carries her answer', () => {
  const events = eventsOf('question-to-her');
  assert.deepEqual(kinds(events), [
    'SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'Notification', 'PostToolUse', 'Stop', 'SessionEnd',
  ]);
  assert.equal(ofKind(events, 'PermissionRequest')[0].tool_name, 'AskUserQuestion');
  assert.equal(ofKind(events, 'Notification')[0].message, 'Claude needs your permission to use AskUserQuestion');
  assert.deepEqual(Object.values(ofKind(events, 'PostToolUse')[0].tool_response.answers), ['Azul']);
});

test('an interrupted turn ends with an Interrupt event, with no turn end and no tool call result', () => {
  for (const name of ['interrupted-turn', 'interrupted-at-permission-request']) {
    const events = eventsOf(name);
    const [interrupt] = ofKind(events, 'Interrupt');
    assert.deepEqual({ source: interrupt.source, reason: interrupt.reason, via: interrupt.via }, { source: 'user', reason: 'stop', via: 'client' }, name);
    assert.equal(ofKind(events, 'Stop').length, 0, name);
    assert.equal(ofKind(events, 'PostToolUse').length, 0, name);
    assert.equal(events.at(-1).hook_event_name, 'SessionEnd', name);
  }
  assert.ok(kinds(eventsOf('interrupted-at-permission-request')).includes('PermissionRequest'));
});

test('a Windows session reports Windows paths for the folder it works in and for the files its tools read', () => {
  const events = eventsOf('windows-persona-in-background');
  assert.match(events[0].cwd, /^C:\\Users\\Criadora\\/);
  const [read] = ofKind(events, 'PreToolUse').filter((event) => event.tool_name === 'Read');
  assert.match(read.tool_input.file_path, /^C:\\Users\\Criadora\\.*roteiro\.md$/);
});

test('a helper run in the foreground answers the call that started it as completed, with its id, after its own stop', () => {
  const events = eventsOf('foreground-helper');
  const [start] = ofKind(events, 'SubagentStart');
  const stop = events.findIndex((event) => event.hook_event_name === 'SubagentStop');
  const answer = events.findIndex((event) => event.hook_event_name === 'PostToolUse' && event.tool_name === 'Agent');
  assert.equal(start.agent_type, 'general-purpose');
  assert.equal(events[answer].tool_response.status, 'completed');
  assert.equal(events[answer].tool_response.agentId, start.agent_id);
  assert.ok(answer > stop);
});


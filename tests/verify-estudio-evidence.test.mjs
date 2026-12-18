import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SKIP, helperRun, write } from './support/verify-estudio-run.mjs';

const jsonl = (...entries) => `${entries.map((entry) => JSON.stringify(entry)).join('\n')}\n`;
const toolUse = (id, name, input) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } });
const toolResult = (id, isError = false) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: isError, content: 'answer' }] } });

function runWithTwoTurnsAndAPersona() {
  const run = helperRun({ seeded: true });
  write(path.join(run.evidence, 'turns', '01.jsonl'), jsonl(
    { type: 'system', subtype: 'init', session_id: 's' },
    toolUse('a', 'Skill', { skill: 'estudio:estudio' }),
    toolResult('a'),
    toolUse('b', 'Bash', { command: 'node   "/p/scripts/estudio.mjs"\n  estado "."' }),
    toolResult('b'),
  ));
  write(path.join(run.evidence, 'turns', '02.jsonl'), jsonl(
    toolUse('c', 'mcp__plugin_estudio_services__start_archive_search', { folder: '/v', range: { from: 1, to: 4 } }),
    toolResult('c', true),
    toolUse('d', 'Agent', { subagent_type: 'estudio:pesquisador-de-arquivo', description: 'Range 1-4' }),
    toolResult('d'),
  ));
  const subagents = path.join(run.evidence, 'transcripts', '-tmp-slug', 'session', 'subagents');
  write(path.join(subagents, 'agent-x1.jsonl'), jsonl(
    { ...toolUse('e', 'Bash', { command: 'curl -s https://commons.wikimedia.org' }), uuid: 'u1', timestamp: '2026-12-18T10:00:00Z' },
    { ...toolResult('e'), uuid: 'u2', timestamp: '2026-12-18T10:00:01Z' },
  ));
  write(path.join(subagents, 'agent-x1.meta.json'), JSON.stringify({ agentType: 'estudio:pesquisador-de-arquivo' }));
  write(path.join(run.evidence, 'turns.log'), 'turn 01: 2026-12-18T09:00:00+00:00 started\nturn 01: 2026-12-18T09:01:00+00:00 exit 0\nturn 02: 2026-12-18T09:02:00+00:00 started\nturn 02: 2026-12-18T09:30:00+00:00 exit 124\n');
  write(path.join(run.evidence, 'repo-head.txt'), '0123456789abcdef0123456789abcdef01234567\n');
  return run;
}

test('calls lists the Diretor\'s tool calls one per line, by turn, with failed calls marked', { skip: SKIP }, () => {
  const r = runWithTwoTurnsAndAPersona().calls();

  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(r.stdout.trimEnd().split('\n'), [
    '01  Skill  estudio:estudio',
    '01  Bash  node "/p/scripts/estudio.mjs" estado "."',
    '02  mcp__plugin_estudio_services__start_archive_search  {"folder":"/v","range":{"from":1,"to":4}}  -> error',
    '02  Agent  estudio:pesquisador-de-arquivo: Range 1-4',
  ]);
});

test('calls narrows to one turn and to the lines that match a pattern', { skip: SKIP }, () => {
  const run = runWithTwoTurnsAndAPersona();

  assert.deepEqual(run.calls('--turn', '1').stdout.trimEnd().split('\n'), ['01  Skill  estudio:estudio', '01  Bash  node "/p/scripts/estudio.mjs" estado "."']);
  assert.deepEqual(run.calls('--grep', 'archive').stdout.trimEnd().split('\n'), ['02  mcp__plugin_estudio_services__start_archive_search  {"folder":"/v","range":{"from":1,"to":4}}  -> error']);
});

test('calls --subagents lists the personas\' own calls, which the turn streams do not hold, by persona', { skip: SKIP }, () => {
  const r = runWithTwoTurnsAndAPersona().calls('--subagents');

  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(r.stdout.trimEnd().split('\n'), ['estudio:pesquisador-de-arquivo (agent-x1)  Bash  curl -s https://commons.wikimedia.org']);
});

test('runs lists the runs newest first with their head, turns, last exit, plugin data and whether the sandbox is still there', { skip: SKIP }, () => {
  const run = runWithTwoTurnsAndAPersona();
  const older = path.join(path.dirname(run.evidence), '20261201-134834');
  write(path.join(older, 'run.env'), "RUN=20261201-134834\nSANDBOX=/tmp/verify-estudio-gone.XXXX\n");
  write(path.join(older, 'turns.log'), '');
  const past = new Date('2026-12-01T13:48:34Z');
  fs.utimesSync(older, past, past);

  const r = run.runs();

  assert.equal(r.status, 0, r.stdout + r.stderr);
  const lines = r.stdout.trimEnd().split('\n');
  assert.match(lines[0], /^verify-run {2}\S+ {2}head 0123456 {2}2 turns, last exit 124 {2}seeded {2}sandbox present$/);
  assert.match(lines[1], /^20261201-134834 {2}\S+ {2}head \? {2}0 turns {2}\? {2}sandbox gone$/);
});

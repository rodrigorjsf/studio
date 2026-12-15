import { JOURNEY_KINDS } from './phases.mjs';
import { kindOfCommand } from './commands.mjs';
import { merged, overlapMs, without } from './intervals.mjs';
import { readConversation, readTurns } from './transcripts.mjs';

const COMMAND_KINDS = new Set(['bash', 'mcp']);

export function kindOfCall(name) {
  if (name === 'Bash') return 'bash';
  if (name.startsWith('mcp__')) return 'mcp';
  if (name === 'WebSearch' || name === 'WebFetch') return 'web';
  if (name === 'Agent' || name === 'Task' || name === 'SendMessage') return 'agent';
  return 'other';
}

const emptyCalls = () => ({ total: 0, bash: 0, mcp: 0, web: 0, agent: 0, other: 0 });

function eventBefore(call, events) {
  let latest = call.atMs;
  for (const event of events) {
    if (event.atMs > call.atMs) break;
    if (event.thread === call.thread && event.messageId !== call.messageId) latest = event.atMs;
  }
  return latest;
}

function phaseStarts(phases, calls, events) {
  const starts = [{ atMs: -Infinity, index: 0 }];
  let current = 0;
  for (const call of [...calls].sort((a, b) => a.atMs - b.atMs)) {
    const index = phases.findIndex((phase, position) => position > current && phase.starts?.(call));
    if (index < 0) continue;
    starts.push({ atMs: Math.min(call.atMs, Math.max(starts.at(-1).atMs, eventBefore(call, events))), index });
    current = index;
  }
  return starts;
}

const phaseIndexAt = (starts, atMs) => starts.findLast((start) => start.atMs <= atMs).index;

function segmentsOf(starts, turns) {
  const segments = new Map();
  starts.forEach((start, position) => {
    const until = starts[position + 1]?.atMs ?? Infinity;
    const inside = turns.map(([from, to]) => [Math.max(from, start.atMs), Math.min(to, until)]).filter(([from, to]) => to > from);
    segments.set(start.index, inside);
  });
  return segments;
}

function turnOverheadMs(turns, events) {
  return turns.reduce((sum, [from, to]) => {
    const inside = events.filter((event) => event.atMs >= from && event.atMs <= to);
    if (inside.length === 0) return sum + (to - from);
    return sum + (inside[0].atMs - from) + (to - inside.at(-1).atMs);
  }, 0);
}

function rowOf(name, wallMs, commandMs, webMs, toolCalls, modelTurns) {
  return { phase: name, wallMs, modelMs: wallMs - commandMs - webMs, commandMs, webMs, toolCalls, modelTurns };
}

function commandKinds({ calls, resultAt }) {
  const kinds = new Map();
  for (const call of calls.filter((entry) => COMMAND_KINDS.has(kindOfCall(entry.name)) && resultAt.has(entry.id))) {
    const kind = kindOfCommand(call);
    const known = kinds.get(kind) ?? { kind, calls: 0, totalMs: 0 };
    known.calls += 1;
    known.totalMs += resultAt.get(call.id) - call.atMs;
    kinds.set(kind, known);
  }
  return [...kinds.values()].sort((a, b) => b.totalMs - a.totalMs);
}

function workingMs(own) {
  return own.reduce((total, event, position) => (position > 0 && !event.startsRound ? total + (event.atMs - own[position - 1].atMs) : total), 0);
}

function personaRuns({ events, calls, resultAt, personas }) {
  return [...personas].map(([thread, persona]) => {
    const own = events.filter((event) => event.thread === thread);
    const ownCalls = calls.filter((call) => call.thread === thread);
    const intervalsOf = (kinds) => merged(ownCalls
      .filter((call) => kinds.has(kindOfCall(call.name)) && resultAt.has(call.id))
      .map((call) => [call.atMs, resultAt.get(call.id)]));
    const commandIntervals = intervalsOf(COMMAND_KINDS);
    const webIntervals = without(intervalsOf(new Set(['web'])), commandIntervals);
    const sum = (intervals) => intervals.reduce((total, [from, to]) => total + (to - from), 0);
    const toolCalls = emptyCalls();
    for (const call of ownCalls) {
      toolCalls.total += 1;
      toolCalls[kindOfCall(call.name)] += 1;
    }
    const modelTurns = new Set(own.map((event) => event.messageId).filter(Boolean)).size;
    const { phase: agentType, ...figures } = rowOf(persona.agentType, workingMs(own), sum(commandIntervals), sum(webIntervals), toolCalls, modelTurns);
    return { startedAt: own[0]?.atMs ?? 0, agentType, description: persona.description, rounds: own.filter((event) => event.startsRound).length, ...figures };
  }).sort((a, b) => a.startedAt - b.startedAt).map(({ startedAt, ...run }) => run);
}

export function analyseJourney(evidenceFolder, kind) {
  const phases = JOURNEY_KINDS[kind];
  const turns = readTurns(evidenceFolder);
  const conversation = readConversation(evidenceFolder);
  const { events, calls, resultAt } = conversation;
  const starts = phaseStarts(phases, calls, events);
  const segments = segmentsOf(starts, turns);

  const intervalsOf = (kinds) => calls
    .filter((call) => kinds.has(kindOfCall(call.name)) && resultAt.has(call.id))
    .map((call) => [call.atMs, resultAt.get(call.id)]);
  const commandIntervals = merged(intervalsOf(COMMAND_KINDS));
  const webIntervals = without(merged(intervalsOf(new Set(['web']))), commandIntervals);

  const callsByPhase = new Map(phases.map((_, index) => [index, emptyCalls()]));
  for (const call of calls) {
    const counts = callsByPhase.get(phaseIndexAt(starts, call.atMs));
    counts.total += 1;
    counts[kindOfCall(call.name)] += 1;
  }
  const turnsByPhase = new Map(phases.map((_, index) => [index, new Set()]));
  for (const event of events) {
    if (event.messageId) turnsByPhase.get(phaseIndexAt(starts, event.atMs)).add(event.messageId);
  }

  const rows = phases.map((phase, index) => {
    const inside = segments.get(index) ?? [];
    const sum = (intervals) => inside.reduce((total, segment) => total + overlapMs(intervals, segment), 0);
    const wallMs = inside.reduce((total, [from, to]) => total + (to - from), 0);
    return rowOf(phase.name, wallMs, sum(commandIntervals), sum(webIntervals), callsByPhase.get(index), turnsByPhase.get(index).size);
  });

  const added = (field) => rows.reduce((total, row) => total + row[field], 0);
  const totalCalls = Object.fromEntries(Object.keys(emptyCalls()).map((key) => [key, rows.reduce((total, row) => total + row.toolCalls[key], 0)]));
  return {
    kind,
    turns: turns.length,
    wallMs: added('wallMs'),
    turnOverheadMs: turnOverheadMs(turns, events),
    commandKinds: commandKinds(conversation),
    personas: personaRuns(conversation),
    phases: rows.filter((row) => row.wallMs > 0 || row.toolCalls.total > 0 || row.modelTurns > 0),
    total: rowOf('Total', added('wallMs'), added('commandMs'), added('webMs'), totalCalls, added('modelTurns')),
  };
}

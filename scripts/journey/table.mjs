const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1000;
const CALL_LABELS = { bash: 'Bash', mcp: 'MCP', web: 'Web', agent: 'Agent', other: 'other' };

export function minutesAndSeconds(ms) {
  const seconds = Math.round(ms / MS_PER_SECOND);
  return `${Math.floor(seconds / SECONDS_PER_MINUTE)}:${String(seconds % SECONDS_PER_MINUTE).padStart(2, '0')}`;
}

function callsCell(calls) {
  const kinds = Object.keys(CALL_LABELS).filter((key) => calls[key] > 0).map((key) => `${calls[key]} ${CALL_LABELS[key]}`);
  return kinds.length === 0 ? '0' : `${calls.total} (${kinds.join(', ')})`;
}

function personaTable(personas) {
  const header = '| Persona run | Rounds | Wall | Model and orchestration | Commands | Web | Tool calls | Model turns |';
  const separator = '|---|---:|---:|---:|---:|---:|---|---:|';
  const row = (run) => `| ${[run.agentType, run.description].filter(Boolean).join(', ')} | ${run.rounds} | ${[run.wallMs, run.modelMs, run.commandMs, run.webMs].map(minutesAndSeconds).join(' | ')} | ${callsCell(run.toolCalls)} | ${run.modelTurns} |`;
  return [header, separator, ...personas.map(row)];
}

function commandKindTable(kinds) {
  return ['| Kind of command | Calls | Time summed over calls |', '|---|---:|---:|', ...kinds.map((entry) => `| ${entry.kind} | ${entry.calls} | ${minutesAndSeconds(entry.totalMs)} |`)];
}

export function markdownTable(report) {
  const header = '| Phase | Wall | Model and orchestration | Commands | Web | Tool calls | Model turns |';
  const separator = '|---|---:|---:|---:|---:|---|---:|';
  const row = (phase) => `| ${phase.phase} | ${[phase.wallMs, phase.modelMs, phase.commandMs, phase.webMs].map(minutesAndSeconds).join(' | ')} | ${callsCell(phase.toolCalls)} | ${phase.modelTurns} |`;
  return [header, separator, ...report.phases.map(row), row(report.total), '', ...personaTable(report.personas), '', ...commandKindTable(report.commandKinds), '', `Process start and stop of the ${report.turns} turns, included in the walls above: ${minutesAndSeconds(report.turnOverheadMs)}`].join('\n');
}

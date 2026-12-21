const idOf = (prefix, number) => `${prefix}-${String(number).padStart(12, '0')}`;

export const agentIdOf = (number) => `a${String(number).padStart(16, '0')}`;

export function sessionOf(number = 1) {
  const base = { session_id: idOf('00000000-0000-4000-8000', number), cwd: '/home/criadora/Meu Estúdio' };
  const hookOf = (name, fields = {}) => ({ ...base, hook_event_name: name, ...fields });
  const personaOf = (agent, persona) => ({ agent_id: agentIdOf(agent), agent_type: persona === undefined ? 'general-purpose' : `estudio:${persona}` });
  const callOf = (call) => `toolu_${number}_${call}`;
  const who = (agent, persona) => (agent === undefined ? {} : personaOf(agent, persona));
  return {
    id: base.session_id,
    started: () => hookOf('SessionStart', { source: 'startup' }),
    ended: () => hookOf('SessionEnd', { reason: 'other' }),
    prompted: () => hookOf('UserPromptSubmit', { prompt: 'Segue o pedido dela' }),
    stopped: (running = 0) => hookOf('Stop', {
      last_assistant_message: 'feito',
      background_tasks: Array.from({ length: running }, (_, index) => ({ id: agentIdOf(index + 1), type: 'subagent', status: 'running' })),
    }),
    interrupted: () => hookOf('Interrupt'),
    launching: (call, persona, prompt) => hookOf('PreToolUse', {
      tool_name: 'Agent', tool_use_id: callOf(call), tool_input: { subagent_type: `estudio:${persona}`, prompt, run_in_background: true },
    }),
    launched: (call, agent, persona, prompt) => hookOf('PostToolUse', {
      tool_name: 'Agent',
      tool_use_id: callOf(call),
      tool_input: { subagent_type: `estudio:${persona}`, prompt, run_in_background: true },
      tool_response: { isAsync: true, status: 'async_launched', agentId: agentIdOf(agent) },
    }),
    personaStarted: (agent, persona) => hookOf('SubagentStart', personaOf(agent, persona)),
    personaStopped: (agent, persona, message = 'terminou') => hookOf('SubagentStop', { ...personaOf(agent, persona), last_assistant_message: message, background_tasks: [] }),
    toolStarted: (call, tool, input, agent, persona) => hookOf('PreToolUse', { ...who(agent, persona), tool_name: tool, tool_use_id: callOf(call), tool_input: input }),
    toolEnded: (call, tool, input, agent, persona) => hookOf('PostToolUse', {
      ...who(agent, persona), tool_name: tool, tool_use_id: callOf(call), tool_input: input, tool_response: { stdout: '' },
    }),
    toolAnswered: (call, tool, input, response, agent, persona) => hookOf('PostToolUse', {
      ...who(agent, persona), tool_name: tool, tool_use_id: callOf(call), tool_input: input, tool_response: response,
    }),
    permissionRequested: (tool, input = {}, agent, persona) => hookOf('PermissionRequest', { ...who(agent, persona), tool_name: tool, tool_input: input }),
    noticed: (kind) => hookOf('Notification', { notification_type: kind, message: 'Claude precisa da sua permissão' }),
  };
}

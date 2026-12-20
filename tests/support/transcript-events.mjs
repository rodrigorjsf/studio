const START = Date.parse('2026-12-01T10:00:00Z');
const SECOND = 1000;

let sequence = 0;

export const at = (seconds) => new Date(START + seconds * SECOND).toISOString();
export const localTimeAt = (seconds) => new Date(START + seconds * SECOND - 3 * 3600 * SECOND).toISOString().replace(/\.\d+Z$/, '-03:00');
export const nextUuid = () => `event-${sequence += 1}`;

export const callOf = (seconds, messageId, name, input) => {
  const uuid = nextUuid();
  return {
    type: 'assistant', uuid, timestamp: at(seconds),
    message: { id: messageId, role: 'assistant', content: [{ type: 'tool_use', id: `call-${uuid}`, name, input }] },
  };
};

export const toolUseIdOf = (call) => call.message.content[0].id;

export const resultOf = (seconds, call, text = 'ok') => ({
  type: 'user', uuid: nextUuid(), timestamp: at(seconds),
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolUseIdOf(call), content: text }] },
});

export const bashOf = (seconds, messageId, command, extra = {}) => callOf(seconds, messageId, 'Bash', { command, ...extra });
export const readOf = (seconds, messageId, file) => callOf(seconds, messageId, 'Read', { file_path: file });
export const skillOf = (seconds, messageId, skill) => callOf(seconds, messageId, 'Skill', { skill });

export const agentOf = (seconds, messageId, subagentType, description, prompt = description) => callOf(seconds, messageId, 'Agent', {
  subagent_type: subagentType, description, prompt, run_in_background: true,
});
export const servicesCallOf = (seconds, messageId, tool, input = {}) => callOf(seconds, messageId, `mcp__plugin_estudio_services__${tool}`, input);

export const sayOf = (seconds, messageId, text) => ({
  type: 'assistant', uuid: nextUuid(), timestamp: at(seconds),
  message: { id: messageId, role: 'assistant', content: [{ type: 'text', text }] },
});
export const creatorSaysOf = (seconds, text) => ({
  type: 'user', uuid: nextUuid(), timestamp: at(seconds), message: { role: 'user', content: text },
});

const notificationOf = (call) => `<task-notification>\n<tool-use-id>${toolUseIdOf(call)}</tool-use-id>\n<status>completed</status>\n</task-notification>`;
export const noticeOf = (seconds, call) => ({
  type: 'attachment', uuid: nextUuid(), timestamp: at(seconds),
  attachment: { type: 'queued_command', prompt: notificationOf(call) },
});
export const wakingNoticeOf = (seconds, call) => {
  const notice = notificationOf(call);
  return [
    { type: 'queue-operation', operation: 'enqueue', timestamp: at(seconds), content: notice },
    { type: 'user', uuid: nextUuid(), timestamp: at(seconds), message: { role: 'user', content: notice } },
  ];
};

export const creatorQueuedOf = (seconds, text) => ({
  type: 'attachment', uuid: nextUuid(), timestamp: at(seconds),
  attachment: { type: 'queued_command', prompt: [{ type: 'text', text }] },
});

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { MARKER, PROJETOS, VIDEOS } from './layout.mjs';
import { HELPER } from './painel-personas.mjs';
import { resultOf } from './painel-resultado.mjs';
import { isObject, nowOf } from './valores.mjs';

export const PAINEL_FOLDER = 'painel';
export const OPEN_FILE = 'painel.json';
export const SESSIONS_FOLDER = 'sessoes';
export const REASONS_FILE = 'motivos.jsonl';
export const OPENING_LOCK = 'abrindo.lock';
export const EXIT_CANNOT_LISTEN = 3;
export const EXIT_CANNOT_WRITE = 4;

const MAX_REASONS_BYTES = 256 * 1024;
const EVENT_NAME = /^[A-Za-z]{1,40}$/;
const RECORD_TYPE = /^[a-z-]{1,30}$/;
export const REPORTED_HOOK_EVENTS = new Set([
  'SessionStart', 'SessionEnd', 'UserPromptSubmit', 'SubagentStart', 'SubagentStop', 'PreToolUse', 'PostToolUse', 'PermissionRequest', 'Notification', 'Stop', 'Interrupt',
]);
export const RECORD_TYPES = new Set([
  'session-start', 'session-end', 'prompt', 'persona-start', 'persona-stop', 'tool-start', 'tool-end', 'launch', 'launched', 'permission', 'notice', 'turn-end', 'interrupt', 'outside-start', 'outside-end',
]);

const IDENTIFIER = /^[A-Za-z0-9_-]{1,100}$/;
const SCOPED_PERSONA = /^estudio:([a-z0-9-]{1,60})$/;
const NOTICE_KIND = /^[a-z_]{1,40}$/;
const AFTER_VIDEO_NAME = /^(?:$|[\s/\\"'`)\]},;:!?]|\.(?:\s|$))/u;
const PATH_SEPARATOR = /^[\\/]/;
const QUESTION_TOOL = 'AskUserQuestion';
const AGENT_TOOL = 'Agent';
const COMPLETED_CALL = 'completed';

const ARCHIVE_SEARCH_START = /__start_archive_search$/;
const ARCHIVE_SEARCH_POLL = /__poll_archive_search$/;
const ARCHIVE_SEARCH_CONCLUDE = /__conclude_archive_search$/;
const SECOND_OPINION_CALL = /__review_video$/;
const ARCHIVE_SEARCH = 'archive-search';
const SECOND_OPINION = 'second-opinion';
const RUN_ON_AGY = 'agy';
const FINISHED_POLLS = new Set(['finished', 'failed', 'unknown-run']);

const WORK_OF_TOOL = [
  [/^(?:Read|Glob|Grep|LS|NotebookRead)$/, 'reading'],
  [/^(?:Write|Edit|MultiEdit|NotebookEdit)$/, 'writing'],
  [/^(?:WebSearch|WebFetch)$/, 'searching'],
  [/__(?:start|poll|conclude)_archive_search$/, 'searching'],
  [/__narrate$/, 'narrating'],
  [/__(?:generate_image|generate_thumbnails)$/, 'imaging'],
  [/__(?:review_video|judge_as_viewer|check_before_spending)$/, 'checking'],
];

const studioCommand = (names) => new RegExp(`estudio\\.mjs["']?\\s+(?:${names})\\b`);
const WORK_OF_COMMAND = [
  [/\bremotion\s+(?:render|still)\b/, 'rendering'],
  [studioCommand('partes-do-render|juntar-render|previa-do-render|juntar-previa|animar'), 'rendering'],
  [studioCommand('montar-narracao|alinhar-narracao'), 'narrating'],
  [studioCommand('qc|qc-interno|prova|segunda-opiniao|dossie|conferir-[a-z-]+'), 'checking'],
  [/^\s*(?:cat|head|tail|ls|find|grep|rg|wc|stat|file|jq)\b/, 'reading'],
];

const PATH_INPUTS = ['file_path', 'path', 'notebook_path', 'folder', 'render', 'pattern', 'command'];
const MAX_SCANNED_TEXT = 20000;

export function workOfTool(toolName, toolInput) {
  const command = toolName === 'Bash' && typeof toolInput?.command === 'string' ? toolInput.command : '';
  return WORK_OF_COMMAND.find(([pattern]) => pattern.test(command))?.[1] ?? WORK_OF_TOOL.find(([pattern]) => pattern.test(toolName))?.[1] ?? 'working';
}

export function estudioKey(root) {
  let resolved;
  try {
    resolved = fs.realpathSync(root);
  } catch {
    resolved = path.resolve(root);
  }
  const normalized = resolved.normalize('NFC');
  return crypto.createHash('sha256').update(process.platform === 'win32' ? normalized.toLowerCase() : normalized).digest('hex').slice(0, 16);
}

export function clearPainelFolder(folder) {
  for (const leftover of [OPEN_FILE, REASONS_FILE, SESSIONS_FOLDER]) fs.rmSync(path.join(folder, leftover), { recursive: true, force: true });
}

export const painelFolderOf = (dataDir, root) => path.join(dataDir, PAINEL_FOLDER, estudioKey(root));

const foldersIn = (dir) => {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => ({ onDisk: entry.name, name: entry.name.normalize('NFC') }));
  } catch {
    return [];
  }
};

const longestFolderAt = (text, from, folders, after) => folders
  .filter(({ name }) => text.startsWith(name, from) && after.test(text.slice(from + name.length)))
  .sort((first, second) => second.name.length - first.name.length)[0] ?? null;

export function videoOf(text, root) {
  if (typeof text !== 'string') return {};
  const normalized = text.normalize('NFC');
  const projects = foldersIn(path.join(root, PROJETOS));
  for (const { index, 0: marker } of normalized.matchAll(/projetos[\\/]/g)) {
    const project = longestFolderAt(normalized, index + marker.length, projects, PATH_SEPARATOR);
    const videosAt = index + marker.length + (project?.name.length ?? 0) + 1;
    if (project && normalized.startsWith(VIDEOS, videosAt) && PATH_SEPARATOR.test(normalized.slice(videosAt + VIDEOS.length))) {
      const video = longestFolderAt(normalized, videosAt + VIDEOS.length + 1, foldersIn(path.join(root, PROJETOS, project.onDisk, VIDEOS)), AFTER_VIDEO_NAME);
      if (video) return { project: project.name, video: video.name };
    }
  }
  return {};
}

export function videoOfToolInput(toolInput, root) {
  if (toolInput === null || typeof toolInput !== 'object') return {};
  for (const key of PATH_INPUTS) {
    const text = toolInput[key];
    const found = typeof text === 'string' && text.length <= MAX_SCANNED_TEXT ? videoOf(text, root) : {};
    if (found.video) return found;
  }
  return {};
}

const personaOf = (agentType) => SCOPED_PERSONA.exec(agentType ?? '')?.[1] ?? HELPER;

const identifierOr = (value) => (typeof value === 'string' && IDENTIFIER.test(value) ? value : null);

const agentOf = (event) => (identifierOr(event.agent_id) ? { agent: event.agent_id, persona: personaOf(event.agent_type) } : {});

const runningBackgroundWork = (event) => (Array.isArray(event.background_tasks) ? event.background_tasks.filter((task) => task?.status === 'running').length : 0);

function answerOf(response) {
  if (typeof response === 'string') return parsedObject(response);
  if (response === null || typeof response !== 'object') return null;
  if (!Array.isArray(response) && response.structuredContent !== null && typeof response.structuredContent === 'object') return response.structuredContent;
  const blocks = Array.isArray(response) ? response : response.content;
  if (Array.isArray(blocks)) return blocks.map((block) => parsedObject(block?.text)).find(Boolean) ?? null;
  return Array.isArray(response) ? null : response;
}

function outsideRecords(event, { t, session }, root) {
  const toolName = typeof event.tool_name === 'string' ? event.tool_name : '';
  const starting = event.hook_event_name === 'PreToolUse';
  const outsideRecord = (kind, extra) => [{ t, session, kind, ...extra }];
  if (ARCHIVE_SEARCH_START.test(toolName) && !starting) {
    const answer = answerOf(event.tool_response);
    const runId = identifierOr(answer?.runId);
    return answer?.instrumento === RUN_ON_AGY && runId
      ? outsideRecord(ARCHIVE_SEARCH, { type: 'outside-start', run: runId, ...videoOfToolInput(event.tool_input, root) })
      : [];
  }
  if (ARCHIVE_SEARCH_POLL.test(toolName) && !starting) {
    const runId = identifierOr(event.tool_input?.runId);
    return runId && FINISHED_POLLS.has(answerOf(event.tool_response)?.status) ? outsideRecord(ARCHIVE_SEARCH, { type: 'outside-end', run: runId }) : [];
  }
  if (ARCHIVE_SEARCH_CONCLUDE.test(toolName) && !starting) {
    const runId = identifierOr(event.tool_input?.runId);
    return runId ? outsideRecord(ARCHIVE_SEARCH, { type: 'outside-end', run: runId }) : [];
  }
  if (SECOND_OPINION_CALL.test(toolName) && event.tool_input?.estimateOnly !== true) {
    const call = identifierOr(event.tool_use_id);
    if (!call) return [];
    return starting
      ? outsideRecord(SECOND_OPINION, { type: 'outside-start', run: call, ...videoOfToolInput(event.tool_input, root) })
      : outsideRecord(SECOND_OPINION, { type: 'outside-end', run: call });
  }
  return [];
}

function toolRecords(event, base, root) {
  const toolName = typeof event.tool_name === 'string' ? event.tool_name : '';
  const starting = event.hook_event_name === 'PreToolUse';
  const call = identifierOr(event.tool_use_id) ? { call: event.tool_use_id } : {};
  if (toolName === AGENT_TOOL) {
    const callee = personaOf(event.tool_input?.subagent_type);
    const target = identifierOr(event.tool_response?.agentId);
    if (starting) return [{ ...base, type: 'launch', callee, ...call, ...videoOf(event.tool_input?.prompt, root) }];
    const completed = event.tool_response?.status === COMPLETED_CALL ? { completed: true } : {};
    return target ? [{ ...base, type: 'launched', callee, target, ...completed, ...call, ...videoOf(event.tool_input?.prompt, root) }] : [];
  }
  const video = base.agent ? videoOfToolInput(event.tool_input, root) : {};
  const tool = { ...base, type: starting ? 'tool-start' : 'tool-end', work: workOfTool(toolName, event.tool_input), ...call, ...video };
  return [tool, ...outsideRecords(event, base, root)];
}

export function recordsOf(event, { now, root }) {
  if (!isObject(event) || !identifierOr(event.session_id)) return [];
  const base = { t: now, session: event.session_id, ...agentOf(event) };
  switch (event.hook_event_name) {
    case 'SessionStart': return [{ ...base, type: 'session-start' }];
    case 'SessionEnd': return [{ ...base, type: 'session-end' }];
    case 'UserPromptSubmit': return [{ ...base, type: 'prompt' }];
    case 'SubagentStart': return [{ ...base, type: 'persona-start' }];
    case 'SubagentStop': return [{ ...base, type: 'persona-stop', ...resultOf(base.persona, event.last_assistant_message) }];
    case 'PreToolUse':
    case 'PostToolUse': return toolRecords(event, base, root);
    case 'PermissionRequest': return [{ ...base, type: 'permission', question: event.tool_name === QUESTION_TOOL }];
    case 'Notification': return NOTICE_KIND.test(event.notification_type ?? '') ? [{ ...base, type: 'notice', kind: event.notification_type }] : [{ ...base, type: 'notice' }];
    case 'Stop': return [{ ...base, type: 'turn-end', background: runningBackgroundWork(event) }];
    case 'Interrupt': return [{ ...base, type: 'interrupt' }];
    default: return [];
  }
}

function parsedObject(raw) {
  try {
    const parsed = JSON.parse(raw);
    return isObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

const shortName = (value, pattern) => (typeof value === 'string' && pattern.test(value) ? value : undefined);

export function noteReason(folder, { from, reason, event, type, session }, now) {
  const details = { event: shortName(event, EVENT_NAME), type: shortName(type, RECORD_TYPE), session: identifierOr(session) ?? undefined };
  try {
    const file = path.join(folder, REASONS_FILE);
    if ((fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0) >= MAX_REASONS_BYTES) return;
    fs.appendFileSync(file, `${JSON.stringify({ t: now, from, reason, ...details })}\n`);
  } catch {
    return;
  }
}

export function recordProblem(record) {
  if (!isObject(record)) return 'damaged-line';
  if (!RECORD_TYPES.has(record.type)) return 'unknown-record';
  const damaged = !Number.isFinite(record.t) || !identifierOr(record.session) || (record.agent !== undefined && !identifierOr(record.agent));
  return damaged ? 'damaged-record' : null;
}

function whyNoRecord(event) {
  if (event === null) return { reason: 'damaged-event' };
  if (!identifierOr(event.session_id)) return { reason: 'no-session' };
  const name = shortName(event.hook_event_name, EVENT_NAME);
  if (!REPORTED_HOOK_EVENTS.has(name)) return { reason: 'unknown-event', event: name };
  return { reason: event.tool_name === AGENT_TOOL ? 'no-agent-id' : 'no-record', event: name };
}

export function reportEvent(raw, { dataDir, root, now = nowOf().getTime() }) {
  if (!dataDir || !root || !fs.existsSync(path.join(root, MARKER))) return;
  const folder = painelFolderOf(dataDir, root);
  if (!fs.existsSync(path.join(folder, OPEN_FILE))) return;
  const event = parsedObject(raw);
  const records = event ? recordsOf(event, { now, root }) : [];
  if (records.length === 0) {
    noteReason(folder, { from: 'reporter', ...whyNoRecord(event) }, now);
    return;
  }
  const sessions = path.join(folder, SESSIONS_FOLDER);
  fs.mkdirSync(sessions, { recursive: true });
  fs.appendFileSync(path.join(sessions, `${records[0].session}.jsonl`), records.map((record) => `${JSON.stringify(record)}\n`).join(''));
}

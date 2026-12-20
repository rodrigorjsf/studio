import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { MARKER, PROJETOS, VIDEOS } from './layout.mjs';

export const PAINEL_FOLDER = 'painel';
export const OPEN_FILE = 'painel.json';
export const SESSIONS_FOLDER = 'sessoes';

const IDENTIFIER = /^[A-Za-z0-9_-]{1,100}$/;
const SCOPED_PERSONA = /^estudio:([a-z0-9-]{1,60})$/;
const NOTICE_KIND = /^[a-z_]{1,40}$/;
const AFTER_VIDEO_NAME = /^(?:$|[\s/\\"'`)\]},;:!?]|\.(?:\s|$))/u;
const PATH_SEPARATOR = /^[\\/]/;
const QUESTION_TOOL = 'AskUserQuestion';
const AGENT_TOOL = 'Agent';
export const HELPER = 'helper';

const WORK_OF_TOOL = [
  [/^(?:Read|Glob|Grep|LS|NotebookRead)$/, 'reading'],
  [/^(?:Write|Edit|MultiEdit|NotebookEdit)$/, 'writing'],
  [/^(?:WebSearch|WebFetch)$/, 'searching'],
  [/__(?:start|poll|conclude)_archive_search$/, 'searching'],
  [/__narrate$/, 'narrating'],
  [/__(?:generate_image|generate_thumbnails)$/, 'imaging'],
  [/__(?:review_video|judge_as_viewer)$/, 'checking'],
];

export const workOfTool = (toolName) => WORK_OF_TOOL.find(([pattern]) => pattern.test(toolName))?.[1] ?? 'working';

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

const personaOf = (agentType) => SCOPED_PERSONA.exec(agentType ?? '')?.[1] ?? HELPER;

const agentOf = (event) => (typeof event.agent_id === 'string' && IDENTIFIER.test(event.agent_id) ? { agent: event.agent_id, persona: personaOf(event.agent_type) } : {});

const runningBackgroundWork = (event) => (Array.isArray(event.background_tasks) ? event.background_tasks.filter((task) => task?.status === 'running').length : 0);

function toolRecords(event, base, root) {
  const toolName = typeof event.tool_name === 'string' ? event.tool_name : '';
  const starting = event.hook_event_name === 'PreToolUse';
  if (toolName === AGENT_TOOL) {
    const callee = personaOf(event.tool_input?.subagent_type);
    const launched = typeof event.tool_response?.agentId === 'string' && IDENTIFIER.test(event.tool_response.agentId) ? { target: event.tool_response.agentId } : null;
    const call = typeof event.tool_use_id === 'string' && IDENTIFIER.test(event.tool_use_id) ? { call: event.tool_use_id } : {};
    if (starting) return [{ ...base, type: 'launch', callee, ...call, ...videoOf(event.tool_input?.prompt, root) }];
    return launched ? [{ ...base, type: 'launched', callee, ...launched, ...call, ...videoOf(event.tool_input?.prompt, root) }] : [];
  }
  return [{ ...base, type: starting ? 'tool-start' : 'tool-end', work: workOfTool(toolName) }];
}

export function recordsOf(event, { now, root }) {
  if (event === null || typeof event !== 'object' || Array.isArray(event) || !IDENTIFIER.test(event.session_id ?? '')) return [];
  const base = { t: now, session: event.session_id, ...agentOf(event) };
  switch (event.hook_event_name) {
    case 'SessionStart': return [{ ...base, type: 'session-start' }];
    case 'SessionEnd': return [{ ...base, type: 'session-end' }];
    case 'UserPromptSubmit': return [{ ...base, type: 'prompt' }];
    case 'SubagentStart': return [{ ...base, type: 'persona-start' }];
    case 'SubagentStop': return [{ ...base, type: 'persona-stop' }];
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
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function reportEvent(raw, { dataDir, root, now = Date.now() }) {
  const event = parsedObject(raw);
  if (!event || !dataDir || !root || !fs.existsSync(path.join(root, MARKER))) return;
  const folder = painelFolderOf(dataDir, root);
  if (!fs.existsSync(path.join(folder, OPEN_FILE))) return;
  const records = recordsOf(event, { now, root });
  if (records.length === 0) return;
  const sessions = path.join(folder, SESSIONS_FOLDER);
  fs.mkdirSync(sessions, { recursive: true });
  fs.appendFileSync(path.join(sessions, `${records[0].session}.jsonl`), records.map((record) => `${JSON.stringify(record)}\n`).join(''));
}

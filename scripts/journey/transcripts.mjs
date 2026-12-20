import fs from 'node:fs';
import path from 'node:path';

const TURN_STARTED = /^turn (\d+): (\S+) started$/;
const TURN_ENDED = /^turn (\d+): (\S+) exit \d+$/;
export const MAIN_THREAD = 'main';
const NOTICE_TOOL_USE_ID = /<tool-use-id>([^<]+)<\/tool-use-id>/;

export function readTurns(evidenceFolder) {
  const started = new Map();
  const turns = [];
  for (const line of fs.readFileSync(path.join(evidenceFolder, 'turns.log'), 'utf8').split('\n')) {
    const start = TURN_STARTED.exec(line);
    if (start) started.set(start[1], Date.parse(start[2]));
    const end = TURN_ENDED.exec(line);
    if (end && started.has(end[1])) turns.push([started.get(end[1]), Date.parse(end[2])]);
  }
  return turns.sort((a, b) => a[0] - b[0]);
}

const walk = (folder) => fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(folder, entry.name);
  return entry.isDirectory() ? walk(full) : [full];
});

const threadOf = (file) => (file.split(path.sep).includes('subagents') ? path.basename(file) : MAIN_THREAD);

function personaOf(file) {
  const metaFile = file.replace(/\.jsonl$/, '.meta.json');
  const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : {};
  return { agentType: meta.agentType ?? 'unknown', description: meta.description ?? '', prompt: '' };
}

const textOf = (content) => (typeof content === 'string' ? content : content.filter((block) => block.type === 'text').map((block) => block.text).join('\n'));

function queuedNoticeOf(entry) {
  if (entry.type === 'attachment' && entry.attachment?.type === 'queued_command') return entry.attachment.prompt;
  if (entry.type === 'queue-operation' && entry.operation === 'enqueue') return entry.content;
  return undefined;
}

function finishedCallOf(entry) {
  const notice = queuedNoticeOf(entry);
  return typeof notice === 'string' && notice.includes('<task-notification>') ? NOTICE_TOOL_USE_ID.exec(notice)?.[1] : undefined;
}

function isQueuedCreatorMessage(entry, thread) {
  if (thread !== MAIN_THREAD || entry.type !== 'attachment' || entry.attachment?.type !== 'queued_command') return false;
  return !textOf(entry.attachment.prompt ?? '').includes('<task-notification>');
}

export function readConversation(evidenceFolder) {
  const folder = path.join(evidenceFolder, 'transcripts');
  const seen = new Set();
  const events = [];
  const calls = [];
  const resultAt = new Map();
  const toolResults = [];
  const personas = new Map();
  const finishedAt = new Map();
  for (const file of walk(folder).filter((name) => name.endsWith('.jsonl')).sort()) {
    const thread = threadOf(file);
    if (thread !== MAIN_THREAD) personas.set(thread, personaOf(file));
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!line) continue;
      const entry = JSON.parse(line);
      const finishedCall = entry.timestamp ? finishedCallOf(entry) : undefined;
      if (finishedCall) finishedAt.set(finishedCall, Math.max(finishedAt.get(finishedCall) ?? 0, Date.parse(entry.timestamp)));
      if (isQueuedCreatorMessage(entry, thread) && entry.uuid && entry.timestamp && !seen.has(entry.uuid)) {
        seen.add(entry.uuid);
        events.push({
          atMs: Date.parse(entry.timestamp), thread, messageId: null, startsRound: true, fromCreator: true, speaks: false,
        });
        continue;
      }
      if ((entry.type !== 'assistant' && entry.type !== 'user') || !entry.uuid || !entry.timestamp || seen.has(entry.uuid)) continue;
      seen.add(entry.uuid);
      const atMs = Date.parse(entry.timestamp);
      const messageId = entry.type === 'assistant' ? (entry.message?.id ?? entry.uuid) : null;
      const blocks = Array.isArray(entry.message?.content) ? entry.message.content : [];
      const startsRound = entry.type === 'user' && !blocks.some((block) => block.type === 'tool_result') && !textOf(entry.message?.content ?? '').includes('<task-notification>');
      const fromCreator = startsRound && thread === MAIN_THREAD && entry.isMeta !== true;
      const speaks = entry.type === 'assistant' && blocks.some((block) => block.type === 'text' && block.text.trim() !== '');
      events.push({ atMs, thread, messageId, startsRound, fromCreator, speaks });
      if (startsRound && thread !== MAIN_THREAD && personas.get(thread).prompt === '') personas.get(thread).prompt = textOf(entry.message?.content ?? '');
      for (const block of blocks) {
        if (block.type === 'tool_use') calls.push({ id: block.id, name: block.name, input: block.input, atMs, thread, messageId });
        if (block.type !== 'tool_result') continue;
        resultAt.set(block.tool_use_id, atMs);
        toolResults.push({ atMs, text: textOf(block.content ?? '') });
      }
    }
  }
  for (const [id, atMs] of finishedAt) {
    if (resultAt.has(id) && atMs > resultAt.get(id)) resultAt.set(id, atMs);
  }
  events.sort((a, b) => a.atMs - b.atMs);
  return {
    events, calls, resultAt, personas, finishedAt, toolResults,
  };
}

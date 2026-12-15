import fs from 'node:fs';
import path from 'node:path';

const TURN_STARTED = /^turn (\d+): (\S+) started$/;
const TURN_ENDED = /^turn (\d+): (\S+) exit \d+$/;
const MAIN_THREAD = 'main';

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

export function readConversation(evidenceFolder) {
  const folder = path.join(evidenceFolder, 'transcripts');
  const seen = new Set();
  const events = [];
  const calls = [];
  const resultAt = new Map();
  for (const file of walk(folder).filter((name) => name.endsWith('.jsonl')).sort()) {
    const thread = threadOf(file);
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!line) continue;
      const entry = JSON.parse(line);
      if ((entry.type !== 'assistant' && entry.type !== 'user') || !entry.uuid || !entry.timestamp || seen.has(entry.uuid)) continue;
      seen.add(entry.uuid);
      const atMs = Date.parse(entry.timestamp);
      const messageId = entry.type === 'assistant' ? (entry.message?.id ?? entry.uuid) : null;
      events.push({ atMs, thread, messageId });
      const blocks = Array.isArray(entry.message?.content) ? entry.message.content : [];
      for (const block of blocks) {
        if (block.type === 'tool_use') calls.push({ id: block.id, name: block.name, input: block.input, atMs, thread, messageId });
        if (block.type === 'tool_result') resultAt.set(block.tool_use_id, atMs);
      }
    }
  }
  events.sort((a, b) => a.atMs - b.atMs);
  return { events, calls, resultAt };
}

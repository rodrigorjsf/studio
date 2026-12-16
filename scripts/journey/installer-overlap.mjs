import fs from 'node:fs';
import path from 'node:path';
import { studioCommandPattern } from './commands.mjs';
import { readConversation } from './transcripts.mjs';

const MAIN_THREAD = 'main';
const INSTALLER_START = /instalar\.(sh|ps1)"?\s+(-Step\s+)?tudo(\s|"|;|$)/;
const EXIT_LINE = /installer-exit=(\d+)/;
const CHECK_MARKER = 'installer-exit=';

const commandOf = (call) => call.input?.command ?? '';
const runsStudioCommand = (command) => (call) => call.name === 'Bash' && studioCommandPattern(command).test(commandOf(call));
const loadsSkill = (skill) => (call) => call.name === 'Skill' && call.input?.skill === skill;

const CONVERSATION_STEPS = [
  { step: 'estado', matches: runsStudioCommand('estado') },
  { step: 'criar', matches: runsStudioCommand('criar') },
  { step: 'perfil', matches: loadsSkill('estudio:perfil') },
  { step: 'novo-projeto', matches: loadsSkill('estudio:novo-projeto') },
];

const startsInstaller = (call) => call.name === 'Bash' && call.input?.run_in_background === true && INSTALLER_START.test(commandOf(call));
const checksInstaller = (call) => call.name === 'Bash' && commandOf(call).includes(CHECK_MARKER) && !INSTALLER_START.test(commandOf(call));
const isIngest = runsStudioCommand('ingerir');

const walk = (folder) => fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(folder, entry.name);
  return entry.isDirectory() ? walk(full) : [full];
});

const textOf = (content) => (typeof content === 'string' ? content : content.map((block) => block.text ?? '').join('\n'));

function exitLinesOf(evidenceFolder) {
  const lines = [];
  for (const file of walk(path.join(evidenceFolder, 'transcripts')).filter((name) => name.endsWith('.jsonl'))) {
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!line.includes(CHECK_MARKER)) continue;
      const entry = JSON.parse(line);
      if (entry.type !== 'user' || !Array.isArray(entry.message?.content)) continue;
      for (const block of entry.message.content.filter((item) => item.type === 'tool_result')) {
        const code = EXIT_LINE.exec(textOf(block.content ?? ''));
        if (code) lines.push({ atMs: Date.parse(entry.timestamp), exitCode: Number(code[1]) });
      }
    }
  }
  return lines.sort((a, b) => a.atMs - b.atMs);
}

export function installerOverlapOf(evidenceFolder) {
  const { calls, finishedAt } = readConversation(evidenceFolder);
  const exitLines = exitLinesOf(evidenceFolder);
  const started = calls.filter((call) => call.thread === MAIN_THREAD && startsInstaller(call)).sort((a, b) => a.atMs - b.atMs);
  if (started.length === 0) return { installers: [], startedBeforeTheFirstInstallerEnded: [], firstIngest: null };
  const origin = started[0].atMs;
  const since = (atMs) => atMs - origin;
  const installers = started.map((call, index) => {
    const endedAt = finishedAt.get(call.id);
    const nextStart = started[index + 1]?.atMs ?? Infinity;
    const exit = exitLines.find((line) => line.atMs >= call.atMs && line.atMs < nextStart);
    return {
      startedAtMs: since(call.atMs),
      endedAtMs: endedAt === undefined ? null : since(endedAt),
      durationMs: endedAt === undefined ? null : endedAt - call.atMs,
      exitCode: exit?.exitCode ?? null,
    };
  });
  const firstEnd = finishedAt.get(started[0].id) ?? Infinity;
  const startedBeforeTheFirstInstallerEnded = calls
    .filter((call) => call.thread === MAIN_THREAD && call.atMs > started[0].atMs && call.atMs < firstEnd)
    .flatMap((call) => CONVERSATION_STEPS.filter(({ matches }) => matches(call)).map(({ step }) => ({ step, atMs: since(call.atMs) })))
    .sort((a, b) => a.atMs - b.atMs);
  const ingest = calls.filter(isIngest).sort((a, b) => a.atMs - b.atMs)[0];
  const firstIngest = ingest && {
    atMs: since(ingest.atMs),
    afterEveryInstallerEnded: installers.every(({ endedAtMs }) => endedAtMs !== null && endedAtMs <= since(ingest.atMs)),
    checksBeforeIt: calls.filter((call) => call.thread === MAIN_THREAD && call.atMs < ingest.atMs && checksInstaller(call)).length,
  };
  return { installers, startedBeforeTheFirstInstallerEnded, firstIngest: firstIngest ?? null };
}

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readLogLines } from './log-lines.mjs';

export const timedStepProgram = path.join(path.dirname(fileURLToPath(import.meta.url)), 'timed-step.mjs');
const quoted = (part) => `"${part.replaceAll('"', '\\"')}"`;

export const timedStepCommand = ({
  log, name, holdMs = 0, program = [],
}) => [process.execPath, timedStepProgram, log, name, String(holdMs), ...(program.length > 0 ? ['--', ...program] : [])];

export const timedStepScript = (step) => `#!/bin/sh\nexec ${timedStepCommand(step).map(quoted).join(' ')} "$@"\n`;

export function intervalsOf(log) {
  const open = new Map();
  const intervals = [];
  for (const { event, name, at, arguments: args } of readLogLines(log)) {
    if (event === 'start') open.set(name, [...(open.get(name) ?? []), { name, start: at, args }]);
    else intervals.push({ ...open.get(name).shift(), end: at });
  }
  return intervals.sort((first, second) => first.start - second.start);
}

export const overlap = (first, second) => first.start < second.end && second.start < first.end;

export function mostAtOnce(intervals) {
  const changes = intervals.flatMap(({ start, end }) => [[start, 1], [end, -1]]).sort(([first, firstChange], [second, secondChange]) => first - second || firstChange - secondChange);
  let running = 0;
  let most = 0;
  for (const [, change] of changes) {
    running += change;
    most = Math.max(most, running);
  }
  return most;
}

export const namedIn = (intervals, ...names) => intervals.filter(({ name }) => names.includes(name));

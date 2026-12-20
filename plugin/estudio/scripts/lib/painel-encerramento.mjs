import { sessionsLifeOf } from './painel-estado.mjs';

export const QUIET_MS = 5 * 60 * 1000;

export function quietFor(records, { now, startedAt, pageSeenAt = null, pageWatching = false }) {
  if (pageWatching) return 0;
  const { open, lastNewsAt } = sessionsLifeOf(records, now);
  if (open) return 0;
  return Math.max(0, now - Math.max(lastNewsAt ?? startedAt, pageSeenAt ?? -Infinity));
}

export const isQuiet = (records, moment) => quietFor(records, moment) >= QUIET_MS;

export function pageContact(clock) {
  let open = 0;
  let seenAt = null;
  const touch = () => { seenAt = clock(); };
  return {
    asked: touch,
    opened() {
      open += 1;
      touch();
    },
    closed() {
      open -= 1;
      touch();
    },
    moment: () => ({ pageSeenAt: seenAt, pageWatching: open > 0 }),
  };
}

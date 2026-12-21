import { setTimeout as wait } from 'node:timers/promises';

export async function waitUntil(read, { done = Boolean, limitMs = 5000, everyMs = 50, failure }) {
  const deadline = Date.now() + limitMs;
  for (;;) {
    const seen = await read();
    if (done(seen)) return seen;
    if (Date.now() > deadline) throw new Error(failure(seen));
    await wait(everyMs);
  }
}

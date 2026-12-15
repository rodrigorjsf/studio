import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const POLL_MS = 20;
const GIVE_UP_AFTER_MS = 15_000;
const RUNNING_PREFIX = 'running-';

const pause = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function until(condition, awaited) {
  const giveUpAt = Date.now() + GIVE_UP_AFTER_MS;
  while (!condition()) {
    if (Date.now() > giveUpAt) throw new Error(`gave up waiting for ${awaited}`);
    await pause(POLL_MS);
  }
}

export function standInTest({ folder, name, waitsFor = [], holdsMs = 0, limits = [] }) {
  const inFolder = (entry) => path.join(folder, entry);
  const runningNames = () => fs.readdirSync(folder)
    .filter((entry) => entry.startsWith(RUNNING_PREFIX))
    .map((entry) => entry.slice(RUNNING_PREFIX.length));
  const assertWithinLimits = () => {
    for (const { among, atMost } of limits) {
      const running = runningNames().filter((other) => among.includes(other));
      assert.ok(running.length <= atMost, `${name}: ${running.join(', ')} run at once, more than the ${atMost} allowed`);
    }
  };

  test(`${name} runs`, async () => {
    const seen = { name, pid: process.pid, ppid: process.ppid, dados: process.env.ESTUDIO_DADOS ?? null };
    fs.appendFileSync(inFolder('ran.log'), `${JSON.stringify(seen)}\n`);
    fs.writeFileSync(inFolder(`started-${name}`), '');
    fs.writeFileSync(inFolder(`${RUNNING_PREFIX}${name}`), '');
    try {
      assertWithinLimits();
      await until(() => waitsFor.every((marker) => fs.existsSync(inFolder(marker))), waitsFor.join(', '));
      await pause(holdsMs);
      assertWithinLimits();
    } finally {
      fs.rmSync(inFolder(`${RUNNING_PREFIX}${name}`), { force: true });
    }
  });
}

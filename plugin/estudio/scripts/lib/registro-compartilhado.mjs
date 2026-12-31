// A record two agents can write at the same moment. Each command reads the whole file, adds to it and
// writes it back, so without this the slower one would erase what the other had just kept: a paid take,
// a verdict, an approval of hers.
import fs from 'node:fs';
import { pause } from './valores.mjs';

const WAIT_MS = 15_000;
const PAUSE_MS = 25;
// A command holds a record for a moment: a lock this old was left by one that was killed.
const ABANDONED_MS = 10_000;
// Windows refuses for an instant what another program still reads or is deleting.
const BUSY = process.platform === 'win32' ? ['EPERM', 'EACCES', 'EBUSY'] : [];

function insisting(codes, action) {
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    try {
      return action();
    } catch (error) {
      if (!codes.includes(error.code) || Date.now() > deadline) throw error;
    }
    pause(PAUSE_MS);
  }
}

function takeLock(lock) {
  const held = fs.statSync(lock, { throwIfNoEntry: false });
  if (held && Date.now() - held.mtimeMs > ABANDONED_MS) fs.rmSync(lock, { force: true });
  fs.writeFileSync(lock, '', { flag: 'wx' });
}

export function holding(file, action) {
  const lock = `${file}.trava`;
  insisting(['EEXIST', ...BUSY], () => takeLock(lock));
  try {
    return action();
  } finally {
    fs.rmSync(lock, { force: true });
  }
}

// Whole or not at all: a command that only reads never finds half a record.
export function writeRecord(file, content) {
  const partial = `${file}.${process.pid}.parcial`;
  fs.writeFileSync(partial, `${JSON.stringify(content, null, 2)}\n`);
  insisting(BUSY, () => fs.renameSync(partial, file));
}

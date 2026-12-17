import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const [log, name, hold, ...rest] = process.argv.slice(2);
const program = rest[0] === '--' ? rest.slice(1) : [];
const UNTIL_PREFIX = 'until:';
const POLL_MS = 20;
const LONGEST_WAIT_MS = 30_000;

const pause = (milliseconds) => new Promise((resolve) => { setTimeout(resolve, milliseconds); });

const record = (event, extra = {}) => fs.appendFileSync(log, `${JSON.stringify({
  event, name, at: Date.now(), ...extra,
})}\n`);

const startOf = (other) => fs.readFileSync(log, 'utf8').split('\n').filter(Boolean)
  .map((line) => JSON.parse(line))
  .find(({ event, name: started }) => event === 'start' && started === other);

async function holdOn() {
  if (!hold.startsWith(UNTIL_PREFIX)) {
    await pause(Number(hold));
    return;
  }
  const waitedFor = hold.slice(UNTIL_PREFIX.length);
  const giveUpAt = Date.now() + LONGEST_WAIT_MS;
  let started = startOf(waitedFor);
  while (!started && Date.now() < giveUpAt) {
    await pause(POLL_MS);
    started = startOf(waitedFor);
  }
  while (started && Date.now() <= started.at) await pause(1);
}

record('start', { arguments: program.slice(1) });
const status = program.length > 0 ? (spawnSync(program[0], program.slice(1), { stdio: 'inherit' }).status ?? 1) : 0;
await holdOn();
record('end', { status });
process.exitCode = status;

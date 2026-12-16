import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const [log, name, holdMs, ...rest] = process.argv.slice(2);
const program = rest[0] === '--' ? rest.slice(1) : [];

const record = (event, extra = {}) => fs.appendFileSync(log, `${JSON.stringify({
  event, name, at: Date.now(), ...extra,
})}\n`);

record('start', { arguments: program.slice(1) });
const status = program.length > 0 ? (spawnSync(program[0], program.slice(1), { stdio: 'inherit' }).status ?? 1) : 0;
await new Promise((resolve) => { setTimeout(resolve, Number(holdMs)); });
record('end', { status });
process.exitCode = status;

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newTemporaryFolder } from './support/temporary-folder.mjs';
import { SKIP, helperRun } from './support/verify-estudio-run.mjs';

const standInClaude = path.join(path.dirname(fileURLToPath(import.meta.url)), 'support', 'print-json-claude.mjs');

function turnRun() {
  const log = path.join(newTemporaryFolder('estudio-turn-log-'), 'stand-in.log');
  return helperRun({ seeded: true, claude: `exec "${process.execPath}" "${standInClaude}" "$@"`, env: { STAND_IN_LOG: log } });
}

test('turn summarises the result, says what the Diretor answered and keeps the session for the next turn', { skip: SKIP }, () => {
  const run = turnRun();

  const r = run.turn('--new', '--timeout', '60', '--', 'olá');

  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /^session stand-in-session {2}cost \$0 {2}turns 1 {2}is_error false {2}denials 0$/m);
  assert.match(r.stdout, /--- Diretor said \(every result event of the turn\):\nanswer to olá/);
  assert.equal(fs.readFileSync(path.join(run.evidence, 'session'), 'utf8'), 'stand-in-session\n');
  assert.equal(fs.readFileSync(path.join(run.evidence, 'turns', '01.prompt'), 'utf8'), 'olá\n');
});

test('turn allows every tool the services server declares, so no services call of the Diretor is denied', { skip: SKIP }, async () => {
  const { tools } = await import('../plugin/estudio/mcp/tools.mjs');
  const run = turnRun();

  const r = run.turn('--new', '--timeout', '60', '--', 'olá');

  assert.equal(r.status, 0, r.stdout + r.stderr);
  const command = fs.readFileSync(path.join(run.evidence, 'turns', '01.cmd'), 'utf8');
  const allowed = new Set(command.match(/mcp__plugin_estudio_services__[a-z_]+/g));
  assert.deepEqual([...allowed].sort(), tools.map(({ name }) => `mcp__plugin_estudio_services__${name}`).sort());
});

test('turn fails the drive on a permission denial and says which tool was denied', { skip: SKIP }, () => {
  const run = turnRun();

  const r = run.turn('--new', '--timeout', '60', '--', 'denied por favor');

  assert.equal(r.status, 3, r.stdout + r.stderr);
  assert.match(r.stdout, /^DENIED Bash /m);
  assert.match(r.stdout, /turn 01 had permission denials/);
});

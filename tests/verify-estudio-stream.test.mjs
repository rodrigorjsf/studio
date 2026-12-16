import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newTemporaryFolder } from './support/temporary-folder.mjs';
import { SKIP, helperRun, write } from './support/verify-estudio-run.mjs';

const standInClaude = path.join(path.dirname(fileURLToPath(import.meta.url)), 'support', 'stream-json-claude.mjs');

function streamRun({ session = null, earlierTurns = 0 } = {}) {
  const log = path.join(newTemporaryFolder('estudio-stream-log-'), 'stand-in.log');
  const run = helperRun({ seeded: true, claude: `exec "${process.execPath}" "${standInClaude}" "$@"`, env: { STAND_IN_LOG: log, VERIFY_ESTUDIO_STREAM_POLL_MS: '50' } });
  const inbox = path.join(newTemporaryFolder('estudio-stream-inbox-'), 'mensagens');
  if (session) write(path.join(run.evidence, 'session'), `${session}\n`);
  for (let n = 1; n <= earlierTurns; n += 1) write(path.join(run.evidence, 'turns', `${String(n).padStart(2, '0')}.cmd`), 'earlier turn\n');
  const send = (name, text) => write(path.join(inbox, name), `${text}\n`);
  const logged = () => fs.readFileSync(log, 'utf8').trim().split('\n');
  return { ...run, inbox, send, logged };
}

const read = (run, name) => fs.readFileSync(path.join(run.evidence, name), 'utf8');

test('stream sends each message only after the Diretor ended the turn before it, and records every turn like turn does', { skip: SKIP }, () => {
  const run = streamRun();
  run.send('01.txt', 'primeira');
  run.send('02.txt', 'segunda');
  run.send('END.txt', '');

  const r = run.stream(run.inbox, '--new', '--timeout', '60');

  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(run.logged().slice(1), ['received primeira', 'answered primeira', 'received segunda', 'answered segunda', 'stdin closed']);
  assert.equal(read(run, 'turns/01.prompt'), 'primeira\n');
  assert.equal(read(run, 'turns/02.prompt'), 'segunda\n');
  assert.equal(JSON.parse(read(run, 'turns/01.json')).result, 'answer to primeira');
  assert.equal(JSON.parse(read(run, 'turns/02.json')).result, 'answer to segunda');
  const turnsLog = read(run, 'turns.log').split('\n');
  assert.match(turnsLog[0], /^turn 01: \S+ started$/);
  assert.match(turnsLog[1], /^turn 01: \S+ exit 0$/);
  assert.equal(turnsLog[2], 'turn 01: result events 1');
  assert.match(turnsLog[3], /^turn 02: \S+ started$/);
  assert.equal(read(run, 'session'), 'stand-in-session\n');
  assert.deepEqual(fs.readdirSync(run.inbox).sort(), ['01.txt.sent', '02.txt.sent', 'END.txt.sent']);
});

test('stream resumes the run\'s session and numbers its turns after the earlier ones, and --new starts a session', { skip: SKIP }, () => {
  const resumed = streamRun({ session: 'earlier-session', earlierTurns: 2 });
  resumed.send('01.txt', 'continua');
  resumed.send('END.txt', '');

  const r = resumed.stream(resumed.inbox, '--timeout', '60');

  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(resumed.logged()[0], /^argv -p --model \S+ --resume earlier-session .*--input-format stream-json --output-format stream-json/);
  assert.equal(read(resumed, 'turns/03.prompt'), 'continua\n');
  assert.equal(fs.existsSync(path.join(resumed.evidence, 'turns', '01.prompt')), false);

  const fresh = streamRun({ session: 'earlier-session' });
  fresh.send('END.txt', '');
  assert.equal(fresh.stream(fresh.inbox, '--new', '--timeout', '60').status, 0);
  assert.doesNotMatch(fresh.logged()[0], /--resume/);
});

test('stream fails the drive when a turn had permission denials, and says which tool', { skip: SKIP }, () => {
  const run = streamRun();
  run.send('01.txt', 'denied por favor');
  run.send('END.txt', '');

  const r = run.stream(run.inbox, '--new', '--timeout', '60');

  assert.equal(r.status, 3, r.stdout + r.stderr);
  assert.match(r.stdout, /DENIED Bash/);
});

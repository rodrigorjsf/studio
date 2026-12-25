// `verify-estudio launch --without-node`: a run on a computer with no Node of its own. The Diretor's
// commands find none, whatever the maintainer's profile puts on PATH, while `claude` and the
// launcher (which needs a Node for its stream driver) go on working.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pluginRoot } from './support/computer.mjs';
import { stub } from './support/stand-in-programs.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';
import { ALL_OPTIONS_UNSET, SKIP, helperRun, write } from './support/verify-estudio-run.mjs';

const standInClaude = path.join(path.dirname(fileURLToPath(import.meta.url)), 'support', 'bash-tool-claude.mjs');
const WHERE_IS_NODE = 'command -v node nodejs npm npx || echo "no Node here"; program-of-hers';

function launchedRun(...options) {
  const profile = path.join(newTemporaryFolder('estudio-profile-'), 'bin');
  for (const program of ['node', 'npm', 'npx']) stub(path.join(profile, program), 'echo "v26.0.0"');
  stub(path.join(profile, 'program-of-hers'), 'echo "her program runs"');
  const run = helperRun({
    seeded: false,
    claude: `exec "${process.execPath}" "${standInClaude}" "$@"`,
    env: {
      PROFILE_PATH: profile,
      STAND_IN_PLUGIN: fs.realpathSync(pluginRoot),
      STAND_IN_OPTIONS: ALL_OPTIONS_UNSET.split('\n').slice(1, -1).join('\n'),
      VERIFY_ESTUDIO_SANDBOX_ROOT: fs.realpathSync(newTemporaryFolder('estudio-sandboxes-')),
      VERIFY_ESTUDIO_STREAM_POLL_MS: '50',
    },
  });
  const launched = run.helper('launch', ...options, 'launched');
  assert.equal(launched.status, 0, launched.stdout + launched.stderr);
  const evidence = path.join(path.dirname(run.evidence), 'launched');
  return { evidence, launched, helper: (command, ...rest) => run.helper(command, 'launched', ...rest) };
}

const answerOf = (run, turn) => JSON.parse(fs.readFileSync(path.join(run.evidence, 'turns', `${turn}.json`), 'utf8')).result;

test('a turn of a run launched without Node finds no Node, and every other program', { skip: SKIP }, () => {
  const run = launchedRun('--without-node');

  const first = run.helper('turn', '--new', '--timeout', '60', '--', WHERE_IS_NODE);
  const second = run.helper('turn', '--timeout', '60', '--', `cd / && ${WHERE_IS_NODE} && ls -d /`);

  assert.equal(first.status, 0, first.stdout + first.stderr);
  assert.equal(answerOf(run, '01'), 'no Node here\nher program runs\n');
  assert.equal(second.status, 0, second.stdout + second.stderr);
  assert.equal(answerOf(run, '02'), 'no Node here\nher program runs\n/\n');
});

test('a stream of a run launched without Node drives the session and its commands find no Node', { skip: SKIP }, () => {
  const run = launchedRun('--without-node');
  const inbox = path.join(newTemporaryFolder('estudio-stream-inbox-'), 'mensagens');
  write(path.join(inbox, '01.txt'), `${WHERE_IS_NODE}\n`);
  write(path.join(inbox, 'END.txt'), '\n');

  const r = run.helper('stream', inbox, '--new', '--timeout', '60');

  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(answerOf(run, '01'), 'no Node here\nher program runs\n');
});

test('launch --without-node starts fresh and says in the evidence what it hid', { skip: SKIP }, () => {
  const run = launchedRun('--without-node');

  assert.match(fs.readFileSync(path.join(run.evidence, 'plugin-data.txt'), 'utf8'), /^fresh: --without-node/);
  assert.match(fs.readFileSync(path.join(run.evidence, 'stand-ins.md'), 'utf8'), /Node.*hidden/);
});

test('doctor of a run launched without Node checks the computer the Diretor sees', { skip: SKIP }, () => {
  const run = launchedRun('--without-node');

  const r = run.helper('doctor');

  assert.match(r.stdout, /^ok {2}no Node on the sessions' PATH/m, r.stdout + r.stderr);
  assert.match(r.stdout, /"node": null/);
});

test('a run launched as usual keeps the Node of the computer', { skip: SKIP }, () => {
  const run = launchedRun('--fresh');

  const r = run.helper('turn', '--new', '--timeout', '60', '--', 'command -v node >/dev/null && echo "a Node"');

  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(answerOf(run, '01'), 'a Node\n');
  assert.doesNotMatch(run.helper('doctor').stdout, /no Node on the sessions' PATH/);
});

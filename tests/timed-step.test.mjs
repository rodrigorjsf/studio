import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readLogLines } from './support/log-lines.mjs';
import { timedStepCommand } from './support/step-log.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const LATER_MS = 200;

test('a step held until another starts ends in a later millisecond than that start, so the two always overlap', () => {
  const log = path.join(newTemporaryFolder('estúdio passo cronometrado '), 'passos.log');
  const detectionStart = Date.now() + LATER_MS;
  fs.writeFileSync(log, `${JSON.stringify({ event: 'start', name: 'detection', at: detectionStart })}\n`);

  const [program, ...args] = timedStepCommand({ log, name: 'speech', holdMs: 'until:detection' });
  assert.equal(spawnSync(program, args).status, 0);

  const speechEnd = readLogLines(log).find(({ event, name }) => event === 'end' && name === 'speech');
  assert.ok(speechEnd.at > detectionStart, `the speech step ended at ${speechEnd.at}, the detection started at ${detectionStart}`);
});

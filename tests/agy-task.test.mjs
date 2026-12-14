import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as antigravity from '../plugin/estudio/mcp/antigravity.mjs';
import { standInAgy } from './support/fake-review.mjs';

const workFolders = [];
after(() => workFolders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true })));

const SCHEMA = { type: 'object', properties: { found: { type: 'string' } }, required: ['found'] };

async function requestFor(agy, overrides = {}) {
  const ready = await antigravity.agyReadiness(agy.environment);
  assert.equal(ready.ready, true);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-agy-task-'));
  workFolders.push(folder);
  return {
    binary: ready.binary,
    prompt: 'Find the harbour.',
    schema: SCHEMA,
    folder,
    tools: antigravity.FILES_AND_WEB,
    environment: agy.environment,
    ...overrides,
  };
}

const tasksAsked = (agy) => agy.calls().filter((call) => call.args[0] === '-p');

test('the agy module offers readiness and running one task, and shares only its model, label, tool policies, cost and refused-tools note', () => {
  assert.deepEqual(Object.keys(antigravity).sort(), [
    'AGY_LABEL', 'AGY_MODEL', 'FILES_AND_WEB', 'NO_TOOLS', 'agyCost', 'agyReadiness', 'refusedToolsNote', 'runAgyTask',
  ]);
});

test('the "files and web" policy runs in the CLI\'s default mode, which every account allows', async () => {
  const agy = standInAgy({ opinion: { found: 'a harbour' } });
  const request = await requestFor(agy);

  const outcome = await antigravity.runAgyTask(request);

  assert.deepEqual(outcome.output, { found: 'a harbour' });
  assert.equal(tasksAsked(agy)[0].args.includes('--mode'), false);
});

test('with no time limit the CLI\'s print timeout is not passed and the task is never cut off', async () => {
  const agy = standInAgy({ opinion: { found: 'slow harbour' }, delayMs: 700 });
  const request = await requestFor(agy);

  const outcome = await antigravity.runAgyTask(request);

  assert.deepEqual(outcome.output, { found: 'slow harbour' });
  assert.equal(tasksAsked(agy)[0].args.includes('--print-timeout'), false);
});

test('a task that succeeds without a structured output answers unreadable and the tools the CLI refused', async () => {
  const agy = standInAgy({ review: 'no-output', deniedActions: [{ display_name: 'Bash' }, { action: 'write_file' }] });
  const request = await requestFor(agy);

  const outcome = await antigravity.runAgyTask(request);

  assert.equal(outcome.reason, 'unreadable');
  assert.deepEqual(outcome.deniedTools, ['Bash', 'write_file']);
  assert.match(outcome.message, /answered without a structured answer the studio can read \(it was refused the tools Bash, write_file\)/);
});

test('a tool policy the module does not know is refused before any CLI runs, so a typo never grants tools', async () => {
  const agy = standInAgy();
  const request = await requestFor(agy, { tools: 'no-tool' });

  await assert.rejects(antigravity.runAgyTask(request), { name: 'TypeError', message: /must be no-tools or files-and-web/ });

  assert.deepEqual(tasksAsked(agy), []);
});

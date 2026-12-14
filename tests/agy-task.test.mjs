import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as antigravity from '../plugin/estudio/mcp/antigravity.mjs';
import { AGY_MODEL, standInAgy } from './support/fake-review.mjs';

const workFolders = [];
after(() => workFolders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true })));

const SCHEMA = { type: 'object', properties: { found: { type: 'string' } }, required: ['found'] };

async function taskOn(agy, overrides = {}) {
  const ready = await antigravity.agyReadiness(agy.environment);
  assert.equal(ready.ready, true);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-agy-task-'));
  workFolders.push(folder);
  const outcome = await antigravity.runAgyTask({
    binary: ready.binary,
    prompt: 'Find the harbour.',
    schema: SCHEMA,
    folder,
    tools: antigravity.NO_TOOLS,
    environment: agy.environment,
    ...overrides,
  });
  const [asked] = agy.calls().filter((call) => call.args[0] === '-p');
  const option = (name) => asked?.args[asked.args.indexOf(name) + 1];
  return {
    outcome, folder, asked, option,
  };
}

test('a task runs in its work folder with its prompt, its schema and the Gemini model, and answers the structured output', async () => {
  const agy = standInAgy({ opinion: { found: 'a harbour' } });

  const {
    outcome, folder, asked, option,
  } = await taskOn(agy);

  assert.deepEqual(outcome, { output: { found: 'a harbour' }, deniedTools: [] });
  assert.equal(fs.realpathSync(asked.folder), fs.realpathSync(folder));
  assert.equal(option('-p'), 'Find the harbour.');
  assert.deepEqual(JSON.parse(option('--json-schema')), SCHEMA);
  assert.equal(option('--model'), AGY_MODEL);
  assert.equal(option('--output-format'), 'json');
});

test('the "no tools" policy keeps plan mode', async () => {
  const { option } = await taskOn(standInAgy(), { tools: antigravity.NO_TOOLS });

  assert.equal(option('--mode'), 'plan');
});

test('the "files and web" policy runs in the CLI\'s default mode, which every account allows', async () => {
  const { asked } = await taskOn(standInAgy(), { tools: antigravity.FILES_AND_WEB });

  assert.equal(asked.args.includes('--mode'), false);
});

test('a time limit becomes the CLI\'s print timeout', async () => {
  const { option } = await taskOn(standInAgy(), { timeLimitMs: 90000 });

  assert.equal(option('--print-timeout'), '90s');
});

test('a task still running at its time limit is stopped and answers timed-out', async () => {
  const { outcome } = await taskOn(standInAgy({ review: 'hangs' }), { timeLimitMs: 1000 });

  assert.equal(outcome.reason, 'timed-out');
  assert.match(outcome.message, /had not finished after 1 s and was stopped/);
});

test('with no time limit the CLI\'s print timeout is not passed and the task is never cut off', async () => {
  const agy = standInAgy({ opinion: { found: 'slow harbour' }, delayMs: 700 });

  const { outcome, asked } = await taskOn(agy, { tools: antigravity.FILES_AND_WEB });

  assert.deepEqual(outcome.output, { found: 'slow harbour' });
  assert.equal(asked.args.includes('--print-timeout'), false);
});

test('a task that exits with an error answers failed with the exit code and what the CLI printed', async () => {
  const { outcome } = await taskOn(standInAgy({ review: 'fails' }));

  assert.equal(outcome.reason, 'failed');
  assert.equal(outcome.exitCode, 3);
  assert.match(outcome.detail, /quota exhausted for this plan/);
  assert.match(outcome.message, /stopped without an answer \(exit 3, status none\): quota exhausted for this plan/);
});

test('a task that succeeds without a structured output answers unreadable and the tools the CLI refused', async () => {
  const agy = standInAgy({ review: 'no-output', deniedActions: [{ display_name: 'Bash' }, { action: 'write_file' }] });

  const { outcome } = await taskOn(agy);

  assert.equal(outcome.reason, 'unreadable');
  assert.deepEqual(outcome.deniedTools, ['Bash', 'write_file']);
  assert.match(outcome.message, /answered without a structured answer the studio can read \(it was refused the tools Bash, write_file\)/);
});

test('the agy module names nothing of a video, a render, a verdict or a review', () => {
  const source = fs.readFileSync(new URL('../plugin/estudio/mcp/antigravity.mjs', import.meta.url), 'utf8');

  assert.deepEqual(source.match(/video|render|verdict|review|opinion/gi), null);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runTool, runToolAsync } from '../plugin/estudio/scripts/lib/programa.mjs';

const node = (source) => [process.execPath, ['-e', source]];

test('a program run beside others answers its status, its output and its errors as text when asked for text', async () => {
  const [program, args] = node("process.stdout.write('heard'); process.stderr.write('log'); process.exitCode = 3");

  const answer = await runToolAsync(program, args, { encoding: 'utf8' });

  assert.deepEqual([answer.status, answer.stdout, answer.stderr, answer.error], [3, 'heard', 'log', undefined]);
});

test('a program run beside others answers bytes when it is not asked for text, whole and in order', async () => {
  const [program, args] = node('process.stdout.write(Buffer.from([0, 255, 1, 254]))');

  const answer = await runToolAsync(program, args);

  assert.deepEqual([...answer.stdout], [0, 255, 1, 254]);
});

test('a program that cannot start answers the error that stopped it, as the blocking run does', async () => {
  const missing = '/nonexistent/estudio-program';

  const answer = await runToolAsync(missing, []);

  assert.equal(answer.status, null);
  assert.equal(answer.error.code, runTool(missing, []).error.code);
});

test('a program that prints more than the buffer allows is stopped with the error of the blocking run', async () => {
  const [program, args] = node("process.stdout.write('x'.repeat(100000)); setTimeout(() => {}, 30000)");

  const answer = await runToolAsync(program, args, { encoding: 'utf8', maxBuffer: 1000 });

  assert.equal(answer.error.code, runTool(program, args, { encoding: 'utf8', maxBuffer: 1000 }).error.code);
  assert.equal(answer.status, null);
});

test('a program that runs past its time limit is stopped', async () => {
  const [program, args] = node('setTimeout(() => {}, 30000)');

  const answer = await runToolAsync(program, args, { timeout: 200 });

  assert.equal(answer.status, null);
  assert.equal(answer.signal, 'SIGKILL');
});

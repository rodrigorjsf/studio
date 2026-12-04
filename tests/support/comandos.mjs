import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { run } from './narrado.mjs';

export function askRenderCommands(dir, projeto, video, request) {
  const answer = run('comandos-de-render', dir, projeto, video, JSON.stringify(request)).out;
  assert.equal(answer.answered, true, JSON.stringify(answer));
  return answer;
}

export const runAnswered = ({ comando }) => promisify(execFile)('/bin/sh', ['-c', comando], { maxBuffer: 64 * 1024 * 1024 });

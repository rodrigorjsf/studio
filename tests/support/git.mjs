import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

export const withoutGitVariables = (env) => Object.fromEntries(Object.entries(env).filter(([key]) => !key.startsWith('GIT_')));

export function runGit(cwd, env, ...args) {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
}

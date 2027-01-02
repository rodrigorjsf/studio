import { execFileSync } from 'node:child_process';

// The files that differ from `base`, committed or not, the ones not yet added to git included.
export function changedFiles(root, base) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);
  return [...git('diff', '--name-only', '--no-renames', '-z', base), ...git('ls-files', '--others', '--exclude-standard', '-z')];
}

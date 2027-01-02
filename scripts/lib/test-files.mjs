import fs from 'node:fs';
import path from 'node:path';

export const testFilesIn = (root) => fs.globSync('tests/**/*.test.mjs', { cwd: root })
  .map((file) => file.split(path.sep).join('/'))
  .sort();

const slowTestsFile = (root) => path.join(root, 'tests', 'slow-tests.json');

export const slowTestFilesIn = (root) => JSON.parse(fs.readFileSync(slowTestsFile(root), 'utf8')).files;

export function quickTestFilesIn(root) {
  const slow = new Set(slowTestFilesIn(root));
  return testFilesIn(root).filter((file) => !slow.has(file));
}

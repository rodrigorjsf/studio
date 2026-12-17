import fs from 'node:fs';
import path from 'node:path';

export const testFilesIn = (root) => fs.globSync('tests/**/*.test.mjs', { cwd: root })
  .map((file) => file.split(path.sep).join('/'))
  .sort();

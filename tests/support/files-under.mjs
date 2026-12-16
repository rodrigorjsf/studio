import fs from 'node:fs';
import path from 'node:path';

export const filesUnder = (folder) => fs.readdirSync(folder, { recursive: true })
  .filter((entry) => fs.statSync(path.join(folder, entry)).isFile())
  .map((entry) => entry.split(path.sep).join('/'))
  .sort();

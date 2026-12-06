import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after } from 'node:test';

const temporaryFolders = [];
after(() => {
  temporaryFolders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true }));
});

export function newTemporaryFolder(prefix) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  temporaryFolders.push(folder);
  return folder;
}

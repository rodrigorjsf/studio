import fs from 'node:fs';
import path from 'node:path';

export function filesBelow(folder, relativeTo = '') {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const relative = relativeTo ? `${relativeTo}/${entry.name}` : entry.name;
    return entry.isDirectory() ? filesBelow(path.join(folder, entry.name), relative) : [relative];
  }).sort();
}

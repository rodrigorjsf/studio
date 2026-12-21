import fs from 'node:fs';
import path from 'node:path';

export function linesOf(file) {
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
}

export function turnEventsOf(folder) {
  const turns = path.join(folder, 'turns');
  return fs.readdirSync(turns).filter((name) => name.endsWith('.jsonl')).sort().flatMap((name) => linesOf(path.join(turns, name)));
}

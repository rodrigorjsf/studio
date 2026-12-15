import fs from 'node:fs';
import path from 'node:path';

export function readTimings(file) {
  try {
    return Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(file, 'utf8'))).filter(([, seconds]) => Number.isFinite(seconds)));
  } catch {
    return {};
  }
}

export function writeTimings(file, timings) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(timings, null, 2)}\n`);
  } catch {
    return false;
  }
  return true;
}

import fs from 'node:fs';
import path from 'node:path';

const ENTRIES = {
  turns: { name: 'turns.log', isRight: (stat) => stat.isFile(), missing: 'turns.log' },
  transcripts: { name: 'transcripts', isRight: (stat) => stat.isDirectory(), missing: 'transcripts folder' },
};

export function notAnEvidenceFolder(folder, needed) {
  const missing = needed.map((key) => ENTRIES[key]).find(({ name, isRight }) => {
    const stat = fs.statSync(path.join(folder, name), { throwIfNoEntry: false });
    return !stat || !isRight(stat);
  });
  return missing ? `${folder} is not a verify-estudio evidence folder: it has no ${missing.missing}` : null;
}

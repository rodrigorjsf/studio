import fs from 'node:fs';
import path from 'node:path';

const ENTRIES = {
  turns: { name: 'turns.log', hasExpectedKind: (stat) => stat.isFile(), label: 'turns.log' },
  transcripts: { name: 'transcripts', hasExpectedKind: (stat) => stat.isDirectory(), label: 'transcripts folder' },
  turnEvents: { name: 'turns', hasExpectedKind: (stat) => stat.isDirectory(), label: 'turns folder' },
  painelStates: { name: path.join('painel', 'estados.jsonl'), hasExpectedKind: (stat) => stat.isFile(), label: 'painel/estados.jsonl' },
};

function evidenceFolderRefusal(folder, needed) {
  const absent = needed.map((key) => ENTRIES[key]).find(({ name, hasExpectedKind }) => {
    const stat = fs.statSync(path.join(folder, name), { throwIfNoEntry: false });
    return !stat || !hasExpectedKind(stat);
  });
  return absent ? `${folder} is not a verify-estudio evidence folder: it has no ${absent.label}` : null;
}

export function failWith(scriptName) {
  return (message) => {
    process.stderr.write(`${scriptName}: ${message}\n`);
    process.exit(2);
  };
}

export function evidenceFolderOf(scriptName, folder, needed, usage) {
  const fail = failWith(scriptName);
  if (!folder) fail(usage);
  const refusal = evidenceFolderRefusal(folder, needed);
  if (refusal) fail(refusal);
  return folder;
}

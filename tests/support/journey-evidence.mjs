import fs from 'node:fs';
import path from 'node:path';
import { newTemporaryFolder } from './temporary-folder.mjs';
import { localTimeAt } from './transcript-events.mjs';

const writeJsonl = (file, events) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${events.map((event) => JSON.stringify(event)).join('\n')}\n`);
};

export function journeyEvidence({
  main, personas = [], turns = [],
}) {
  const root = newTemporaryFolder('estudio-journey-evidence-');
  const log = turns.flatMap(([from, to], index) => {
    const number = String(index + 1).padStart(2, '0');
    return [`turn ${number}: ${localTimeAt(from)} started`, `turn ${number}: ${localTimeAt(to)} exit 0`];
  });
  fs.writeFileSync(path.join(root, 'turns.log'), `${log.join('\n')}\n`);
  const session = path.join(root, 'transcripts', 'sandbox-folder', 'session-1');
  writeJsonl(`${session}.jsonl`, main);
  personas.forEach(({ name, agentType, description, events }) => {
    writeJsonl(path.join(session, 'subagents', `agent-${name}.jsonl`), events.map((event) => ({ ...event, isSidechain: true })));
    fs.writeFileSync(path.join(session, 'subagents', `agent-${name}.meta.json`), JSON.stringify({ agentType, description }));
  });
  return root;
}

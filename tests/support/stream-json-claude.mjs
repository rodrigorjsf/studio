import fs from 'node:fs';
import readline from 'node:readline';

const SESSION = 'stand-in-session';
const ANSWER_DELAY_MS = 300;

const log = (line) => fs.appendFileSync(process.env.STAND_IN_LOG, `${line}\n`);
const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);

log(`argv ${process.argv.slice(2).join(' ')}`);
emit({ type: 'system', subtype: 'init', session_id: SESSION });

let answered = Promise.resolve();

function answer(text) {
  const denial = text.startsWith('denied') ? [{ tool_name: 'Bash', tool_input: { command: 'rm' } }] : [];
  emit({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: `answer to ${text}` }] } });
  emit({ type: 'result', subtype: 'success', session_id: SESSION, result: `answer to ${text}`, is_error: false, num_turns: 1, total_cost_usd: 0, permission_denials: denial });
  log(`answered ${text}`);
}

const lines = readline.createInterface({ input: process.stdin });
lines.on('line', (line) => {
  const text = JSON.parse(line).message.content[0].text;
  log(`received ${text}`);
  answered = answered.then(() => new Promise((resolve) => setTimeout(() => { answer(text); resolve(); }, ANSWER_DELAY_MS)));
});
lines.on('close', () => answered.then(() => {
  log('stdin closed');
  process.exit(0);
}));

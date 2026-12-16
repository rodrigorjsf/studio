import fs from 'node:fs';

const SESSION = 'stand-in-session';

const prompt = process.argv.at(-1);
fs.appendFileSync(process.env.STAND_IN_LOG, `argv ${process.argv.slice(2, -1).join(' ')}\nprompt ${prompt}\n`);

const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
const denial = prompt.startsWith('denied') ? [{ tool_name: 'Bash', tool_input: { command: 'rm' } }] : [];

emit({ type: 'system', subtype: 'init', session_id: SESSION });
emit({ type: 'result', subtype: 'success', session_id: SESSION, result: `answer to ${prompt}`, is_error: false, num_turns: 1, total_cost_usd: 0, permission_denials: denial });

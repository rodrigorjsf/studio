// Stands in for `claude` where a test needs its Bash tool: it runs the prompt as a Bash command the
// way Claude Code does. The shell snapshot puts the PATH of the user's profile back (PROFILE_PATH,
// here a folder with a Node of its own), then $CLAUDE_ENV_FILE runs, then the command.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SESSION = 'stand-in-session';
const args = process.argv.slice(2);

function installThePlugin() {
  const plugins = path.join(process.env.CLAUDE_CONFIG_DIR, 'plugins');
  fs.mkdirSync(plugins, { recursive: true });
  fs.writeFileSync(path.join(plugins, 'installed_plugins.json'), JSON.stringify({ plugins: { 'estudio@studio': [{ installPath: process.env.STAND_IN_PLUGIN }] } }));
  fs.writeFileSync(path.join(process.env.CLAUDE_CONFIG_DIR, 'settings.json'), '{"enabledPlugins": {"estudio@studio": true}}\n');
}

function runCommand(command) {
  const snapshot = 'export PATH="$PROFILE_PATH:$PATH"; [ -z "${CLAUDE_ENV_FILE:-}" ] || . "$CLAUDE_ENV_FILE"';
  const run = spawnSync('bash', ['-c', `${snapshot}\neval "$1"`, 'bash-tool', command], { encoding: 'utf8' });
  return `${run.stdout}${run.stderr}`;
}

function answer(command) {
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  emit({ type: 'system', subtype: 'init', session_id: SESSION });
  emit({
    type: 'result', subtype: 'success', session_id: SESSION, result: runCommand(command), is_error: false, num_turns: 1, total_cost_usd: 0, permission_denials: [],
  });
}

if (args[0] === 'plugin') {
  if (args[1] === 'install') installThePlugin();
  if (args[1] === 'configure') process.stdout.write(process.env.STAND_IN_OPTIONS);
} else if (args.includes('--input-format')) {
  let waiting = '';
  process.stdin.on('data', (chunk) => {
    waiting += chunk;
    const lines = waiting.split('\n');
    waiting = lines.pop();
    for (const line of lines.filter(Boolean)) {
      const { content } = JSON.parse(line).message;
      answer(typeof content === 'string' ? content : content.map(({ text }) => text).join(''));
    }
  });
} else {
  answer(args.at(-1));
}

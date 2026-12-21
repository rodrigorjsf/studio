import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLUGIN_NAME = 'estudio';
export const PERSONA = 'critico-de-roteiro';
export const SLOW_PERSONA = 'motion-designer';
export const SCOPED_PERSONA = `${PLUGIN_NAME}:${PERSONA}`;
export const SCOPED_SLOW_PERSONA = `${PLUGIN_NAME}:${SLOW_PERSONA}`;

export const HOOK_EVENTS = [
  'SessionStart',
  'SessionEnd',
  'UserPromptSubmit',
  'SubagentStart',
  'SubagentStop',
  'PreToolUse',
  'PostToolUse',
  'PostToolUseFailure',
  'PermissionRequest',
  'PermissionDenied',
  'Notification',
  'Stop',
  'StopFailure',
  'Interrupt',
];

export const RECORDER = 'registrar-evento.mjs';

export const hookCommand = (script) => [
  'set -- `# <#`',
  'node="${CLAUDE_PLUGIN_DATA}/runtime/node/bin/node"',
  '[ -x "$node" ] || exit 0',
  `exec "$node" "\${CLAUDE_PLUGIN_ROOT}/hooks/${script}"`,
  '#>',
  '$node = "${CLAUDE_PLUGIN_DATA}/runtime/node/bin/node.exe"',
  `if (Test-Path -LiteralPath $node) { & $node "\${CLAUDE_PLUGIN_ROOT}/hooks/${script}" }`,
  'exit 0',
].join(' ; ');

export const hooksDeclaration = (script = RECORDER) => ({
  hooks: Object.fromEntries(HOOK_EVENTS.map((event) => [event, [{
    hooks: [{ type: 'command', command: hookCommand(script), async: true, timeout: 30 }],
  }]])),
});

export const RECORDER_SOURCE = `import fs from 'node:fs';
import path from 'node:path';

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const raw = Buffer.concat(chunks).toString('utf8');
let event;
try {
  event = JSON.parse(raw);
} catch {
  event = { raw };
}
const file = process.env.SONDA_LOG || path.join(process.env.CLAUDE_PLUGIN_DATA, 'eventos.jsonl');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.appendFileSync(file, JSON.stringify({ recebidoEm: Date.now(), pid: process.pid, evento: event }) + '\\n');
`;

const PERSONA_SOURCE = `---
name: ${PERSONA}
description: Reads the script named in the prompt and answers with a one-line verdict.
tools: Read
model: haiku
---
Read the script the prompt names with the Read tool. Answer with one line and nothing else:
"aprovado" when its first line is "ok", otherwise "reprovou: sem-gancho".
`;

const SLOW_PERSONA_SOURCE = `---
name: ${SLOW_PERSONA}
description: Works on a video for a while with a shell command and answers with one word.
tools: Bash
model: haiku
---
Run exactly this command with the Bash tool: sleep 25. Then answer with the single word "terminou".
`;

export function writeProbePlugin(dir) {
  fs.mkdirSync(path.join(dir, '.claude-plugin'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'agents'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'hooks'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, '.claude-plugin', 'plugin.json'),
    `${JSON.stringify({ name: PLUGIN_NAME, version: '0.0.1', description: 'Throwaway probe of the Painel hooks, named like the plugin whose events it records.' }, null, 2)}\n`,
  );
  fs.writeFileSync(path.join(dir, 'agents', `${PERSONA}.md`), PERSONA_SOURCE);
  fs.writeFileSync(path.join(dir, 'agents', `${SLOW_PERSONA}.md`), SLOW_PERSONA_SOURCE);
  fs.writeFileSync(path.join(dir, 'hooks', RECORDER), RECORDER_SOURCE);
  fs.writeFileSync(path.join(dir, 'hooks', 'hooks.json'), `${JSON.stringify(hooksDeclaration(), null, 2)}\n`);
  return dir;
}

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PLUGIN_ROOT = path.join(REPO_ROOT, 'plugin', 'estudio');

export function copyRealPlugin(dir) {
  const ownHooks = path.join(PLUGIN_ROOT, 'hooks');
  fs.cpSync(PLUGIN_ROOT, dir, { recursive: true, filter: (source) => source !== ownHooks });
  fs.mkdirSync(path.join(dir, 'hooks'));
  fs.writeFileSync(path.join(dir, 'hooks', RECORDER), RECORDER_SOURCE);
  fs.writeFileSync(path.join(dir, 'hooks', 'hooks.json'), `${JSON.stringify(hooksDeclaration(), null, 2)}\n`);
  return dir;
}

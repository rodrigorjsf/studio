import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pluginRoot } from './computer.mjs';
import { runGit, withoutGitVariables } from './git.mjs';
import { stub } from './stand-in-programs.mjs';
import { newTemporaryFolder } from './temporary-folder.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const helperFolder = path.join(repoRoot, '.claude', 'skills', 'verify-estudio', 'bin');

const lacks = (program) => spawnSync('sh', ['-c', `command -v ${program}`]).status !== 0;
export const SKIP = process.platform === 'win32' ? 'the helper is a bash script'
  : ['bash', 'jq', 'git'].filter(lacks).map((program) => `needs ${program}`).join(', ') || false;

const PROVIDER_KEYS = ['GEMINI_API_KEY', 'GOOGLE_TTS_API_KEY', 'AZURE_SPEECH_KEY', 'AZURE_SPEECH_REGION', 'ELEVENLABS_API_KEY', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'ANTHROPIC_API_KEY'];
const cleanEnv = Object.fromEntries(Object.entries(withoutGitVariables(process.env)).filter(([key]) => !PROVIDER_KEYS.includes(key)));

const PLUGIN_OPTIONS = ['azure_speech_key', 'azure_speech_region', 'elevenlabs_api_key', 'gemini_api_key', 'google_client_id', 'google_client_secret', 'google_tts_api_key'];
export const optionsUnset = (names) => `cat <<'OPTIONS'\n${names.map((name) => `  ❯ ${name} (not set)`).join('\n')}\nOPTIONS`;
export const ALL_OPTIONS_UNSET = optionsUnset(PLUGIN_OPTIONS);

const git = (cwd, ...args) => runGit(cwd, cleanEnv, ...args);

export const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

export function pluginStandInWhoseComputerCheckSays(answer, { options = PLUGIN_OPTIONS } = {}) {
  const plugin = path.join(newTemporaryFolder('estudio-plugin-'), 'estudio');
  const userConfig = Object.fromEntries(options.map((name) => [name, { type: 'string', sensitive: true }]));
  write(path.join(plugin, '.claude-plugin', 'plugin.json'), `${JSON.stringify({ name: 'estudio', version: '0.0.0', userConfig })}\n`);
  write(path.join(plugin, 'scripts', 'estudio.mjs'), '');
  stub(path.join(plugin, 'scripts', 'verificar.sh'), `echo '${answer}'`);
  return plugin;
}

export function helperRun({ seeded, machine = null, plugin = pluginRoot, estudio = false, claude = ALL_OPTIONS_UNSET, env = {} }) {
  const repo = fs.realpathSync(newTemporaryFolder('estudio-verify-repo-'));
  const helperHome = path.join(repo, '.claude', 'skills', 'verify-estudio', 'bin');
  fs.mkdirSync(helperHome, { recursive: true });
  for (const name of fs.readdirSync(helperFolder)) fs.copyFileSync(path.join(helperFolder, name), path.join(helperHome, name));
  const helper = path.join(helperHome, 'verify-estudio');
  fs.chmodSync(helper, 0o755);
  fs.mkdirSync(path.join(repo, 'plugin'));
  fs.symlinkSync(plugin, path.join(repo, 'plugin', 'estudio'));
  git(repo, 'init', '-q');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'init');

  const sandbox = fs.realpathSync(newTemporaryFolder('estudio-verify-sandbox-'));
  const run = 'verify-run';
  const evidence = path.join(repo, '.git', 'verify-estudio', 'runs', run);
  const config = path.join(sandbox, 'config');
  const work = path.join(sandbox, 'Meu Estúdio');
  fs.mkdirSync(work);
  if (estudio) write(path.join(work, 'estudio.json'), '{"schemaVersion": 1}\n');
  fs.mkdirSync(path.join(evidence, 'turns'), { recursive: true });
  write(path.join(evidence, 'run.env'), `RUN='${run}'\nEVIDENCE='${evidence}'\nSANDBOX='${sandbox}'\nCONFIG='${config}'\nWORK='${work}'\n`);
  write(path.join(evidence, 'pids'), '');
  write(path.join(evidence, 'plugin-data.txt'), seeded ? 'seeded: from the prepared test folder\n' : "fresh: --fresh; the first session's Preparação fills an empty plugin data folder\n");
  write(path.join(config, '.verify-estudio-sandbox'), `${run}\n`);
  write(path.join(config, 'settings.json'), '{"enabledPlugins": {"estudio@studio": true}}\n');
  write(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { 'estudio@studio': [{ installPath: plugin }] } }));
  fs.mkdirSync(path.join(config, 'plugins', 'data'), { recursive: true });
  if (machine) fs.symlinkSync(machine.data, path.join(config, 'plugins', 'data', 'estudio-studio'));
  for (const opener of ['explorer.exe', 'wslview', 'xdg-open']) stub(path.join(sandbox, 'bin', opener), 'exit 0');

  const bin = path.join(sandbox, 'harness bin');
  stub(path.join(bin, 'with-claude-token'), 'exec "$@"');
  stub(path.join(bin, 'claude'), claude);

  const runHelper = (...args) => spawnSync('bash', [helper, ...args], { encoding: 'utf8', env: { ...cleanEnv, ...env, PATH: `${bin}${path.delimiter}${process.env.PATH}` } });
  return {
    evidence,
    sandbox,
    helper: runHelper,
    doctor: () => runHelper('doctor', run),
    turn: (...options) => runHelper('turn', run, ...options),
    stream: (inbox, ...options) => runHelper('stream', run, inbox, ...options),
    calls: (...options) => runHelper('calls', run, ...options),
    runs: (...options) => runHelper('runs', ...options),
  };
}

import fs from 'node:fs';

export const onWsl = () => /microsoft/i.test(fs.existsSync('/proc/version') ? fs.readFileSync('/proc/version', 'utf8') : '');

const REMOTE_SHELL_VARIABLES = ['SSH_CONNECTION', 'SSH_CLIENT', 'SSH_TTY'];
const SCREEN_VARIABLES = ['DISPLAY', 'WAYLAND_DISPLAY'];

export function browserReach({ env = process.env, platform = process.platform, wsl = onWsl() } = {}) {
  if (env.CLAUDE_CODE_REMOTE === 'true') return { reachable: false, reason: 'cloud-session' };
  if (REMOTE_SHELL_VARIABLES.some((name) => env[name])) return { reachable: false, reason: 'remote-shell' };
  if (platform === 'linux' && !wsl && !SCREEN_VARIABLES.some((name) => env[name])) return { reachable: false, reason: 'no-screen' };
  return { reachable: true, reason: null };
}

export function openerOf(target, { platform = process.platform, wsl = onWsl() } = {}) {
  if (platform === 'darwin') return { programa: 'open', argumentos: [target] };
  if (platform === 'win32') return { programa: 'explorer', argumentos: [target] };
  return { programa: wsl ? 'explorer.exe' : 'xdg-open', argumentos: [target] };
}

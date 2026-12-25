import fs from 'node:fs';

export const onWsl = () => /microsoft/i.test(fs.existsSync('/proc/version') ? fs.readFileSync('/proc/version', 'utf8') : '');

const WSL_SHARE = /^[\\/]{2}(wsl\.localhost|wsl\$)[\\/]/i;
const WINDOWS_DRIVE_IN_WSL = /^\/mnt\/[a-z](\/|$)/i;

// Whether `folder` is inside WSL's own virtual disk: the space freed there stays inside that disk's
// file, and the Windows drive shows it only after someone compacts it.
export const insideWslDisk = (folder, { wsl = onWsl() } = {}) => WSL_SHARE.test(folder) || (wsl && !WINDOWS_DRIVE_IN_WSL.test(folder));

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

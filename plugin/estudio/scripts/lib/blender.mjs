// Finds the Blender she installed and runs it with no window. The studio never installs it: a
// computer without Blender only loses the `animacao` shots, which the Plano then does not use.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { freeRamMbOf } from './hardware.mjs';
import { onWsl } from './navegador.mjs';

const MINIMUM_VERSION = [4, 2];
const CHECK_TIMEOUT_MS = 60_000;
const UNINSTALL_KEYS = [
  'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  'HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
];
const WINDOWS_REG_ON_WSL = '/mnt/c/Windows/System32/reg.exe';
const POWERSHELL_ON_WSL = '/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe';
const WINDOWS_FREE_KB_QUERY = '(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory';
const MAC_BLENDER = '/Applications/Blender.app/Contents/MacOS/Blender';
const WINDOWS_PROGRAM = /\.exe$/i;

const answerOf = (program, args) => spawnSync(program, args, { encoding: 'utf8', timeout: CHECK_TIMEOUT_MS, windowsHide: true });
const converted = (flag, file) => {
  const { status, stdout } = answerOf('wslpath', [flag, file]);
  return status === 0 ? stdout.trim() : null;
};

export const installFoldersIn = (registryText) => [...registryText.matchAll(/^\s*InstallLocation\s+REG_SZ\s+(.+?)\s*$/gm)].map(([, folder]) => folder);

function installedOnWindows(reg) {
  const folders = UNINSTALL_KEYS.flatMap((key) => installFoldersIn(answerOf(reg, ['query', key, '/s', '/f', 'Blender', '/d']).stdout ?? ''));
  return folders.map((folder) => path.win32.join(folder, 'blender.exe'));
}

// In WSL the Blender of Windows comes first: it draws on the graphics card with Windows' own driver.
function* candidates({ platform, wsl }) {
  if (wsl && fs.existsSync(WINDOWS_REG_ON_WSL)) yield* installedOnWindows(WINDOWS_REG_ON_WSL).map((file) => converted('-u', file)).filter(Boolean);
  yield 'blender';
  if (platform === 'win32') yield* installedOnWindows('reg');
  if (platform === 'darwin') yield MAC_BLENDER;
}

const versionOf = (program) => {
  const { status, stdout } = answerOf(program, ['--version']);
  return status === 0 ? /^Blender (\d+(?:\.\d+)+)/m.exec(stdout)?.[1] ?? null : null;
};

const isRecent = (version) => {
  const [major, minor] = version.split('.').map(Number);
  return major > MINIMUM_VERSION[0] || (major === MINIMUM_VERSION[0] && minor >= MINIMUM_VERSION[1]);
};

// `ESTUDIO_BLENDER` names the program when it is somewhere the studio does not look.
export function findBlender({ env = process.env, platform = process.platform, wsl = onWsl() } = {}) {
  let old = null;
  for (const program of env.ESTUDIO_BLENDER ? [env.ESTUDIO_BLENDER] : candidates({ platform, wsl })) {
    const versao = versionOf(program);
    if (versao && isRecent(versao)) return { programa: program, versao };
    old ??= versao;
  }
  const minima = MINIMUM_VERSION.join('.');
  return old
    ? { reason: 'old-blender', versao: old, minima, message: `Blender ${old} is too old for the local animations: they need ${minima} or newer` }
    : { reason: 'no-blender', minima, message: `Blender was not found on this computer: she installs it (blender.org, free, ${minima} or newer), or the shot becomes another kind` };
}

const isWindowsBlenderOnWsl = ({ programa }, platform) => platform === 'linux' && WINDOWS_PROGRAM.test(programa);

// The path as Blender reads it, or null when it has none: from WSL, the Windows Blender needs the Windows
// name of a file. Only the folder is converted, because `wslpath` may refuse a file not written yet.
export function pathForBlender(blender, file, { platform = process.platform } = {}) {
  if (!isWindowsBlenderOnWsl(blender, platform)) return file;
  const folder = converted('-w', path.dirname(file));
  return folder && path.win32.isAbsolute(folder) ? path.win32.join(folder, path.basename(file)) : null;
}

// The memory Blender will draw from, in MB: that of Windows when the studio runs in WSL and Blender does
// not. Null when the computer does not say.
export function freeRamForBlender(blender, { env = process.env, platform = process.platform } = {}) {
  if (env.ESTUDIO_FREE_RAM_MB !== undefined || !isWindowsBlenderOnWsl(blender, platform)) return freeRamMbOf(env);
  const freeKb = Number.parseInt(answerOf(POWERSHELL_ON_WSL, ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_FREE_KB_QUERY]).stdout ?? '', 10);
  return Number.isNaN(freeKb) ? null : Math.floor(freeKb / 1024);
}

export function animacaoLocal() {
  const { programa, versao, ...refusal } = findBlender();
  return programa ? { disponivel: true, programa, versao } : { disponivel: false, ...refusal, ...(versao && { versao }) };
}

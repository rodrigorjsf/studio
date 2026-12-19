import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const FILE_NAME = 'google-authorization';
const POWERSHELL_TIMEOUT_MS = 30000;

const isWindows = () => process.platform === 'win32';
const trimmed = (value) => (value ?? '').trim();

export function storeFolder(environment) {
  const override = trimmed(environment.ESTUDIO_GOOGLE_AUTH_DIR);
  if (override) return override;
  if (isWindows()) return path.join(trimmed(environment.USERPROFILE) || os.homedir(), '.estudio');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'estudio');
  return path.join(trimmed(environment.XDG_CONFIG_HOME) || path.join(os.homedir(), '.config'), 'estudio');
}

const storeFile = (environment) => path.join(storeFolder(environment), `${FILE_NAME}${isWindows() ? '.dpapi' : '.json'}`);

function powershell(script, input, environment) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
      env: environment, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
    });
    let stdout = '';
    const timer = setTimeout(() => child.kill(), POWERSHELL_TIMEOUT_MS);
    child.stdout.on('data', (part) => { stdout += part; });
    child.once('error', () => {
      clearTimeout(timer);
      reject(new Error('powershell.exe did not start'));
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout.trim());
      else reject(new Error(`powershell.exe exited ${code}`));
    });
    child.stdin.end(input);
  });
}

const SEAL = [
  'Add-Type -AssemblyName System.Security',
  '$text = [Console]::In.ReadToEnd()',
  '$bytes = [Text.Encoding]::UTF8.GetBytes($text)',
  "$sealed = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, 'CurrentUser')",
  '[Convert]::ToBase64String($sealed)',
].join('\n');

const OPEN = [
  'Add-Type -AssemblyName System.Security',
  '$sealed = [Convert]::FromBase64String(([Console]::In.ReadToEnd()).Trim())',
  "$bytes = [Security.Cryptography.ProtectedData]::Unprotect($sealed, $null, 'CurrentUser')",
  '[Console]::Out.Write([Text.Encoding]::UTF8.GetString($bytes))',
].join('\n');

export async function saveAuthorization(record, environment) {
  const folder = storeFolder(environment);
  const file = storeFile(environment);
  const text = JSON.stringify(record);
  const content = isWindows() ? await powershell(SEAL, text, environment) : text;
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  if (!isWindows()) fs.chmodSync(folder, 0o700);
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, content, { mode: 0o600 });
  if (!isWindows()) fs.chmodSync(temporary, 0o600);
  fs.renameSync(temporary, file);
}

export async function loadAuthorization(environment) {
  const file = storeFile(environment);
  if (!fs.existsSync(file)) return null;
  try {
    const raw = fs.readFileSync(file, 'utf8');
    return JSON.parse(isWindows() ? await powershell(OPEN, raw, environment) : raw);
  } catch {
    return null;
  }
}

export function forgetAuthorization(environment) {
  fs.rmSync(storeFile(environment), { force: true });
}

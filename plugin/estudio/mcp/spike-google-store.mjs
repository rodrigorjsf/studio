// SPIKE #227 — throwaway, never merged. Where the Google authorization (the refresh token) is kept:
// a dedicated file outside the Estúdio and ${CLAUDE_PLUGIN_DATA}. On Windows it is encrypted with
// DPAPI (CurrentUser) through powershell.exe, the token on stdin and never on the command line;
// elsewhere it is a 0600 file in a 0700 folder. ESTUDIO_GOOGLE_AUTH_DIR overrides the folder only
// for the isolated spike.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_NAME = 'google-authorization';
const POWERSHELL_TIMEOUT_MS = 30000;

const isWindows = () => process.platform === 'win32';

export function storeFolder(environment) {
  const override = (environment.ESTUDIO_GOOGLE_AUTH_DIR ?? '').trim();
  if (override) return override;
  if (isWindows()) return path.join(environment.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'estudio');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'estudio');
  const xdg = (environment.XDG_CONFIG_HOME ?? '').trim();
  return path.join(xdg || path.join(os.homedir(), '.config'), 'estudio');
}

export const storeFile = (environment, name = DEFAULT_NAME) => path.join(storeFolder(environment), `${name}${isWindows() ? '.dpapi' : '.json'}`);
export const storeKind = () => (isWindows() ? 'dpapi-file' : 'mode-0600-file');

// Runs a PowerShell script given as -EncodedCommand (no quoting of the script on the command
// line), feeding `input` on stdin and returning stdout. The secret travels only through the pipes.
function powershell(script, input, environment) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
      env: environment, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill(), POWERSHELL_TIMEOUT_MS);
    child.stdout.on('data', (part) => { stdout += part; });
    child.stderr.on('data', (part) => { stderr += part; });
    child.once('error', (error) => { clearTimeout(timer); reject(new Error(`powershell.exe did not start: ${error.message}`)); });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout.trim());
      else reject(new Error(`powershell.exe exited ${code}: ${stderr.trim().slice(0, 300)}`));
    });
    child.stdin.end(input);
  });
}

const PROTECT = [
  'Add-Type -AssemblyName System.Security',
  '$text = [Console]::In.ReadToEnd()',
  '$bytes = [Text.Encoding]::UTF8.GetBytes($text)',
  "$sealed = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, 'CurrentUser')",
  '[Convert]::ToBase64String($sealed)',
].join('\n');

const UNPROTECT = [
  'Add-Type -AssemblyName System.Security',
  '$sealed = [Convert]::FromBase64String(([Console]::In.ReadToEnd()).Trim())',
  "$bytes = [Security.Cryptography.ProtectedData]::Unprotect($sealed, $null, 'CurrentUser')",
  '[Console]::Out.Write([Text.Encoding]::UTF8.GetString($bytes))',
].join('\n');

export async function saveAuthorization(record, environment, name = DEFAULT_NAME) {
  const folder = storeFolder(environment);
  const file = storeFile(environment, name);
  const text = JSON.stringify(record);
  if (isWindows()) {
    fs.mkdirSync(folder, { recursive: true });
    const sealed = await powershell(PROTECT, text, environment);
    fs.writeFileSync(file, sealed, 'utf8');
    return file;
  }
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  fs.chmodSync(folder, 0o700);
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, text, { mode: 0o600 });
  fs.chmodSync(temporary, 0o600);
  fs.renameSync(temporary, file);
  return file;
}

export async function loadAuthorization(environment, name = DEFAULT_NAME) {
  const file = storeFile(environment, name);
  if (!fs.existsSync(file)) return null;
  const raw = fs.readFileSync(file, 'utf8');
  const text = isWindows() ? await powershell(UNPROTECT, raw, environment) : raw;
  return JSON.parse(text);
}

export function forgetAuthorization(environment, name = DEFAULT_NAME) {
  const file = storeFile(environment, name);
  const existed = fs.existsSync(file);
  if (existed) fs.rmSync(file);
  return existed;
}

export function storeFacts(environment) {
  const folder = storeFolder(environment);
  const file = storeFile(environment);
  const facts = { kind: storeKind(), folder, file, exists: fs.existsSync(file) };
  if (facts.exists && !isWindows()) {
    facts.fileMode = (fs.statSync(file).mode & 0o777).toString(8);
    facts.folderMode = (fs.statSync(folder).mode & 0o777).toString(8);
  }
  if (facts.exists && isWindows()) facts.looksEncrypted = !fs.readFileSync(file, 'utf8').includes('refresh');
  return facts;
}

// Exposed for the spike's own round-trip check from WSL through powershell.exe.
export const dpapiRoundTrip = async (text, environment) => powershell(UNPROTECT, await powershell(PROTECT, text, environment), environment);

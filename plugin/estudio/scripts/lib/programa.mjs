import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const COMPUTER_CHECK_CACHE = path.join('cache', 'computer-check.txt');
const SPAWN_ERRORS_OF_A_BROKEN_TOOL = new Set(['ENOENT', 'EACCES', 'ENOEXEC', 'EPERM', 'ENOTDIR', 'EISDIR']);
const EXIT_STATUSES_OF_A_BROKEN_TOOL = new Set([126, 127]);

export function forgetComputerCheck(program) {
  if (typeof program !== 'string' || !path.isAbsolute(program)) return;
  for (let folder = path.dirname(program); ; folder = path.dirname(folder)) {
    const cache = path.join(folder, COMPUTER_CHECK_CACHE);
    if (fs.existsSync(cache)) {
      fs.rmSync(cache, { force: true });
      return;
    }
    if (path.dirname(folder) === folder) return;
  }
}

const isBroken = ({ error, status }) => (error ? SPAWN_ERRORS_OF_A_BROKEN_TOOL.has(error.code) : EXIT_STATUSES_OF_A_BROKEN_TOOL.has(status));

export function runTool(program, args, options) {
  const result = spawnSync(program, args, options);
  if (isBroken(result)) forgetComputerCheck(program);
  return result;
}

export function runToolAsync(program, args, {
  encoding, maxBuffer = Infinity, timeout, env, cwd,
} = {}) {
  return new Promise((resolve) => {
    const child = spawn(program, args, {
      env, cwd, stdio: ['ignore', 'pipe', 'pipe'], timeout, killSignal: 'SIGKILL', windowsHide: true,
    });
    const chunks = { stdout: [], stderr: [] };
    let received = 0;
    let overflowed = false;
    const collect = (stream) => (chunk) => {
      chunks[stream].push(chunk);
      received += chunk.length;
      if (received > maxBuffer && !overflowed) {
        overflowed = true;
        child.kill('SIGKILL');
      }
    };
    const textOf = (stream) => (encoding ? Buffer.concat(chunks[stream]).toString(encoding) : Buffer.concat(chunks[stream]));
    let answered = false;
    const answer = ({ status, signal, error }) => {
      if (answered) return;
      answered = true;
      const result = {
        status, signal, error, stdout: textOf('stdout'), stderr: textOf('stderr'),
      };
      if (isBroken(result)) forgetComputerCheck(program);
      resolve(result);
    };
    child.stdout.on('data', collect('stdout'));
    child.stderr.on('data', collect('stderr'));
    child.once('error', (error) => answer({ status: null, signal: null, error }));
    child.once('close', (status, signal) => answer({
      status, signal, error: overflowed ? Object.assign(new Error(`${program} ENOBUFS`), { code: 'ENOBUFS' }) : undefined,
    }));
  });
}

export function works(program, flag) {
  if (typeof program !== 'string' || program === '') return false;
  if (spawnSync(program, [flag], { stdio: 'ignore' }).status === 0) return true;
  forgetComputerCheck(program);
  return false;
}

export function outputOf(program, args, { env, timeoutMs } = {}) {
  return new Promise((resolve) => {
    const child = spawn(program, args, {
      env, stdio: ['ignore', 'pipe', 'ignore'], timeout: timeoutMs, killSignal: 'SIGKILL', windowsHide: true,
    });
    const chunks = [];
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.once('error', (error) => {
      if (SPAWN_ERRORS_OF_A_BROKEN_TOOL.has(error.code)) forgetComputerCheck(program);
      resolve({ code: null, stdout: Buffer.concat(chunks) });
    });
    child.once('close', (code) => resolve({ code, stdout: Buffer.concat(chunks) }));
  });
}

export const scaledTimeLimitMs = ({ baseMs, msPerSecond, maxMs }, seconds) => Math.min(maxMs, baseMs + Math.ceil(seconds) * msPerSecond);

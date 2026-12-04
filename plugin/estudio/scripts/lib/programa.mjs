import { spawn, spawnSync } from 'node:child_process';

export const works = (program, flag) => typeof program === 'string' && program !== ''
  && spawnSync(program, [flag], { stdio: 'ignore' }).status === 0;

export function outputOf(program, args, { env, timeoutMs } = {}) {
  return new Promise((resolve) => {
    const child = spawn(program, args, {
      env, stdio: ['ignore', 'pipe', 'ignore'], timeout: timeoutMs, killSignal: 'SIGKILL', windowsHide: true,
    });
    const chunks = [];
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.once('error', () => resolve({ code: null, stdout: Buffer.concat(chunks) }));
    child.once('close', (code) => resolve({ code, stdout: Buffer.concat(chunks) }));
  });
}

export const scaledTimeLimitMs = ({ baseMs, msPerSecond, maxMs }, seconds) => Math.min(maxMs, baseMs + Math.ceil(seconds) * msPerSecond);

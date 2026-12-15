import { spawn } from 'node:child_process';

export function spawnAndCollect(command, args, { cwd, env, onOutput = () => {} }) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env });
    let out = '';
    let err = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      out += chunk;
      onOutput(out);
    });
    child.stderr.setEncoding('utf8').on('data', (chunk) => {
      err += chunk;
    });
    child.once('close', (code) => resolve({ code, out, err, pid: child.pid }));
  });
}

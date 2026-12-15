import { spawn } from 'node:child_process';
import { outputOf } from '../scripts/lib/programa.mjs';
import { Refusal } from './refusal.mjs';
import { withoutKeys } from './services.mjs';

export const notInstalled = (what) => new Refusal('missing', `${what} is not installed yet. The Estúdio preparation installs it: run the installer's voz step (instalar.sh voz, or instalar.ps1 -Step voz) with the plugin data folder, then narrate again.`);

export const couldNotNarrate = (label) => new Refusal('unexpected', `${label} could not make this narration. Run the installer's voz step again, and try once more.`);

export const outputWithoutKeys = (program, args, { environment, timeoutMs }) => outputOf(program, args, { env: withoutKeys(environment), timeoutMs });

export function runKeylessProgram(program, args, input, {
  label, environment, extraEnvironment = {}, timeoutMs, refusalOfExit = () => couldNotNarrate(label),
}) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, {
      env: { ...withoutKeys(environment), ...extraEnvironment },
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const parts = [];
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Refusal('unexpected', `${label} took too long and was stopped. Try again, with a shorter text.`));
    }, timeoutMs);
    child.stdout.on('data', (part) => parts.push(part));
    child.stdin.on('error', () => {});
    child.once('error', () => {
      clearTimeout(timer);
      reject(couldNotNarrate(label));
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(Buffer.concat(parts));
      else reject(refusalOfExit(code));
    });
    child.stdin.end(input);
  });
}

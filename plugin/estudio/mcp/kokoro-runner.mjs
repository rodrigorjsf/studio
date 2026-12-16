import { spawn } from 'node:child_process';
import { couldNotNarrate } from './keyless-program.mjs';
import { Refusal } from './refusal.mjs';
import { withoutKeys } from './services.mjs';

export const STATUS_SPOKEN = 0;
export const STATUS_NOTHING_TO_SAY = 3;
export const STATUS_TOO_MANY_PHONEMES = 4;

const FRAME_HEADER_BYTES = 8;
const STATUS_OFFSET = 0;
const LENGTH_OFFSET = 4;
const CLOSE_GRACE_MS = 3000;

export function startModelRunner(program, args, {
  label, environment, extraEnvironment = {}, timeoutMs,
}) {
  const child = spawn(program, args, {
    env: { ...withoutKeys(environment), ...extraEnvironment },
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  let received = Buffer.alloc(0);
  let waiting = null;
  let finished = false;
  let markExited;
  const exited = new Promise((resolve) => { markExited = resolve; });

  const settle = (outcome) => {
    if (!waiting) return;
    const { resolve, reject, timer } = waiting;
    waiting = null;
    clearTimeout(timer);
    if (outcome instanceof Error) reject(outcome);
    else resolve(outcome);
  };

  const deliverFrame = () => {
    if (received.length < FRAME_HEADER_BYTES) return;
    const frameEnd = FRAME_HEADER_BYTES + received.readUInt32LE(LENGTH_OFFSET);
    if (received.length < frameEnd) return;
    const frame = { status: received.readUInt32LE(STATUS_OFFSET), audio: received.subarray(FRAME_HEADER_BYTES, frameEnd) };
    received = received.subarray(frameEnd);
    settle(frame);
  };

  const markFinished = () => {
    finished = true;
    markExited();
    settle(couldNotNarrate(label));
  };

  child.stdout.on('data', (part) => {
    received = Buffer.concat([received, part]);
    deliverFrame();
  });
  child.stdin.on('error', () => {});
  child.once('error', markFinished);
  child.once('close', markFinished);

  const say = (phonemes) => new Promise((resolve, reject) => {
    if (finished) {
      reject(couldNotNarrate(label));
      return;
    }
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      settle(new Refusal('unexpected', `${label} took too long and was stopped. Try again, with a shorter text.`));
    }, timeoutMs);
    waiting = { resolve, reject, timer };
    child.stdin.write(`${phonemes}\n`);
  });

  const close = async () => {
    if (finished) return;
    child.stdin.end();
    const grace = setTimeout(() => child.kill('SIGKILL'), CLOSE_GRACE_MS);
    await exited;
    clearTimeout(grace);
  };

  return { say, close };
}

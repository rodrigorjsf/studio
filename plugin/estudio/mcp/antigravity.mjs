import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { documentBody } from '../scripts/lib/frontmatter.mjs';
import { PRICE_DATE } from './prices.mjs';
import { isWindows, programOnPath } from './programs.mjs';
import { Refusal } from './refusal.mjs';
import { withoutKeys } from './services.mjs';

export const AGY_MODEL = 'gemini-4-neon-high';
export const AGY_LABEL = 'The Antigravity CLI (agy)';
export const NO_TOOLS = 'no-tools';
export const FILES_AND_WEB = 'files-and-web';
export const INPUTS_FILE = 'inputs.json';
export const AGY_VIDEO_NAME = 'video.mp4';
export const AGY_WATCH_TIME_LIMIT = { baseMs: 120000, msPerSecond: 10000, maxMs: 3600000 };

const MODELS_TIMEOUT_MS = 30000;
const KILL_GRACE_MS = 2000;
const DETAIL_CHARACTERS = 300;
const SIGN_IN = /sign in/i;
const MODE_ARGUMENTS = { [NO_TOOLS]: ['--mode', 'plan'], [FILES_AND_WEB]: [] };
const INPUTS_HEADING = '## This run\'s inputs';
const INPUTS_IN_FILE = `They are too long for this prompt: read the file \`${INPUTS_FILE}\` in your work folder.`;
const MAX_PROMPT_BYTES = { windows: 28000, other: 120000 };

export const agyCost = () => ({
  usd: 0,
  basis: `No API charge: the Antigravity CLI runs ${AGY_MODEL} on her own Antigravity plan and spends its quota, not dollars.`,
  currency: 'USD',
  priceDate: PRICE_DATE,
});

const inputsText = (inputs) => JSON.stringify(inputs, null, 2);

export function promptWithInputs(personaFile, inputs) {
  const rules = documentBody(fs.readFileSync(personaFile, 'utf8')).trim();
  const inline = `${rules}\n\n${INPUTS_HEADING}\n\n${inputsText(inputs)}\n`;
  const limit = isWindows() ? MAX_PROMPT_BYTES.windows : MAX_PROMPT_BYTES.other;
  return Buffer.byteLength(inline) <= limit ? inline : `${rules}\n\n${INPUTS_HEADING}\n\n${INPUTS_IN_FILE}\n`;
}

export function prepareWorkFolder(inputs, { prefix, keptFolder }) {
  try {
    const folder = keptFolder ?? fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    fs.writeFileSync(path.join(folder, INPUTS_FILE), inputsText(inputs));
    return folder;
  } catch {
    throw new Refusal('unwritable', 'The studio could not create the work folder of the run in the temporary folder. Check that it is writable and has room.');
  }
}

export function placeVideoForAgy(videoFile, folder) {
  const copy = path.join(folder, AGY_VIDEO_NAME);
  try {
    fs.linkSync(videoFile, copy);
  } catch {
    fs.copyFileSync(videoFile, copy);
  }
}

const shortened = (text) => text.replace(/\s+/g, ' ').trim().slice(0, DETAIL_CHARACTERS);

function runAgy(binary, args, {
  cwd, environment, timeoutMs, signal,
}) {
  return new Promise((resolve) => {
    const child = spawn(binary, args, {
      cwd,
      env: withoutKeys(environment),
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: !isWindows(),
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let aborted = false;
    const stop = (signalName) => {
      try {
        if (isWindows()) child.kill(signalName);
        else process.kill(-child.pid, signalName);
      } catch {
        child.kill(signalName);
      }
    };
    const stopWithGrace = () => {
      stop('SIGTERM');
      setTimeout(() => stop('SIGKILL'), KILL_GRACE_MS).unref();
    };
    const timer = timeoutMs === undefined ? undefined : setTimeout(() => {
      timedOut = true;
      stopWithGrace();
    }, timeoutMs);
    const abort = () => {
      aborted = true;
      stopWithGrace();
    };
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
    child.stdout.on('data', (part) => { stdout += part; });
    child.stderr.on('data', (part) => { stderr += part; });
    child.once('error', (error) => {
      clearTimeout(timer);
      resolve({
        code: null, stdout, stderr: error.message, timedOut, aborted,
      });
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      resolve({
        code, stdout, stderr, timedOut, aborted,
      });
    });
  });
}

export async function agyReadiness(environment) {
  const binary = programOnPath('agy', environment);
  if (!binary) return { ready: false, reason: 'absent', message: `${AGY_LABEL} is not installed on this computer.` };
  const { code, stdout, stderr, timedOut } = await runAgy(binary, ['models'], { cwd: os.tmpdir(), environment, timeoutMs: MODELS_TIMEOUT_MS });
  if (SIGN_IN.test(`${stdout}\n${stderr}`)) return { ready: false, reason: 'not-signed-in', message: `${AGY_LABEL} is installed but not signed in.` };
  if (code !== 0 || timedOut) return { ready: false, reason: 'unavailable', message: `${AGY_LABEL} did not list its models${timedOut ? ' in time' : ''}: ${shortened(stderr || stdout)}` };
  const listsModel = stdout.split('\n').some((line) => line.trim().split(/\s+/)[0] === AGY_MODEL);
  if (!listsModel) return { ready: false, reason: 'no-gemini-model', message: `${AGY_LABEL} does not offer ${AGY_MODEL} on her plan.` };
  return { ready: true, binary };
}

function answerOf(stdout) {
  try {
    return JSON.parse(stdout);
  } catch {
    return null;
  }
}

export const refusedToolsNote = (deniedTools) => (deniedTools.length ? ` (it was refused the tools ${deniedTools.join(', ')})` : '');

export async function runAgyTask({
  binary, prompt, schema, folder, tools, timeLimitMs, environment, signal,
}) {
  const modeArguments = MODE_ARGUMENTS[tools];
  if (!modeArguments) throw new TypeError(`The agy tool policy must be ${NO_TOOLS} or ${FILES_AND_WEB}.`);
  const limited = timeLimitMs !== undefined;
  const args = [
    '-p', prompt,
    '--json-schema', JSON.stringify(schema),
    '--output-format', 'json',
    ...modeArguments,
    '--model', AGY_MODEL,
    ...(limited ? ['--print-timeout', `${Math.ceil(timeLimitMs / 1000)}s`] : []),
  ];
  const run = await runAgy(binary, args, {
    cwd: folder, environment, timeoutMs: limited ? timeLimitMs + KILL_GRACE_MS : undefined, signal,
  });
  if (run.aborted) return { reason: 'stopped', message: `${AGY_LABEL} was stopped before it finished.` };
  if (run.timedOut) return { reason: 'timed-out', message: `${AGY_LABEL} had not finished after ${Math.round(timeLimitMs / 1000)} s and was stopped.` };
  const answer = answerOf(run.stdout);
  if (run.code !== 0 || answer?.status !== 'SUCCESS') {
    const status = answer?.status ?? 'none';
    const detail = shortened(run.stderr || run.stdout);
    return {
      reason: 'failed', exitCode: run.code, status, detail, message: `${AGY_LABEL} stopped without an answer (exit ${run.code}, status ${status}): ${detail}`,
    };
  }
  const deniedTools = (answer.denied_actions ?? []).map((action) => action?.display_name ?? action?.action).filter(Boolean);
  const output = answer.structured_output;
  if (typeof output !== 'object' || output === null) {
    return { reason: 'unreadable', deniedTools, message: `${AGY_LABEL} answered without a structured answer the studio can read${refusedToolsNote(deniedTools)}.` };
  }
  return { output, deniedTools };
}

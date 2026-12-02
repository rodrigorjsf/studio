import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PRICE_DATE } from './prices.mjs';
import { withoutKeys } from './services.mjs';

export const AGY_MODEL = 'gemini-4-neon-high';
export const AGY_LABEL = 'The Antigravity CLI (agy)';

const MODELS_TIMEOUT_MS = 30000;
const REVIEW_BASE_MS = 120000;
const REVIEW_MS_PER_VIDEO_SECOND = 10000;
const REVIEW_MAX_MS = 3600000;
const KILL_GRACE_MS = 2000;
const VIDEO_NAME = 'video.mp4';
const DETAIL_CHARACTERS = 300;
const SIGN_IN = /sign in/i;

const windows = () => process.platform === 'win32';

export const agyCost = () => ({
  usd: 0,
  basis: `No API charge: the Antigravity CLI runs ${AGY_MODEL} on her own Antigravity plan and spends its quota, not dollars.`,
  currency: 'USD',
  priceDate: PRICE_DATE,
});

export function agyTimeLimitMs(environment, durationSeconds) {
  const configured = Number(environment.ESTUDIO_AGY_TIMEOUT_MS);
  if (configured > 0) return configured;
  return Math.min(REVIEW_MAX_MS, REVIEW_BASE_MS + Math.ceil(durationSeconds) * REVIEW_MS_PER_VIDEO_SECOND);
}

function agyOnPath(environment) {
  const names = windows() ? ['agy.exe', 'agy'] : ['agy'];
  const folders = (environment.PATH ?? environment.Path ?? '').split(path.delimiter).filter(Boolean);
  for (const folder of folders) {
    for (const name of names) {
      const candidate = path.join(folder, name);
      try {
        if (!fs.statSync(candidate).isFile()) continue;
        if (!windows()) fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      } catch {
        continue;
      }
    }
  }
  return null;
}

const shortened = (text) => text.replace(/\s+/g, ' ').trim().slice(0, DETAIL_CHARACTERS);

function runAgy(binary, args, { cwd, environment, timeoutMs }) {
  return new Promise((resolve) => {
    const child = spawn(binary, args, {
      cwd,
      env: withoutKeys(environment),
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: !windows(),
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const stop = (signal) => {
      try {
        if (windows()) child.kill(signal);
        else process.kill(-child.pid, signal);
      } catch {
        child.kill(signal);
      }
    };
    const timer = setTimeout(() => {
      timedOut = true;
      stop('SIGTERM');
      setTimeout(() => stop('SIGKILL'), KILL_GRACE_MS).unref();
    }, timeoutMs);
    child.stdout.on('data', (part) => { stdout += part; });
    child.stderr.on('data', (part) => { stderr += part; });
    child.once('error', (error) => {
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr: error.message, timedOut });
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}

export async function agyReadiness(environment) {
  const binary = agyOnPath(environment);
  if (!binary) return { ready: false, reason: 'absent', message: `${AGY_LABEL} is not installed on this computer.` };
  const { code, stdout, stderr, timedOut } = await runAgy(binary, ['models'], { cwd: os.tmpdir(), environment, timeoutMs: MODELS_TIMEOUT_MS });
  if (SIGN_IN.test(`${stdout}\n${stderr}`)) return { ready: false, reason: 'not-signed-in', message: `${AGY_LABEL} is installed but not signed in.` };
  if (code !== 0 || timedOut) return { ready: false, reason: 'unavailable', message: `${AGY_LABEL} did not list its models${timedOut ? ' in time' : ''}: ${shortened(stderr || stdout)}` };
  const listsModel = stdout.split('\n').some((line) => line.trim().split(/\s+/)[0] === AGY_MODEL);
  if (!listsModel) return { ready: false, reason: 'no-gemini-model', message: `${AGY_LABEL} does not offer ${AGY_MODEL} on her plan.` };
  return { ready: true, binary };
}

function placeVideo(renderFile, folder) {
  const copy = path.join(folder, VIDEO_NAME);
  try {
    fs.linkSync(renderFile, copy);
  } catch {
    fs.copyFileSync(renderFile, copy);
  }
}

function answerOf(stdout) {
  try {
    return JSON.parse(stdout);
  } catch {
    return null;
  }
}

export async function reviewWithAgy({
  binary, renderFile, prompt, schema, timeoutMs, environment, isOpinion,
}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-agy-'));
  try {
    placeVideo(renderFile, folder);
    const args = [
      '-p', `${prompt}\n\nThe video is the file ${VIDEO_NAME} in this folder: read it with your read_file tool, which loads its frames and its sound, and watch and hear it from start to end. Use no other tool: run no command, and write no file.`,
      '--json-schema', JSON.stringify(schema),
      '--output-format', 'json',
      '--mode', 'plan',
      '--model', AGY_MODEL,
      '--print-timeout', `${Math.ceil(timeoutMs / 1000)}s`,
    ];
    const run = await runAgy(binary, args, { cwd: folder, environment, timeoutMs: timeoutMs + KILL_GRACE_MS });
    if (run.timedOut) return { reason: 'timed-out', message: `${AGY_LABEL} had not finished after ${Math.round(timeoutMs / 1000)} s and was stopped.` };
    const answer = answerOf(run.stdout);
    if (run.code !== 0 || answer?.status !== 'SUCCESS') {
      return { reason: 'failed', message: `${AGY_LABEL} stopped without a review (exit ${run.code}, status ${answer?.status ?? 'none'}): ${shortened(run.stderr || run.stdout)}` };
    }
    const opinion = answer.structured_output;
    if (!isOpinion(opinion)) {
      const denied = (answer.denied_actions ?? []).map((action) => action?.display_name ?? action?.action).filter(Boolean);
      return { reason: 'unreadable', message: `${AGY_LABEL} answered without a verdict the studio can read${denied.length ? ` (it was refused the tools ${denied.join(', ')})` : ''}.` };
    }
    return { opinion };
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

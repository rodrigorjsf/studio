import { execFile, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const MEASURES = ['wallMs', 'cpuMs', 'peakRamMb', 'peakVramMb'];

const RAM_INTERVAL_MS = 150;
const VRAM_INTERVAL_MS = 400;
const OUTPUT_TAIL_BYTES = 256 * 1024;
const BYTES_PER_KIB = 1024;
const KIB_PER_MIB = 1024;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_DAY = 86400;
const MS_PER_SECOND = 1000;
const PERCENT = 100;
const KILL_GRACE_MS = 2000;
const TIMED_OUT_EXIT_CODE = 124;

const WRAPPER = [
  'times_file=$1; count=$2; shift 2',
  'code=0; ran=0',
  'while [ "$ran" -lt "$count" ] && [ "$code" -eq 0 ]; do "$@"; code=$?; ran=$((ran + 1)); done',
  'times > "$times_file"',
  'exit $code',
].join('\n');

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const configured = (name) => Number(execFileSync('getconf', [name], { encoding: 'utf8' }));

let kernelUnits = null;
const kernelUnitsOf = () => {
  kernelUnits ??= { ticksPerSecond: configured('CLK_TCK'), bytesPerPage: configured('PAGESIZE') };
  return kernelUnits;
};

function linuxProcessTable() {
  const { ticksPerSecond, bytesPerPage } = kernelUnitsOf();
  const table = [];
  for (const name of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue;
    let text;
    try {
      text = fs.readFileSync(`/proc/${name}/stat`, 'utf8');
    } catch {
      continue;
    }
    const fields = text.slice(text.lastIndexOf(')') + 2).split(' ');
    table.push({
      pid: Number(name),
      ppid: Number(fields[1]),
      cpuMs: Math.round(((Number(fields[11]) + Number(fields[12])) / ticksPerSecond) * MS_PER_SECOND),
      start: fields[19],
      rssKib: Math.round((Number(fields[21]) * bytesPerPage) / BYTES_PER_KIB),
    });
  }
  return table;
}

export function secondsOfCpuTime(text) {
  const [days, clock] = text.includes('-') ? text.split('-') : [0, text];
  const parts = clock.split(':').map(Number);
  const [seconds, minutes = 0, hours = 0] = parts.reverse();
  return Number(days) * SECONDS_PER_DAY + hours * SECONDS_PER_HOUR + minutes * SECONDS_PER_MINUTE + seconds;
}

async function psProcessTable() {
  const { stdout } = await execFileAsync('ps', ['-A', '-o', 'pid=,ppid=,rss=,time='], { maxBuffer: 16 * 1024 * 1024 });
  return stdout.split('\n').filter((line) => line.trim() !== '').map((line) => {
    const [pid, ppid, rssKib, cpuTime] = line.trim().split(/\s+/);
    return {
      pid: Number(pid), ppid: Number(ppid), rssKib: Number(rssKib), cpuMs: Math.round(secondsOfCpuTime(cpuTime) * MS_PER_SECOND), start: '',
    };
  });
}

export const processTable = async () => (process.platform === 'linux' ? linuxProcessTable() : psProcessTable());

export class TreeTracker {
  constructor(rootPid) {
    this.rootPid = rootPid;
    this.known = new Map();
    this.peakRamKib = 0;
  }

  membersIn(table) {
    const childrenOf = new Map();
    for (const entry of table) {
      if (!childrenOf.has(entry.ppid)) childrenOf.set(entry.ppid, []);
      childrenOf.get(entry.ppid).push(entry.pid);
    }
    const byPid = new Map(table.map((entry) => [entry.pid, entry]));
    const pids = new Set(this.known.keys());
    const pending = [this.rootPid];
    while (pending.length > 0) {
      const pid = pending.pop();
      if (byPid.has(pid)) pids.add(pid);
      pending.push(...(childrenOf.get(pid) ?? []));
    }
    return [...pids].map((pid) => byPid.get(pid)).filter((entry) => entry && this.isSameProcess(entry));
  }

  isSameProcess(entry) {
    const before = this.known.get(entry.pid);
    return !before || before.start === entry.start;
  }

  update(table) {
    let ramKib = 0;
    for (const entry of this.membersIn(table)) {
      const before = this.known.get(entry.pid);
      this.known.set(entry.pid, { start: entry.start, cpuMs: Math.max(before?.cpuMs ?? 0, entry.cpuMs) });
      ramKib += entry.rssKib;
    }
    this.peakRamKib = Math.max(this.peakRamKib, ramKib);
  }

  get cpuMs() {
    return [...this.known.values()].reduce((sum, { cpuMs }) => sum + cpuMs, 0);
  }
}

const signalAll = (pids, signal) => {
  for (const pid of pids) {
    try {
      process.kill(pid, signal);
    } catch {
      continue;
    }
  }
};

const running = new Set();

const livePidsOf = async (tracker) => tracker.membersIn(await processTable()).map(({ pid }) => pid);

async function stopTree(tracker) {
  signalAll(await livePidsOf(tracker), 'SIGTERM');
  await sleep(KILL_GRACE_MS);
  signalAll(await livePidsOf(tracker), 'SIGKILL');
}

export async function stopEverythingMeasured() {
  await Promise.all([...running].map(stopTree));
}

const childTimesSeconds = (line) => [...line.matchAll(/(\d+)m([\d.]+)s/g)]
  .reduce((sum, [, minutes, seconds]) => sum + Number(minutes) * SECONDS_PER_MINUTE + Number(seconds), 0);

export function cpuMsFromTimes(text) {
  const lines = text.trim().split('\n');
  if (lines.length < 2) return null;
  return Math.round(childTimesSeconds(lines[1]) * MS_PER_SECOND);
}

export async function nvidiaUsedMib() {
  try {
    const { stdout } = await execFileAsync('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits', '-i', '0']);
    const used = Number(stdout.trim().split('\n')[0]);
    return Number.isFinite(used) ? used : null;
  } catch {
    return null;
  }
}

export async function nvidiaBusyShare() {
  try {
    const { stdout } = await execFileAsync('nvidia-smi', ['--query-gpu=utilization.gpu', '--format=csv,noheader,nounits', '-i', '0']);
    const percent = Number(stdout.trim().split('\n')[0]);
    return Number.isFinite(percent) ? percent / PERCENT : null;
  } catch {
    return null;
  }
}

const tailOf = (chunks) => Buffer.concat(chunks).subarray(-OUTPUT_TAIL_BYTES).toString('utf8');

function keepTail(chunks, chunk) {
  chunks.push(chunk);
  let size = chunks.reduce((sum, kept) => sum + kept.length, 0);
  while (size - chunks[0].length >= OUTPUT_TAIL_BYTES) size -= chunks.shift().length;
}

async function takeIfPossible(sample) {
  try {
    await sample();
  } catch {
    return;
  }
}

async function pollWhile(running, interval, sample) {
  while (running()) {
    await takeIfPossible(sample);
    await sleep(interval);
  }
}

export async function measureCommand({
  argv, cwd = process.cwd(), env = {}, iterations = 1, gpuProbe = null, timeoutMs = null,
}) {
  const timesFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-bench-times-'));
  const timesFile = path.join(timesFolder, 'times');
  const vramBefore = gpuProbe ? await gpuProbe() : null;
  const stdout = [];
  const stderr = [];
  let peakVramUsed = vramBefore;
  let finished = false;

  const started = process.hrtime.bigint();
  const child = spawn('sh', ['-c', WRAPPER, 'sh', timesFile, String(iterations), ...argv], {
    cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => keepTail(stdout, chunk));
  child.stderr.on('data', (chunk) => keepTail(stderr, chunk));
  const closed = new Promise((resolve) => { child.once('close', (code, signal) => resolve({ code, signal })); });

  const tracker = new TreeTracker(child.pid);
  running.add(tracker);
  let timedOut = false;
  const timer = timeoutMs === null ? null : setTimeout(() => {
    timedOut = true;
    stopTree(tracker);
  }, timeoutMs);
  const measuring = () => !finished;
  const samplers = [pollWhile(measuring, RAM_INTERVAL_MS, async () => { tracker.update(await processTable()); })];
  if (gpuProbe && vramBefore !== null) {
    samplers.push(pollWhile(measuring, VRAM_INTERVAL_MS, async () => {
      const used = await gpuProbe();
      if (used !== null) peakVramUsed = Math.max(peakVramUsed, used);
    }));
  }

  const { code, signal } = await closed;
  const wallMs = Number(process.hrtime.bigint() - started) / 1e6;
  finished = true;
  clearTimeout(timer);
  running.delete(tracker);
  await Promise.all(samplers);

  const waitedCpuMs = cpuMsFromTimes(fs.existsSync(timesFile) ? fs.readFileSync(timesFile, 'utf8') : '');
  fs.rmSync(timesFolder, { recursive: true, force: true });
  return {
    exitCode: timedOut ? TIMED_OUT_EXIT_CODE : code ?? (signal ? 128 : 1),
    signal,
    timedOut,
    wallMs: Math.round(wallMs),
    cpuMs: waitedCpuMs === null ? null : Math.max(waitedCpuMs, tracker.cpuMs),
    peakRamMb: Math.round(tracker.peakRamKib / KIB_PER_MIB),
    peakVramMb: vramBefore === null ? null : Math.max(0, peakVramUsed - vramBefore),
    stdoutTail: tailOf(stdout),
    stderrTail: tailOf(stderr),
  };
}

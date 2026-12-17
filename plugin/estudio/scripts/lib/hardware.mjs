import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';

const BYTES_PER_MB = 1024 * 1024;
const PROBE_TIMEOUT_MS = 10_000;
const NO_CARD = 'none';
const HIDDEN_FROM_CUDA = '-1';
const POWERSHELL_CORES_QUERY = '(Get-CimInstance Win32_Processor | Measure-Object -Property NumberOfCores -Sum).Sum';
const NVIDIA_FREE_VRAM_QUERY = ['--query-gpu=memory.free', '--format=csv,noheader,nounits', '-i', '0'];

export const realHost = {
  platform: process.platform,
  availableParallelism: () => os.availableParallelism(),
  freeMemoryBytes: () => os.freemem(),
  readText(file) {
    try {
      return fs.readFileSync(file, 'utf8');
    } catch {
      return null;
    }
  },
  run(program, args) {
    const result = spawnSync(program, args, { encoding: 'utf8', timeout: PROBE_TIMEOUT_MS, windowsHide: true });
    return result.status === 0 ? result.stdout : null;
  },
};

const wholeNumberOf = (text, { minimum }) => {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  const number = Number(trimmed);
  return trimmed !== '' && Number.isInteger(number) && number >= minimum ? number : null;
};

const megabytesOf = (bytes) => Math.floor(bytes / BYTES_PER_MB);

export const processorsOf = (environment = process.env, host = realHost) => wholeNumberOf(environment.ESTUDIO_PROCESSADORES, { minimum: 1 }) ?? host.availableParallelism();

function linuxPhysicalCores(host) {
  const cores = new Set();
  for (const block of (host.readText('/proc/cpuinfo') ?? '').split('\n\n')) {
    const socket = /^physical id\s*:\s*(\d+)/m.exec(block)?.[1];
    const core = /^core id\s*:\s*(\d+)/m.exec(block)?.[1];
    if (socket !== undefined && core !== undefined) cores.add(`${socket}:${core}`);
  }
  return cores.size > 0 ? cores.size : null;
}

const PHYSICAL_CORES_OF = {
  linux: linuxPhysicalCores,
  darwin: (host) => wholeNumberOf(host.run('sysctl', ['-n', 'hw.physicalcpu']), { minimum: 1 }),
  win32: (host) => wholeNumberOf(host.run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', POWERSHELL_CORES_QUERY]), { minimum: 1 }),
};

export const physicalCoresOf = (environment = process.env, host = realHost) => wholeNumberOf(environment.ESTUDIO_PHYSICAL_CORES, { minimum: 1 }) ?? PHYSICAL_CORES_OF[host.platform]?.(host) ?? null;

export const inferenceThreadsOf = (environment = process.env, host = realHost) => physicalCoresOf(environment, host) ?? processorsOf(environment, host);

function linuxFreeRamMb(host) {
  const availableKb = /^MemAvailable:\s*(\d+)\s*kB/m.exec(host.readText('/proc/meminfo') ?? '')?.[1];
  return availableKb === undefined ? null : Math.floor(Number(availableKb) / 1024);
}

function macFreeRamMb(host) {
  const report = host.run('vm_stat', []) ?? '';
  const pageSize = /page size of (\d+) bytes/.exec(report)?.[1];
  const pagesOf = (label) => Number(new RegExp(`^Pages ${label}:\\s*(\\d+)`, 'm').exec(report)?.[1]);
  const pages = pagesOf('free') + pagesOf('inactive');
  return pageSize === undefined || Number.isNaN(pages) ? null : megabytesOf(pages * Number(pageSize));
}

const FREE_RAM_OF = { linux: linuxFreeRamMb, darwin: macFreeRamMb };

export const freeRamMbOf = (environment = process.env, host = realHost) => wholeNumberOf(environment.ESTUDIO_FREE_RAM_MB, { minimum: 0 })
  ?? FREE_RAM_OF[host.platform]?.(host)
  ?? megabytesOf(host.freeMemoryBytes());

export function freeVramMbOf(environment = process.env, host = realHost) {
  const stated = environment.ESTUDIO_FREE_VRAM_MB;
  if (stated === NO_CARD) return null;
  const statedMb = wholeNumberOf(stated, { minimum: 0 });
  if (statedMb !== null) return statedMb;
  if (host.platform === 'darwin' || environment.CUDA_VISIBLE_DEVICES === HIDDEN_FROM_CUDA) return null;
  return wholeNumberOf(host.run('nvidia-smi', NVIDIA_FREE_VRAM_QUERY)?.split('\n')[0], { minimum: 0 });
}

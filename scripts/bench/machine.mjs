import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';

const BYTES_PER_MIB = 1024 * 1024;

const output = (command, args) => {
  const r = spawnSync(command, args, { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
};

function linuxPhysicalCores() {
  const text = fs.existsSync('/proc/cpuinfo') ? fs.readFileSync('/proc/cpuinfo', 'utf8') : '';
  const cores = new Set();
  for (const block of text.split('\n\n')) {
    const physical = /^physical id\s*:\s*(\d+)/m.exec(block)?.[1];
    const core = /^core id\s*:\s*(\d+)/m.exec(block)?.[1];
    if (physical !== undefined && core !== undefined) cores.add(`${physical}:${core}`);
  }
  return cores.size > 0 ? cores.size : null;
}

function physicalCores() {
  if (process.platform === 'darwin') {
    const reported = Number(output('sysctl', ['-n', 'hw.physicalcpu']));
    return Number.isFinite(reported) && reported > 0 ? reported : null;
  }
  return process.platform === 'linux' ? linuxPhysicalCores() : null;
}

function nvidiaCard() {
  const reported = output('nvidia-smi', ['--query-gpu=name,memory.total,driver_version', '--format=csv,noheader,nounits', '-i', '0']);
  if (!reported) return null;
  const [name, vramMb, driver] = reported.split('\n')[0].split(',').map((part) => part.trim());
  return { name, vramMb: Number(vramMb), driver };
}

const insideWsl = () => process.platform === 'linux' && /microsoft/i.test(fs.readFileSync('/proc/version', 'utf8'));

export function machineProfile() {
  return {
    os: process.platform,
    arch: process.arch,
    kernel: os.release(),
    wsl: insideWsl(),
    node: process.version,
    cpu: { model: os.cpus()[0]?.model ?? null, logical: os.availableParallelism(), physical: physicalCores() },
    ramMb: Math.round(os.totalmem() / BYTES_PER_MIB),
    gpu: nvidiaCard(),
  };
}

export function commitOf(repoRoot) {
  const git = (...args) => execFileSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8' }).trim();
  return { sha: git('rev-parse', 'HEAD'), dirty: git('status', '--porcelain') !== '' };
}

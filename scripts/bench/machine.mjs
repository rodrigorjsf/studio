import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { physicalCoresOf } from '../../plugin/estudio/scripts/lib/hardware.mjs';

const BYTES_PER_MIB = 1024 * 1024;

const output = (command, args) => {
  const r = spawnSync(command, args, { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
};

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
    cpu: { model: os.cpus()[0]?.model ?? null, logical: os.availableParallelism(), physical: physicalCoresOf({}) },
    ramMb: Math.round(os.totalmem() / BYTES_PER_MIB),
    gpu: nvidiaCard(),
  };
}

export function commitOf(repoRoot) {
  const git = (...args) => execFileSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8' }).trim();
  return { sha: git('rev-parse', 'HEAD'), dirty: git('status', '--porcelain') !== '' };
}

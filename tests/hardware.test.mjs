import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import {
  freeRamMbOf, freeVramMbOf, inferenceThreadsOf, physicalCoresOf, processorsOf,
} from '../plugin/estudio/scripts/lib/hardware.mjs';

const BYTES_PER_MB = 1024 * 1024;

function cpuinfoOf({ sockets = 1, cores, threadsPerCore }) {
  const blocks = [];
  let processor = 0;
  for (let thread = 0; thread < threadsPerCore; thread += 1) {
    for (let socket = 0; socket < sockets; socket += 1) {
      for (let core = 0; core < cores; core += 1) {
        blocks.push([
          `processor\t: ${processor}`, 'vendor_id\t: GenuineIntel', 'model name\t: Test CPU',
          `physical id\t: ${socket}`, `siblings\t: ${cores * threadsPerCore}`, `core id\t\t: ${core}`, `cpu cores\t: ${cores}`,
        ].join('\n'));
        processor += 1;
      }
    }
  }
  return `${blocks.join('\n\n')}\n`;
}

const cpuinfoWithoutTopology = (threads) => `${Array.from({ length: threads }, (_, processor) => `processor\t: ${processor}\nBogoMIPS\t: 48.00`).join('\n\n')}\n`;

const meminfoOf = (availableKb) => `MemTotal:        8133388 kB\nMemFree:         3275192 kB\nMemAvailable:    ${availableKb} kB\nBuffers:          112120 kB\n`;

const vmStatOf = ({ pageSize, free, inactive }) => [
  `Mach Virtual Memory Statistics: (page size of ${pageSize} bytes)`,
  `Pages free:                               ${free}.`,
  'Pages active:                            209163.',
  `Pages inactive:                          ${inactive}.`,
  'Pages speculative:                         5110.',
  'Pages throttled:                              0.',
  'Pages wired down:                         86100.',
  'Pages purgeable:                           1200.',
  '"Translation faults":                  33111222.',
].join('\n');

function computer({
  platform, files = {}, programs = {}, freeBytes = 3 * 1024 * BYTES_PER_MB, parallelism = 8,
}) {
  const runs = [];
  return {
    runs,
    host: {
      platform,
      availableParallelism: () => parallelism,
      freeMemoryBytes: () => freeBytes,
      readText: (file) => files[file] ?? null,
      run(program, args) {
        runs.push(program);
        return programs[program]?.(args) ?? null;
      },
    },
  };
}

const NO_OVERRIDES = {};

test('this computer answers its processors, physical cores, free RAM and free VRAM', () => {
  const processors = processorsOf(NO_OVERRIDES);
  const physical = physicalCoresOf(NO_OVERRIDES);
  const freeRam = freeRamMbOf(NO_OVERRIDES);
  const freeVram = freeVramMbOf(NO_OVERRIDES);

  assert.ok(Number.isInteger(processors) && processors >= 1, `processors ${processors}`);
  assert.ok(physical === null || (Number.isInteger(physical) && physical >= 1 && physical <= processors), `physical cores ${physical}`);
  assert.ok(Number.isInteger(freeRam) && freeRam > 0 && freeRam * BYTES_PER_MB <= os.totalmem(), `free RAM ${freeRam}`);
  assert.ok(freeVram === null || (Number.isInteger(freeVram) && freeVram >= 0), `free VRAM ${freeVram}`);
});

test('a test states each measure through its environment variable, and the stated value wins over the computer', () => {
  const stated = {
    ESTUDIO_PROCESSADORES: '32', ESTUDIO_PHYSICAL_CORES: '16', ESTUDIO_FREE_RAM_MB: '1500', ESTUDIO_FREE_VRAM_MB: '7000',
  };

  assert.equal(processorsOf(stated), 32);
  assert.equal(physicalCoresOf(stated), 16);
  assert.equal(freeRamMbOf(stated), 1500);
  assert.equal(freeVramMbOf(stated), 7000);
});

test('a test can state a computer with no NVIDIA card, and a card with nothing free is not the same', () => {
  assert.equal(freeVramMbOf({ ESTUDIO_FREE_VRAM_MB: 'none' }), null);
  assert.equal(freeVramMbOf({ ESTUDIO_FREE_VRAM_MB: '0' }), 0);
});

test('a stated value that is not a count is ignored and the computer is measured instead', () => {
  for (const bad of ['', '0', '-3', '2.5', 'many']) {
    assert.equal(processorsOf({ ESTUDIO_PROCESSADORES: bad }), processorsOf(NO_OVERRIDES), `processors ${JSON.stringify(bad)}`);
  }
  for (const bad of ['', '-3', '2.5', 'many']) {
    assert.equal(freeRamMbOf({ ESTUDIO_FREE_RAM_MB: bad }) > 0, true, `free RAM ${JSON.stringify(bad)}`);
    assert.notEqual(freeRamMbOf({ ESTUDIO_FREE_RAM_MB: bad }), Number(bad));
  }
});

test('on Linux the physical cores are the distinct cores of /proc/cpuinfo, not its threads', () => {
  const cases = [
    { cores: 6, threadsPerCore: 2, physical: 6 },
    { cores: 4, threadsPerCore: 1, physical: 4 },
    { sockets: 2, cores: 8, threadsPerCore: 2, physical: 16 },
  ];
  for (const { physical, ...shape } of cases) {
    const { host } = computer({ platform: 'linux', files: { '/proc/cpuinfo': cpuinfoOf(shape) } });
    assert.equal(physicalCoresOf(NO_OVERRIDES, host), physical, JSON.stringify(shape));
  }
});

test('on Linux a /proc/cpuinfo that names no cores leaves the physical cores unknown', () => {
  const { host } = computer({ platform: 'linux', files: { '/proc/cpuinfo': cpuinfoWithoutTopology(8) } });
  assert.equal(physicalCoresOf(NO_OVERRIDES, host), null);
  assert.equal(physicalCoresOf(NO_OVERRIDES, computer({ platform: 'linux' }).host), null);
});

test('on Linux the free RAM is what /proc/meminfo calls available, in whole megabytes rounded down', () => {
  const { host } = computer({ platform: 'linux', files: { '/proc/meminfo': meminfoOf(5703592) } });
  assert.equal(freeRamMbOf(NO_OVERRIDES, host), 5569);
});

test('on Linux without /proc/meminfo the free RAM is what the operating system reports free', () => {
  const { host } = computer({ platform: 'linux', freeBytes: 2048 * BYTES_PER_MB });
  assert.equal(freeRamMbOf(NO_OVERRIDES, host), 2048);
});

test('on macOS the physical cores come from sysctl', () => {
  const { host, runs } = computer({ platform: 'darwin', programs: { sysctl: (args) => (args.join(' ') === '-n hw.physicalcpu' ? '8\n' : null) } });
  assert.equal(physicalCoresOf(NO_OVERRIDES, host), 8);
  assert.deepEqual(runs, ['sysctl']);
});

test('on macOS the free RAM is the free and inactive pages of vm_stat at its own page size', () => {
  const { host } = computer({ platform: 'darwin', programs: { vm_stat: () => vmStatOf({ pageSize: 16384, free: 32018, inactive: 200411 }) } });
  assert.equal(freeRamMbOf(NO_OVERRIDES, host), 3631);
});

test('on macOS a vm_stat that answers nothing leaves the operating system\'s free memory', () => {
  const { host } = computer({ platform: 'darwin', freeBytes: 1024 * BYTES_PER_MB });
  assert.equal(freeRamMbOf(NO_OVERRIDES, host), 1024);
});

test('on macOS there is no NVIDIA card and nothing is run to look for one', () => {
  const { host, runs } = computer({ platform: 'darwin', programs: { 'nvidia-smi': () => '8000\n' } });
  assert.equal(freeVramMbOf(NO_OVERRIDES, host), null);
  assert.deepEqual(runs, []);
});

test('on Windows the physical cores are the sum of the cores of every processor PowerShell lists', () => {
  const asked = [];
  const { host } = computer({
    platform: 'win32',
    programs: { 'powershell.exe': (args) => { asked.push(args.join(' ')); return '8\r\n'; } },
  });
  assert.equal(physicalCoresOf(NO_OVERRIDES, host), 8);
  assert.match(asked[0], /Win32_Processor/);
  assert.match(asked[0], /NumberOfCores/);
});

test('on Windows a PowerShell that answers nothing leaves the physical cores unknown', () => {
  assert.equal(physicalCoresOf(NO_OVERRIDES, computer({ platform: 'win32' }).host), null);
});

test('on Windows the free RAM is what the operating system reports available', () => {
  const { host } = computer({ platform: 'win32', freeBytes: 6144 * BYTES_PER_MB + 1000 });
  assert.equal(freeRamMbOf(NO_OVERRIDES, host), 6144);
});

for (const platform of ['linux', 'win32']) {
  test(`on ${platform} the free VRAM is the first line nvidia-smi answers for the first card`, () => {
    const queried = [];
    const { host } = computer({
      platform,
      programs: { 'nvidia-smi': (args) => { queried.push(args.join(' ')); return '11041\n3000\n'; } },
    });
    assert.equal(freeVramMbOf(NO_OVERRIDES, host), 11041);
    assert.match(queried[0], /--query-gpu=memory\.free/);
    assert.match(queried[0], /nounits/);
  });

  test(`on ${platform} without a working nvidia-smi there is no card`, () => {
    const { host } = computer({ platform });
    assert.equal(freeVramMbOf(NO_OVERRIDES, host), null);
    const { host: garbled } = computer({ platform, programs: { 'nvidia-smi': () => 'No devices were found\n' } });
    assert.equal(freeVramMbOf(NO_OVERRIDES, garbled), null);
  });

  test(`on ${platform} a computer that hides its cards from CUDA has no card for the studio`, () => {
    const { host, runs } = computer({ platform, programs: { 'nvidia-smi': () => '11041\n' } });
    assert.equal(freeVramMbOf({ CUDA_VISIBLE_DEVICES: '-1' }, host), null);
    assert.deepEqual(runs, []);
  });
}

test('the processors are what the computer lets this program run on, unless a test states them', () => {
  const { host } = computer({ platform: 'linux', parallelism: 12 });
  assert.equal(processorsOf(NO_OVERRIDES, host), 12);
  assert.equal(processorsOf({ ESTUDIO_PROCESSADORES: '4' }, host), 4);
});

test('the speech model runs one thread for each physical core, not for each hyperthread', () => {
  const { host } = computer({ platform: 'linux', parallelism: 12, files: { '/proc/cpuinfo': cpuinfoOf({ cores: 6, threadsPerCore: 2 }) } });

  assert.equal(inferenceThreadsOf(NO_OVERRIDES, host), 6);
  assert.equal(inferenceThreadsOf({ ESTUDIO_PROCESSADORES: '32' }, host), 6);
  assert.equal(inferenceThreadsOf({ ESTUDIO_PHYSICAL_CORES: '3', ESTUDIO_PROCESSADORES: '32' }, host), 3);
});

test('the speech model falls back to the logical processors when the physical cores are unknown', () => {
  const { host } = computer({ platform: 'linux', parallelism: 8, files: { '/proc/cpuinfo': cpuinfoWithoutTopology(8) } });

  assert.equal(inferenceThreadsOf(NO_OVERRIDES, host), 8);
  assert.equal(inferenceThreadsOf({ ESTUDIO_PROCESSADORES: '5' }, host), 5);
});

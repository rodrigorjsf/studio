import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { runTool } from './programa.mjs';

const NVENC = { codificador: 'h264_nvenc', args: ['-c:v', 'h264_nvenc', '-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', '-cq', '19', '-b:v', '0'] };
const X264 = { codificador: 'libx264', args: ['-c:v', 'libx264', '-preset', 'medium', '-crf', '18'] };
const NVENC_CAPPED = ['-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', '-cq', '32', '-b:v', '0'];
const X264_CAPPED = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30'];
const PROBE_TIMEOUT_MS = 30_000;
const chosenByFfmpeg = new Map();

function listsNvenc(ffmpeg) {
  const listing = runTool(ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8' });
  return listing.status === 0 && /\bh264_nvenc\b/.test(listing.stdout);
}

function opensNvidiaDevice(ffmpeg) {
  const probe = runTool(ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=256x256:r=30:d=0.1',
    '-frames:v', '1', '-c:v', 'h264_nvenc', '-f', 'null', '-',
  ], { encoding: 'utf8', timeout: PROBE_TIMEOUT_MS });
  return probe.status === 0;
}

export function h264Encoder(ffmpeg) {
  if (!chosenByFfmpeg.has(ffmpeg)) {
    chosenByFfmpeg.set(ffmpeg, listsNvenc(ffmpeg) && opensNvidiaDevice(ffmpeg) ? NVENC : X264);
  }
  return chosenByFfmpeg.get(ffmpeg);
}

export const h264Attempts = (ffmpeg) => (h264Encoder(ffmpeg) === NVENC ? [NVENC, X264] : [X264]);

export const h264CappedArgs = ({ codificador }, { ceiling, buffer }) => [
  ...(codificador === NVENC.codificador ? NVENC_CAPPED : X264_CAPPED),
  '-maxrate', ceiling, '-bufsize', buffer,
];

// A black 256×256 PNG: Remotion's own ffmpeg decodes only the pictures Remotion feeds it (no
// test sources, no raw video), so the probe hands it one.
const PROBE_SIDE = 256;
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes) => (bytes.reduce((c, b) => crcTable[(c ^ b) & 0xff] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function blackPng(side) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(side, 0);
  header.writeUInt32BE(side, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc(side * (1 + side * 3));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header), pngChunk('IDAT', zlib.deflateSync(rows)), pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const acceleration = (aceleracao, codificador, extra = {}) => ({
  aceleracao, flag: `--hardware-acceleration=${aceleracao}`, codificador, ...extra,
});

const firstLine = (text) => text.trim().split('\n')[0]?.slice(0, 300) ?? '';

// Remotion's own ffmpeg and the folder of the libraries it loads, resolved the way Remotion's
// command line resolves them, from the Estúdio's @remotion/renderer; null without it.
function remotionFfmpeg(estudio) {
  if (!fs.existsSync(path.join(estudio, 'node_modules', '@remotion', 'renderer'))) return null;
  let renderer;
  try {
    renderer = createRequire(path.join(estudio, 'package.json'))('@remotion/renderer');
  } catch {
    return null;
  }
  const executable = (type) => renderer.RenderInternals.getExecutablePath({ type, indent: false, logLevel: 'error', binariesDirectory: null });
  const ffmpeg = executable('ffmpeg');
  renderer.RenderInternals.makeFileExecutableIfItIsNot?.(ffmpeg);
  const lib = path.dirname(executable('compositor'));
  const libraries = process.platform === 'darwin' ? { DYLD_LIBRARY_PATH: lib }
    : process.platform === 'win32' ? { PATH: `${lib};${process.env.PATH ?? ''}` }
      : { LD_LIBRARY_PATH: [lib, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') };
  return { ffmpeg, env: { ...process.env, ...libraries } };
}

// The `--hardware-acceleration` a Remotion render takes on this computer. Remotion picks
// h264_nvenc on Linux and Windows whenever its ffmpeg lists the encoder, and every build lists
// it, so on a computer without an NVIDIA card `if-possible` makes the render fail. Its own ffmpeg
// is asked to open the card first, spawned directly so a stuck driver is killed at the timeout
// and a crash is never read as success; a Mac encodes through VideoToolbox, which it always has.
// Every `disable` answer carries a `motivo`, and `detalhe` when ffmpeg said why.
export function remotionAcceleration(estudio, { platform = process.platform, timeoutMs = PROBE_TIMEOUT_MS } = {}) {
  if (platform === 'darwin') return acceleration('if-possible', 'h264_videotoolbox');
  const remotion = remotionFfmpeg(estudio);
  if (remotion === null) return acceleration('disable', 'libx264', { motivo: 'no-remotion' });
  const probe = spawnSync(remotion.ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png', '-i', '-',
    '-frames:v', '1', '-c:v', 'h264_nvenc', '-f', 'null', '-',
  ], {
    cwd: estudio, env: remotion.env, input: blackPng(PROBE_SIDE), timeout: timeoutMs, killSignal: 'SIGKILL',
    stdio: ['pipe', 'ignore', 'pipe'], encoding: 'buffer',
  });
  if (probe.status === 0 && probe.signal === null && !probe.error) return acceleration('if-possible', 'h264_nvenc');
  if (probe.error?.code === 'ETIMEDOUT') return acceleration('disable', 'libx264', { motivo: 'probe-timeout' });
  const detalhe = firstLine(probe.stderr?.toString('utf8') ?? '') || (probe.signal ? `ffmpeg ended on ${probe.signal}` : probe.error?.message ?? '');
  return acceleration('disable', 'libx264', { motivo: 'nvenc-did-not-open', ...(detalhe ? { detalhe } : {}) });
}

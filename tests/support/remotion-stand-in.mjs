import fs from 'node:fs';
import path from 'node:path';
import { readLogLines } from './log-lines.mjs';
import { installRemotionApiStandIn } from './remotion-api-stand-in.mjs';

export const needsShebangScripts = process.platform === 'win32' ? { skip: 'the stand-in ffmpeg is a script with a shebang' } : {};

export function installRemotionCliStandIn(root) {
  const cli = path.join(root, 'node_modules', '@remotion', 'cli');
  fs.mkdirSync(cli, { recursive: true });
  fs.writeFileSync(path.join(cli, 'remotion-cli.js'), '');
}

export function installRemotionStandIn(root, { behaviour = 'opens', renders = false } = {}) {
  installRemotionCliStandIn(root);
  const bin = path.join(root, 'node_modules', '@remotion', 'compositor-stand-in');
  fs.mkdirSync(bin, { recursive: true });
  const log = path.join(root, 'chamadas.log');
  const ffmpeg = path.join(bin, 'ffmpeg');
  fs.writeFileSync(ffmpeg, `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
const input = args.includes('-') && args.indexOf('-i') === args.indexOf('-') - 1 ? fs.readFileSync(0) : Buffer.alloc(0);
const png = input.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args, png, libraries: process.env.LD_LIBRARY_PATH ?? '' }) + '\\n');
const behaviour = ${JSON.stringify(behaviour)};
if (behaviour === 'hangs') setInterval(() => {}, 1000);
else if (behaviour === 'crashes') process.kill(process.pid, 'SIGSEGV');
else if (behaviour === 'opens') process.exit(0);
else { process.stderr.write('[h264_nvenc @ 0x1] Cannot load libcuda.so.1\\nError while opening encoder\\n'); process.exit(1); }
`);
  fs.chmodSync(ffmpeg, 0o755);
  const renderer = path.join(root, 'node_modules', '@remotion', 'renderer');
  fs.mkdirSync(renderer, { recursive: true });
  fs.writeFileSync(path.join(renderer, 'package.json'), '{"name": "@remotion/renderer", "main": "index.js"}');
  fs.writeFileSync(path.join(renderer, 'index.js'), `const path = require('node:path');
exports.RenderInternals = {
  getExecutablePath: ({ type }) => path.join(${JSON.stringify(bin)}, type === 'compositor' ? 'remotion' : type),
  makeFileExecutableIfItIsNot: () => {},
};
`);
  const calls = () => readLogLines(log);
  const remotion = renders ? installRemotionApiStandIn(root, { binaries: bin }) : null;
  return {
    root, bin, calls, remotion,
  };
}

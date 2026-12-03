import fs from 'node:fs';
import path from 'node:path';
import { loggingFfmpegScript } from './tools.mjs';

export function loggingFfmpeg(parent) {
  const folder = fs.mkdtempSync(path.join(parent, 'ffmpeg '));
  const log = path.join(folder, 'chamadas.log');
  const program = path.join(folder, 'ffmpeg');
  fs.writeFileSync(program, loggingFfmpegScript(log));
  fs.chmodSync(program, 0o755);
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean) : []);
  const callsOn = (file) => calls().filter((call) => call.includes(`-i ${file}`));
  const wholeReads = (file) => callsOn(file).filter((call) => !call.includes(' -ss '));
  return {
    program,
    calls,
    callsOn,
    forget: () => fs.rmSync(log, { force: true }),
    decodesOf: (file) => ({
      picture: wholeReads(file).filter((call) => !call.includes(' -vn')).length,
      audio: wholeReads(file).filter((call) => !call.includes(' -an')).length,
    }),
  };
}

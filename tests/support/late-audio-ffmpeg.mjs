import fs from 'node:fs';
import path from 'node:path';
import { tools } from './tools.mjs';

const script = (seconds) => `#!/bin/sh
inputs=0
for argument in "$@"; do
  shift
  if [ "$argument" = "-i" ]; then
    inputs=$((inputs + 1))
    [ "$inputs" = 2 ] && set -- "$@" -itsoffset ${seconds}
  fi
  set -- "$@" "$argument"
done
exec "${tools.ffmpeg}" "$@"
`;

export function lateAudioFfmpeg(folder, seconds) {
  const program = path.join(folder, 'ffmpeg');
  fs.writeFileSync(program, script(seconds), { mode: 0o755 });
  return program;
}

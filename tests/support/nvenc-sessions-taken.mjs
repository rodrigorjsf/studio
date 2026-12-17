import fs from 'node:fs';
import { tools } from './tools.mjs';

const SESSIONS_TAKEN = 'OpenEncodeSessionEx failed: incompatible client key (21)';

export const nvencSessionsTakenFfmpegScript = (log, { x264Works = true } = {}) => `#!/bin/sh
printf '%s\\n' "$*" >> "${log}"
case "$*" in
  *-encoders*) echo " V....D h264_nvenc NVIDIA NVENC H.264 encoder (codec h264)" ;;
  *lavfi*h264_nvenc*) exit 0 ;;
  *h264_nvenc*) echo "${SESSIONS_TAKEN}" >&2; exit 1 ;;
  ${x264Works ? `*) exec "${tools.ffmpeg}" "$@" ;;` : '*) echo "Conversion failed!" >&2; exit 1 ;;'}
esac
`;

export const encodeCallsLoggedIn = (log, marker) => fs.readFileSync(log, 'utf8').split('\n').filter((call) => call.includes(marker));

export const encodersOf = (calls) => calls.map((call) => /-c:v (\S+)/.exec(call)[1]);

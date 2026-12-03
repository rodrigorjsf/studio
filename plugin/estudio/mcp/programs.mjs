import fs from 'node:fs';
import path from 'node:path';

const windows = () => process.platform === 'win32';

const executableName = (name) => (windows() ? `${name}.exe` : name);

export function programOnPath(name, environment) {
  const folders = (environment.PATH ?? environment.Path ?? '').split(path.delimiter).filter(Boolean);
  for (const folder of folders) {
    for (const fileName of windows() ? [executableName(name), name] : [name]) {
      const candidate = path.join(folder, fileName);
      try {
        if (!fs.statSync(candidate).isFile()) continue;
        if (!windows()) fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      } catch {
        continue;
      }
    }
  }
  return null;
}

function portableFfmpegProgram(name, environment) {
  const dataFolder = (environment.CLAUDE_PLUGIN_DATA ?? '').trim();
  if (!dataFolder) return null;
  const candidate = path.join(dataFolder, 'runtime', 'ffmpeg', executableName(name));
  return fs.existsSync(candidate) ? candidate : null;
}

export const ffmpegProgram = (name, environment) => portableFfmpegProgram(name, environment) ?? programOnPath(name, environment);

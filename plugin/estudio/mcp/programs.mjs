import fs from 'node:fs';
import path from 'node:path';

export const isWindows = () => process.platform === 'win32';

export const pluginDataFolder = (environment) => (environment.CLAUDE_PLUGIN_DATA ?? '').trim();

const executableName = (name) => (isWindows() ? `${name}.exe` : name);

export const privatePythonProgram = (dataFolder, name) => path.join(dataFolder, 'runtime', 'python', isWindows() ? 'Scripts' : 'bin', executableName(name));

export function programOnPath(name, environment) {
  const folders = (environment.PATH ?? environment.Path ?? '').split(path.delimiter).filter(Boolean);
  for (const folder of folders) {
    for (const fileName of isWindows() ? [executableName(name), name] : [name]) {
      const candidate = path.join(folder, fileName);
      try {
        if (!fs.statSync(candidate).isFile()) continue;
        if (!isWindows()) fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      } catch {
        continue;
      }
    }
  }
  return null;
}

function portableFfmpegProgram(name, environment) {
  const dataFolder = pluginDataFolder(environment);
  if (!dataFolder) return null;
  const candidate = path.join(dataFolder, 'runtime', 'ffmpeg', executableName(name));
  return fs.existsSync(candidate) ? candidate : null;
}

export const ffmpegProgram = (name, environment) => portableFfmpegProgram(name, environment) ?? programOnPath(name, environment);

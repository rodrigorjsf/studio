// Two renders never run at once on one Estúdio, whichever program draws them: the Remotion driver and
// the local animations of Blender take the same lock.
import fs from 'node:fs';
import path from 'node:path';
import { bundleFolderOf, isAlive } from './render-bundle.mjs';

const RENDER_LOCK_FILE = 'render.lock';

export const renderLockFile = (estudio) => path.join(bundleFolderOf(estudio), RENDER_LOCK_FILE);

export const anotherRenderMessage = (estudio, owner) => `another render is running on this Estúdio (process ${owner}): two renders never run at once, so wait for it to end and ask again; when none is running, delete ${renderLockFile(estudio)}`;

export function takeRenderLock(estudio) {
  const file = renderLockFile(estudio);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      fs.writeFileSync(file, `${process.pid}\n`, { flag: 'wx' });
      const release = () => fs.rmSync(file, { force: true });
      process.once('exit', release);
      return { release: () => { process.off('exit', release); release(); } };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const owner = Number(fs.readFileSync(file, 'utf8'));
      if (isAlive(owner)) return { owner };
      fs.rmSync(file, { force: true });
    }
  }
  return { owner: null };
}

import fs from 'node:fs';
import path from 'node:path';

export function targetOf(link) {
  try {
    return path.resolve(path.dirname(link), fs.readlinkSync(link));
  } catch {
    return null;
  }
}

export const pointsAt = (link, target) => targetOf(link) === path.resolve(target);

export const linkFolder = (target, link) => fs.symlinkSync(target, link, 'junction');

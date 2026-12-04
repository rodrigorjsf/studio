import fs from 'node:fs';
import path from 'node:path';

export function directoriesIn(folder) {
  try {
    return fs.readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(folder, entry.name));
  } catch {
    return [];
  }
}

export function foldersNamedIn(root, name, depth) {
  const children = directoriesIn(root);
  const own = children.filter((child) => path.basename(child) === name);
  if (depth === 0) return own;
  return [
    ...own,
    ...children
      .filter((child) => path.basename(child) !== name)
      .flatMap((child) => foldersNamedIn(child, name, depth - 1)),
  ];
}

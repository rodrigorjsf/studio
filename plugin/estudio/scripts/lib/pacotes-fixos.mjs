import fs from 'node:fs';

const isRemotionPackage = (name) => name === 'remotion' || name.startsWith('@remotion/');

export const pinnedGroup = (name) => {
  if (isRemotionPackage(name)) return 'remotion';
  return name === 'typescript' ? 'typescript' : null;
};

export function readManifest(file) {
  const text = fs.readFileSync(file, 'utf8');
  try {
    return { text, manifest: JSON.parse(text.replace(/^﻿/, '')) };
  } catch {
    throw new Error(`${file} is not valid JSON`);
  }
}

export function templatePins(templatePackage) {
  const { dependencies, devDependencies } = readManifest(templatePackage).manifest;
  return { remotion: dependencies.remotion, typescript: devDependencies.typescript };
}

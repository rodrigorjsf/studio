import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { filesUnder } from './pastas.mjs';

export const BUNDLE_FOLDER = '.bundles';
const BUNDLE_FORMAT = 1;
const KEY_LENGTH = 16;
const KEY_PATTERN = new RegExp(`^[0-9a-f]{${KEY_LENGTH}}$`);
const SOURCE_FOLDER = 'src';
const ENTRY_POINT = path.join(SOURCE_FOLDER, 'index.ts');
const CODE_FILES = ['package.json', 'tsconfig.json', 'remotion.config.ts'];
const BUNDLER_PACKAGES = ['@remotion/bundler', '@remotion/renderer', '@rspack/core'];
const PUBLIC_FOLDER = 'projetos';
const PUBLIC_LINK = 'public';
const BUNDLED_PAGE = 'index.html';
const NO_PUBLIC_FOLDER = 'sem-pasta-publica';
const STAGING_PREFIX = '.montando';
const MOST_RECENT_BUNDLES = 3;

function installedVersion(estudio, name) {
  const manifest = path.join(estudio, 'node_modules', ...name.split('/'), 'package.json');
  return fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')).version ?? 'unversioned' : 'absent';
}

function declaredDependencies(estudio) {
  const manifest = path.join(estudio, 'package.json');
  return fs.existsSync(manifest) ? Object.keys(JSON.parse(fs.readFileSync(manifest, 'utf8')).dependencies ?? {}) : [];
}

export function bundleKeyOf(estudio) {
  const sourceFiles = filesUnder(estudio, SOURCE_FOLDER);
  const codeFiles = [...sourceFiles, ...CODE_FILES.filter((file) => fs.existsSync(path.join(estudio, file)))];
  const hash = createHash('sha256');
  hash.update(`bundle format ${BUNDLE_FORMAT}\n`);
  codeFiles.forEach((file) => {
    hash.update(`file ${file}\n`);
    hash.update(fs.readFileSync(path.join(estudio, file)));
    hash.update('\n');
  });
  [...new Set([...declaredDependencies(estudio), ...BUNDLER_PACKAGES])].sort().forEach((name) => {
    hash.update(`dependency ${name} ${installedVersion(estudio, name)}\n`);
  });
  return hash.digest('hex').slice(0, KEY_LENGTH);
}

export const bundleFolderOf = (estudio) => path.join(estudio, BUNDLE_FOLDER);

export const isBundled = (directory) => fs.existsSync(path.join(directory, BUNDLED_PAGE));

export const stagingFolderOf = (cache, key) => path.join(cache, `${STAGING_PREFIX}-${key}-${process.pid}`);

export function moveIntoPlace({ staging, directory }) {
  try {
    fs.renameSync(staging, directory);
    return true;
  } catch (error) {
    fs.rmSync(staging, { recursive: true, force: true });
    if (!isBundled(directory)) throw error;
    return false;
  }
}

export async function ensureBundle({ estudio, remotion }) {
  const key = bundleKeyOf(estudio);
  const cache = bundleFolderOf(estudio);
  const directory = path.join(cache, key);
  if (isBundled(directory)) return { directory, key, reused: true };
  fs.mkdirSync(cache, { recursive: true });
  const staging = stagingFolderOf(cache, key);
  fs.rmSync(staging, { recursive: true, force: true });
  try {
    await remotion.bundle({
      entryPoint: path.join(estudio, ENTRY_POINT),
      rootDir: estudio,
      outDir: staging,
      rspack: true,
      enableCaching: false,
      publicDir: path.join(cache, NO_PUBLIC_FOLDER),
    });
  } catch (error) {
    fs.rmSync(staging, { recursive: true, force: true });
    if (!isBundled(directory)) throw error;
    return { directory, key, reused: true };
  }
  return { directory, key, reused: !moveIntoPlace({ staging, directory }) };
}

const pointsAt = (link, target) => {
  try {
    return path.resolve(fs.readlinkSync(link)) === path.resolve(target);
  } catch {
    return false;
  }
};

export function linkPublicFolder({ estudio, directory }) {
  const target = path.join(estudio, PUBLIC_FOLDER);
  const link = path.join(directory, PUBLIC_LINK);
  if (pointsAt(link, target)) return;
  fs.rmSync(link, { force: true });
  try {
    fs.symlinkSync(target, link, 'junction');
  } catch (error) {
    if (!pointsAt(link, target)) throw error;
  }
}

export const isAlive = (processId) => {
  try {
    process.kill(processId, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

const stagingOwner = (name) => Number(name.slice(name.lastIndexOf('-') + 1));

const isStagingOfAGoneDriver = (name) => name.startsWith(`${STAGING_PREFIX}-`) && !isAlive(stagingOwner(name));

function removeFolder(folder) {
  try {
    fs.rmSync(path.join(folder, PUBLIC_LINK), { force: true });
    fs.rmSync(folder, { recursive: true, force: true });
  } catch {
    return;
  }
}

function foldersOf(cache) {
  try {
    return fs.readdirSync(cache, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map(({ name }) => name);
  } catch {
    return [];
  }
}

export function markBundleInUse(directory) {
  const now = new Date();
  fs.utimesSync(directory, now, now);
}

export function keepRecentBundles({ cache, inUse }) {
  const names = foldersOf(cache);
  names.filter(isStagingOfAGoneDriver).forEach((name) => removeFolder(path.join(cache, name)));
  const others = names
    .filter((name) => KEY_PATTERN.test(name) && path.join(cache, name) !== inUse)
    .map((name) => ({ name, usedAt: fs.statSync(path.join(cache, name), { throwIfNoEntry: false })?.mtimeMs ?? 0 }))
    .sort((a, b) => b.usedAt - a.usedAt);
  others.slice(MOST_RECENT_BUNDLES - 1).forEach(({ name }) => removeFolder(path.join(cache, name)));
}

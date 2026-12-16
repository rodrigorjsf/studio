import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import {
  bundleFolderOf, bundleKeyOf, ensureBundle, isBundled, keepRecentBundles, markBundleInUse,
} from '../../plugin/estudio/scripts/lib/render-bundle.mjs';
import { repoRoot } from './narrado.mjs';

const WAIT_MS = 250;
const GIVE_UP_AFTER_MS = 15 * 60 * 1000;
const STALE_LOCK_MS = 10 * 60 * 1000;
const STAGING_PREFIX = '.montando';
const BUILDING_PREFIX = '.constroi';

export function storeFolder(environment = process.env) {
  if (environment.ESTUDIO_TEST_BUNDLES) return path.resolve(environment.ESTUDIO_TEST_BUNDLES);
  return path.join(environment.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'estudio', 'test-bundles');
}

const realFolder = (folder) => {
  try {
    return fs.realpathSync(folder);
  } catch {
    return null;
  }
};

export const usesRepoRemotion = (estudio) => {
  const own = realFolder(path.join(estudio, 'node_modules'));
  return own !== null && own === realFolder(path.join(repoRoot, 'node_modules'));
};

const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

function bundlerOf(estudio) {
  const fromTheEstudio = createRequire(path.join(estudio, 'node_modules', '@remotion', 'cli', 'package.json'));
  return { bundle: fromTheEstudio('@remotion/bundler').bundle };
}

function copyInto(source, target, key) {
  const staging = path.join(path.dirname(target), `${STAGING_PREFIX}-${key}-${process.pid}`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.rmSync(staging, { recursive: true, force: true });
  fs.cpSync(source, staging, { recursive: true });
  try {
    fs.renameSync(staging, target);
  } catch (error) {
    fs.rmSync(staging, { recursive: true, force: true });
    if (!isBundled(target)) throw error;
  }
}

const lockIsStale = (lock) => Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? 0) > STALE_LOCK_MS;

async function takeTheBuild({ store, key, stored }) {
  const lock = path.join(store, `${BUILDING_PREFIX}-${key}`);
  const waitedSince = Date.now();
  fs.mkdirSync(store, { recursive: true });
  while (!isBundled(stored)) {
    try {
      fs.mkdirSync(lock);
      return lock;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (lockIsStale(lock)) fs.rmSync(lock, { recursive: true, force: true });
      else if (Date.now() - waitedSince > GIVE_UP_AFTER_MS) throw new Error(`the shared bundle ${key} was not built within ${GIVE_UP_AFTER_MS} ms`);
      else await pause(WAIT_MS);
    }
  }
  return null;
}

async function buildIntoStore({ estudio, store, key, stored }) {
  const lock = await takeTheBuild({ store, key, stored });
  if (lock === null) return false;
  try {
    const made = await ensureBundle({ estudio, remotion: bundlerOf(estudio) });
    if (!isBundled(stored)) copyInto(made.directory, stored, key);
    return true;
  } finally {
    fs.rmSync(lock, { recursive: true, force: true });
  }
}

function logSeeding(seeded, environment) {
  if (environment.ESTUDIO_TEST_BUNDLE_LOG) fs.appendFileSync(environment.ESTUDIO_TEST_BUNDLE_LOG, `${JSON.stringify({ ...seeded, pid: process.pid })}\n`);
}

export async function seedSharedBundle(estudio, { store = storeFolder(), environment = process.env } = {}) {
  const key = bundleKeyOf(estudio);
  const own = path.join(bundleFolderOf(estudio), key);
  if (isBundled(own)) return { key, built: false };
  const stored = path.join(store, key);
  const built = isBundled(stored) ? false : await buildIntoStore({ estudio, store, key, stored });
  if (!isBundled(own)) copyInto(stored, own, key);
  markBundleInUse(stored);
  keepRecentBundles({ cache: store, inUse: stored });
  logSeeding({ key, built }, environment);
  return { key, built };
}

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { linkFolder, pointsAt } from './ligacao.mjs';
import { pinnedGroup, readManifest, templatePins } from './pacotes-fixos.mjs';

const COPIES_FOLDER = path.join('runtime', 'remotion');
const KNOWN_ESTUDIOS = 'estudios.json';
const PACKAGES = 'node_modules';
const BROWSER = '.remotion';
const SET_ASIDE = `${PACKAGES}.antigo-`;
const PINNED_PACKAGES = ['remotion', '@remotion/cli', 'typescript'];
const VERSION_SECTIONS = ['dependencies', 'devDependencies'];
const SHARED_SECTIONS = [...VERSION_SECTIONS, 'optionalDependencies', 'overrides'];
const INSTALL_SCRIPTS = ['preinstall', 'install', 'postinstall', 'preprepare', 'prepare', 'postprepare'];
const LOCAL_PACKAGE = /^(?:file|link|portal|workspace):|^~?\.{0,2}[\\/]/;
const KEY_LENGTH = 8;
const RENAME_ATTEMPTS = 20;
const RENAME_PAUSE_MS = 500;
const HELD_BY_ANOTHER_PROGRAM = new Set(['EPERM', 'EACCES', 'EBUSY']);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const sorted = (value) => (isObject(value)
  ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]))
  : value);

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const entryAt = (place) => fs.lstatSync(place, { throwIfNoEntry: false });

// A link is unlinked and never walked into: what it opens is the copy every Estúdio uses.
function remove(place) {
  if (entryAt(place)?.isSymbolicLink()) fs.unlinkSync(place);
  else fs.rmSync(place, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

function done(action) {
  try {
    action();
    return true;
  } catch {
    return false;
  }
}

function realPathOf(place) {
  try {
    return fs.realpathSync.native(place);
  } catch {
    return null;
  }
}

const manifestOf = (folder) => readManifest(path.join(folder, 'package.json')).manifest;

function withPins(section, pins) {
  return Object.fromEntries(Object.entries(section).map(([name, version]) => [name, pins[pinnedGroup(name)] ?? version]));
}

function needsItsOwnCopy(manifest) {
  if (manifest.workspaces || INSTALL_SCRIPTS.some((name) => manifest.scripts?.[name])) return true;
  return SHARED_SECTIONS.flatMap((section) => Object.values(manifest[section] ?? {}))
    .some((version) => typeof version === 'string' && LOCAL_PACKAGE.test(version));
}

function sharedManifest(estudio, pins) {
  const manifest = manifestOf(estudio);
  if (needsItsOwnCopy(manifest)) return null;
  const sections = SHARED_SECTIONS.filter((section) => isObject(manifest[section]))
    .map((section) => [section, sorted(VERSION_SECTIONS.includes(section) ? withPins(manifest[section], pins) : manifest[section])]);
  return { name: 'remotion-do-computador', version: '1.0.0', private: true, ...Object.fromEntries(sections) };
}

function versionIn(folder, name) {
  try {
    return manifestOf(path.join(folder, PACKAGES, ...name.split('/'))).version ?? null;
  } catch {
    return null;
  }
}

function isWhole(folder, manifest, pins) {
  const declared = VERSION_SECTIONS.flatMap((section) => Object.keys(manifest[section] ?? {}));
  return PINNED_PACKAGES.every((name) => versionIn(folder, name) === pins[pinnedGroup(name)])
    && declared.every((name) => versionIn(folder, name) !== null);
}

function copyFor({ estudio, data, templatePackage }) {
  const pins = templatePins(templatePackage);
  const manifest = sharedManifest(estudio, pins);
  if (!manifest) return null;
  const key = createHash('sha256').update(JSON.stringify(manifest)).digest('hex').slice(0, KEY_LENGTH);
  const folder = path.resolve(data, COPIES_FOLDER, `${pins.remotion}-${process.platform}-${process.arch}-${key}`);
  return { folder, manifest, pins };
}

export function isOnThisComputer(request) {
  const copy = copyFor(request);
  return copy !== null && isWhole(copy.folder, copy.manifest, copy.pins);
}

export function prepareCopy({ staging, ...request }) {
  const copy = copyFor(request);
  if (!copy) return 'proprio';
  if (isWhole(copy.folder, copy.manifest, copy.pins)) return 'pronto';
  remove(staging);
  fs.mkdirSync(staging, { recursive: true });
  fs.writeFileSync(path.join(staging, 'package.json'), `${JSON.stringify(copy.manifest, null, 2)}\n`);
  return 'baixar';
}

function renameWithPatience(from, to) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (error) {
      if (!HELD_BY_ANOTHER_PROGRAM.has(error.code) || attempt === RENAME_ATTEMPTS) throw error;
      pause(RENAME_PAUSE_MS);
    }
  }
}

function keepCopy({ folder, manifest, pins }, staging) {
  if (isWhole(folder, manifest, pins)) return;
  if (!isWhole(staging, manifest, pins)) throw new Error(`${staging} does not hold every package`);
  fs.mkdirSync(path.dirname(folder), { recursive: true });
  remove(folder);
  try {
    renameWithPatience(staging, folder);
  } catch (error) {
    if (!isWhole(folder, manifest, pins)) throw error;
  }
}

function carryBrowser(from, to) {
  const browser = path.join(from, BROWSER);
  const place = path.join(to, BROWSER);
  if (!fs.existsSync(browser) || fs.existsSync(place)) return;
  if (!done(() => fs.cpSync(browser, place, { recursive: true }))) done(() => remove(place));
}

function removeSetAside(estudio) {
  fs.readdirSync(estudio).filter((name) => name.startsWith(SET_ASIDE)).forEach((name) => done(() => remove(path.join(estudio, name))));
}

function putLink(estudio, packages) {
  const link = path.join(estudio, PACKAGES);
  if (pointsAt(link, packages)) return true;
  removeSetAside(estudio);
  const aside = path.join(estudio, `${SET_ASIDE}${process.pid}`);
  const linked = done(() => {
    if (entryAt(link)) fs.renameSync(link, aside);
    linkFolder(packages, link);
    fs.accessSync(path.join(link, 'remotion', 'package.json'));
  });
  if (!linked) {
    if (entryAt(aside)) {
      remove(link);
      fs.renameSync(aside, link);
    }
    return false;
  }
  carryBrowser(aside, packages);
  removeSetAside(estudio);
  return true;
}

function knownEstudios(file) {
  try {
    const { estudios } = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(estudios) ? estudios.filter((estudio) => typeof estudio === 'string') : [];
  } catch {
    return [];
  }
}

const isOutOfReach = (estudio) => !fs.existsSync(estudio) && !fs.existsSync(path.dirname(estudio));

function removeUnusedCopies({ folder, pins }, estudio) {
  const copies = realPathOf(path.dirname(folder));
  const file = path.join(copies, KNOWN_ESTUDIOS);
  const copyUsedBy = (place) => {
    const copy = path.dirname(realPathOf(path.join(place, PACKAGES)) ?? '');
    return path.dirname(copy) === copies ? copy : null;
  };
  const known = [...new Set([...knownEstudios(file), path.resolve(estudio)])]
    .filter((place) => isOutOfReach(place) || copyUsedBy(place));
  fs.writeFileSync(file, `${JSON.stringify({ estudios: known }, null, 2)}\n`);
  if (known.some(isOutOfReach)) return;
  const inUse = new Set(known.map(copyUsedBy));
  fs.readdirSync(copies, { withFileTypes: true }).filter((entry) => entry.isDirectory())
    .map(({ name }) => path.join(copies, name))
    .filter((copy) => !inUse.has(copy) && versionIn(copy, 'remotion') !== pins.remotion)
    .forEach((copy) => done(() => remove(copy)));
}

export function linkEstudio({ staging, ...request }) {
  const copy = copyFor(request);
  if (!copy) return 'proprio';
  keepCopy(copy, staging);
  if (!putLink(request.estudio, path.join(copy.folder, PACKAGES))) return 'proprio';
  done(() => removeUnusedCopies(copy, request.estudio));
  return 'ligado';
}

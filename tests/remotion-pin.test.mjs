import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (...parts) => JSON.parse(fs.readFileSync(path.join(repoRoot, ...parts), 'utf8'));

const REMOTION_PACKAGES = ['remotion', '@remotion/cli', '@remotion/media'];
const FIRST_VERSION_FOR_LONG_RENDERS = [4, 0, 540];

const template = readJson('plugin', 'estudio', 'template', 'package.json');
const pins = (manifest) => REMOTION_PACKAGES.map((name) => manifest.dependencies[name]);
const numbers = (version) => version.split('.').map(Number);

function isAtLeast(version, floor) {
  const parts = numbers(version);
  for (let i = 0; i < floor.length; i += 1) {
    if (parts[i] !== floor[i]) return parts[i] > floor[i];
  }
  return true;
}

test('the template pins every Remotion package to one exact version that supports long renders', () => {
  const versions = pins(template);
  for (const version of versions) assert.match(version, /^\d+\.\d+\.\d+$/, `"${version}" is not an exact pin`);
  assert.equal(new Set(versions).size, 1, `Remotion packages must share one version, got ${versions.join(', ')}`);
  assert.ok(isAtLeast(versions[0], FIRST_VERSION_FOR_LONG_RENDERS), `${versions[0]} is older than 4.0.540`);
});

test('the repo installs the same Remotion versions the template pins, so its render tests run what ships', () => {
  assert.deepEqual(pins(readJson('package.json')), pins(template));
});

const installed = REMOTION_PACKAGES.every((name) => fs.existsSync(path.join(repoRoot, 'node_modules', name, 'package.json')));
const needsInstall = installed ? {} : { skip: 'run `npm ci` first: the Remotion dependencies are missing' };

test('the installed Remotion packages are the versions the template pins', needsInstall, () => {
  const found = REMOTION_PACKAGES.map((name) => readJson('node_modules', name, 'package.json').version);
  assert.deepEqual(found, pins(template));
});

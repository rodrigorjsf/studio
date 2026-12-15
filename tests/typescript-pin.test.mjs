import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (...parts) => JSON.parse(fs.readFileSync(path.join(repoRoot, ...parts), 'utf8'));

const FIRST_NATIVE_MAJOR = 7;

const template = readJson('plugin', 'estudio', 'template', 'package.json');
const repo = readJson('package.json');

test('the template pins one exact TypeScript version, from the native compiler release on', () => {
  const version = template.devDependencies.typescript;
  assert.match(version, /^\d+\.\d+\.\d+$/, `"${version}" is not an exact pin`);
  assert.ok(Number(version.split('.')[0]) >= FIRST_NATIVE_MAJOR, `${version} is older than TypeScript ${FIRST_NATIVE_MAJOR}, which is the native compiler`);
});

test('the repo typechecks with the TypeScript version the template pins, so the gate runs what an Estúdio runs', () => {
  assert.equal(repo.devDependencies.typescript, template.devDependencies.typescript);
});

test('the template keeps TypeScript a development dependency that only typechecks, ahead of the guard', () => {
  assert.equal(template.dependencies.typescript, undefined, 'typescript is a development dependency of the Estúdio');
  assert.match(template.scripts.typecheck, /^tsc --noEmit && /);
});

const installedManifest = path.join(repoRoot, 'node_modules', 'typescript', 'package.json');
const needsInstall = fs.existsSync(installedManifest) ? {} : { skip: 'run `npm ci` first: TypeScript is missing' };

test('the installed TypeScript is the version the template pins, and `tsc` still starts from bin/tsc as the gate runs it', needsInstall, () => {
  assert.equal(readJson('node_modules', 'typescript', 'package.json').version, template.devDependencies.typescript);
  assert.ok(fs.existsSync(path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc')));
});

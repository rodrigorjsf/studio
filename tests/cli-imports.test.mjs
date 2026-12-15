import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pluginRoot = path.join(repoRoot, 'plugin', 'estudio');
const cli = path.join(pluginRoot, 'scripts', 'estudio.mjs');
const loadedModulesHook = pathToFileURL(path.join(repoRoot, 'tests', 'support', 'loaded-modules-hook.mjs')).href;

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'estúdio imports '));
after(() => fs.rmSync(tempRoot, { recursive: true, force: true }));

let runs = 0;
function runListingLoadedModules(args) {
  runs += 1;
  const log = path.join(tempRoot, `loaded-${runs}.log`);
  const result = spawnSync(process.execPath, ['--import', loadedModulesHook, cli, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ESTUDIO_TEST_LOADED_LOG: log },
  });
  const loaded = fs.existsSync(log)
    ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((url) => path.relative(pluginRoot, fileURLToPath(url)).replaceAll('\\', '/'))
    : [];
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, loaded };
}

const usageLine = () => JSON.parse(runListingLoadedModules([]).stdout).error;

function subcommandsOf(usage) {
  return usage.replace(/^usage: estudio\.mjs /, '').split(' | ').map((signature) => {
    const [name, ...words] = signature.match(/\[?"[^"]*"\]?|\[?'[^']*'\]?|\S+/g);
    return { name, required: words.filter((word) => !word.startsWith('[')).length - 1 };
  });
}

test('the usage text loads no subcommand module', () => {
  const { status, stdout, loaded } = runListingLoadedModules([]);
  assert.equal(status, 2);
  assert.match(JSON.parse(stdout).error, /^usage: estudio\.mjs estado "<folder>" \| criar "<folder>"/);
  assert.deepEqual(loaded, ['scripts/estudio.mjs']);
});

test('a wrong number of arguments and an unknown subcommand answer the same usage text and load no subcommand module', () => {
  const usage = usageLine();
  for (const args of [['sem-esse-comando', tempRoot], ['estado'], ['estado', tempRoot, 'sobra']]) {
    const { status, stdout, loaded } = runListingLoadedModules(args);
    assert.equal(status, 2, args.join(' '));
    assert.equal(JSON.parse(stdout).error, usage, args.join(' '));
    assert.deepEqual(loaded, ['scripts/estudio.mjs'], args.join(' '));
  }
});

test('a subcommand loads its own module and what it needs, not the modules of the other subcommands', () => {
  const folder = path.join(tempRoot, 'Meu Estúdio');
  fs.mkdirSync(folder);
  const { status, stderr, loaded } = runListingLoadedModules(['estado', folder]);
  assert.equal(status, 0, stderr);
  assert.ok(loaded.includes('scripts/lib/estado.mjs'), loaded.join('\n'));
  for (const other of ['prova', 'qc', 'entrega', 'dissecar', 'render-comandos', 'narracao', 'curto', 'plano']) {
    assert.ok(!loaded.includes(`scripts/lib/${other}.mjs`), `estado loaded the module of ${other}`);
  }
});

test('every subcommand of the usage text loads its module and still refuses a folder that is not there', () => {
  const missing = path.join(tempRoot, 'não existe');
  const subcommands = subcommandsOf(usageLine());
  assert.ok(subcommands.length > 50, `only ${subcommands.length} subcommands in the usage text`);
  for (const { name, required } of subcommands) {
    const { status, stdout, stderr, loaded } = runListingLoadedModules([name, missing, ...Array(required).fill('x')]);
    assert.equal(stderr, '', `${name}: ${stderr}`);
    assert.equal(status, 2, `${name} exited ${status}`);
    assert.equal(JSON.parse(stdout).error, `not a folder: ${missing}`, name);
    assert.ok(loaded.some((file) => file.startsWith('scripts/lib/')), `${name} loaded no module of its own`);
  }
});

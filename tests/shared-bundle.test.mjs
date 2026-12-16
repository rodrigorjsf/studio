import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pluginRoot, repoRoot } from './support/narrado.mjs';
import { driverEstudio } from './support/driver-estudio.mjs';
import { seedSharedBundle, usesRepoRemotion } from './support/shared-bundle.mjs';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const DRIVER = path.join(pluginRoot, 'scripts', 'render-driver.mjs');
const BUNDLE_FOLDER = '.bundles';
const bundleCalls = (...estudios) => estudios.flatMap(({ remotion }) => remotion.calls('bundle'));
const storeIn = () => path.join(newTemporaryFolder('bundles de teste '), 'loja');

const drive = ({ estudio, video }) => {
  const batch = { estudio, quadros: [{ arquivo: 'a.png', destino: path.join(video, 'a.png'), composicao: 'x', quadro: 0 }] };
  const finished = spawnSync(process.execPath, [DRIVER, `--lote=${JSON.stringify(batch)}`], { cwd: estudio, encoding: 'utf8' });
  return finished.stdout.trim().split('\n').map((line) => JSON.parse(line));
};

test('Estúdios built from one template share one bundle: the first builds it, the others copy it, and the driver finds it kept', async () => {
  const store = storeIn();
  const [first, second, third] = [driverEstudio(), driverEstudio(), driverEstudio()];

  const seeded = [];
  for (const estudio of [first, second, third]) seeded.push(await seedSharedBundle(estudio.estudio, { store }));

  assert.deepEqual(seeded.map(({ built }) => built), [true, false, false]);
  assert.equal(new Set(seeded.map(({ key }) => key)).size, 1);
  assert.equal(bundleCalls(first, second, third).length, 1);
  for (const estudio of [first, second, third]) {
    assert.equal(drive(estudio).find(({ evento }) => evento === 'bundle').reaproveitado, true);
  }
  assert.equal(bundleCalls(first, second, third).length, 1);
});

test('every Estúdio given the shared bundle is written to the log a run can read to count the builds', async () => {
  const store = storeIn();
  const log = path.join(path.dirname(store), 'construcoes.log');
  const environment = { ESTUDIO_TEST_BUNDLE_LOG: log };

  await seedSharedBundle(driverEstudio().estudio, { store, environment });
  await seedSharedBundle(driverEstudio().estudio, { store, environment });

  const lines = fs.readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(lines.map(({ built }) => built), [true, false]);
  assert.equal(new Set(lines.map(({ key }) => key)).size, 1);
});

test('Estúdios that ask for the bundle at the same moment build it once', async () => {
  const store = storeIn();
  const estudios = [driverEstudio(), driverEstudio(), driverEstudio()];
  process.env.ESTUDIO_STAND_IN_BUNDLE_MS = '300';

  const seeded = await Promise.all(estudios.map(({ estudio }) => seedSharedBundle(estudio, { store }))).finally(() => {
    delete process.env.ESTUDIO_STAND_IN_BUNDLE_MS;
  });

  assert.equal(seeded.filter(({ built }) => built).length, 1);
  assert.equal(bundleCalls(...estudios).length, 1);
  estudios.forEach(({ estudio }, index) => assert.ok(fs.existsSync(path.join(estudio, BUNDLE_FOLDER, seeded[index].key, 'index.html'))));
  assert.deepEqual(fs.readdirSync(store), [seeded[0].key]);
});

test('an Estúdio that already holds its bundle builds and copies nothing', async () => {
  const store = storeIn();
  const mine = driverEstudio();
  drive(mine);

  const seeded = await seedSharedBundle(mine.estudio, { store });

  assert.equal(seeded.built, false);
  assert.equal(fs.existsSync(store), false);
  assert.equal(bundleCalls(mine).length, 1);
});

test('a changed template file asks for another bundle, and the store keeps only the three most recent', async () => {
  const store = storeIn();
  const keys = [];
  for (const look of ['one', 'two', 'three', 'four']) {
    const estudio = driverEstudio();
    fs.writeFileSync(path.join(estudio.estudio, 'src', 'Root.tsx'), `export const Root = () => "${look}";\n`);
    keys.push((await seedSharedBundle(estudio.estudio, { store })).key);
    const when = new Date(Date.now() + keys.length * 1000);
    fs.utimesSync(path.join(store, keys.at(-1)), when, when);
  }

  assert.equal(new Set(keys).size, 4);
  assert.deepEqual(fs.readdirSync(store).sort(), keys.slice(1).sort());
});

test('only an Estúdio that links the repository\'s own node_modules is given a bundle built with the real Remotion', { skip: !fs.existsSync(path.join(repoRoot, 'node_modules')) }, () => {
  const linked = newTemporaryFolder('estúdio ligado ');
  fs.symlinkSync(path.join(repoRoot, 'node_modules'), path.join(linked, 'node_modules'), 'junction');

  assert.equal(usesRepoRemotion(linked), true);
  assert.equal(usesRepoRemotion(driverEstudio().estudio), false);
  assert.equal(usesRepoRemotion(path.join(linked, 'nao-existe')), false);
});

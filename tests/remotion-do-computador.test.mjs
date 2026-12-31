import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { instalar, OLD_REMOTION, REMOTION_PIN, TYPESCRIPT_PIN, verificar } from './support/computer.mjs';
import { withNpmStandIn } from './support/npm-stand-in.mjs';
import { sandboxBin, tempRoot } from './support/stand-in-programs.mjs';

const DOWNLOADING = /guardado uma só vez neste computador para todos os seus Estúdios: baixando cerca de 250 MB/;
const ALREADY_HERE = /este computador já tem; ligando este Estúdio a ele, sem baixar de novo/;
const OWN_COPY = /este Estúdio precisa de uma cópia só dele/;
const BROWSER_FILE = path.join('.remotion', 'chrome-headless-shell', '158-remotion-v3', 'VERSION');

function computer() {
  const root = tempRoot();
  const env = { PATH: sandboxBin(root), HOME: path.join(root, 'home') };
  fs.mkdirSync(env.HOME);
  const m = withNpmStandIn({ root, data: path.join(root, 'dados do plugin'), env });
  const run = (script, args, extraEnv = {}) => {
    const { status, stdout, stderr } = spawnSync('/bin/sh', [script, ...args], { encoding: 'utf8', env: { ...m.env, ...extraEnv } });
    return { status, stdout, said: `${stdout}${stderr}` };
  };
  return {
    ...m,
    copies: path.join(m.data, 'runtime', 'remotion'),
    check: (estudio) => JSON.parse(run(verificar, ['--json', m.data, estudio]).stdout),
    hookLine: (estudio) => run(verificar, [m.data, estudio]).stdout,
    prepare: (estudio, extraEnv) => run(instalar, ['remotion', m.data, estudio], { ESTUDIO_NPM_PAUSE_SECONDS: '0', ...extraEnv }),
  };
}

const manifestWith = ({ remotion = REMOTION_PIN, dependencies = {}, ...rest } = {}) => ({
  name: 'estudio',
  dependencies: { '@remotion/cli': remotion, react: '19.2.4', remotion, ...dependencies },
  devDependencies: { typescript: TYPESCRIPT_PIN },
  ...rest,
});

function packagesIn(folder, versions) {
  for (const [name, version] of Object.entries(versions)) {
    fs.mkdirSync(path.join(folder, name), { recursive: true });
    fs.writeFileSync(path.join(folder, name, 'package.json'), JSON.stringify({ name, version }));
  }
}

const packagesAt = (remotion) => ({ remotion, '@remotion/cli': remotion, react: '19.2.4', typescript: TYPESCRIPT_PIN });

function estudioIn(m, name, manifest = manifestWith()) {
  const folder = path.join(m.root, name);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'estudio.json'), '{"schemaVersion": 1}\n');
  fs.writeFileSync(path.join(folder, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return folder;
}

const packagesOf = (estudio) => path.join(estudio, 'node_modules');
const isLink = (place) => fs.lstatSync(place).isSymbolicLink();
const copiesIn = (m) => fs.readdirSync(m.copies).filter((name) => !name.endsWith('.json')).sort();

function oldCopyUsedBy(m, estudios, name = `${OLD_REMOTION}-antiga`) {
  const packages = path.join(m.copies, name, 'node_modules');
  packagesIn(packages, packagesAt(OLD_REMOTION));
  estudios.filter((estudio) => fs.existsSync(estudio)).forEach((estudio) => fs.symlinkSync(packages, packagesOf(estudio)));
  fs.writeFileSync(path.join(m.copies, 'estudios.json'), JSON.stringify({ estudios }));
  return name;
}

test('the second Estúdio of a computer uses the Remotion the first one downloaded', () => {
  const m = computer();
  const [first, second] = [estudioIn(m, 'Canal Um'), estudioIn(m, 'Canal Dois')];

  assert.equal(m.check(first).remotionOnComputer, false);
  const download = m.prepare(first);
  assert.equal(download.status, 0, download.said);
  assert.match(download.stdout, DOWNLOADING);
  assert.equal(m.calls().length, 1);

  const before = m.check(second);
  assert.deepEqual([before.remotion, before.remotionOnComputer, before.missing.includes('remotion')], ['missing', true, true]);
  const reuse = m.prepare(second);
  assert.equal(reuse.status, 0, reuse.said);
  assert.match(reuse.stdout, ALREADY_HERE);
  assert.doesNotMatch(reuse.stdout, /baixando/);
  assert.equal(m.calls().length, 1, 'nothing was downloaded for the second Estúdio');

  assert.equal(fs.realpathSync(packagesOf(first)), fs.realpathSync(packagesOf(second)));
  assert.ok(fs.realpathSync(packagesOf(first)).startsWith(fs.realpathSync(m.copies)));
  assert.deepEqual([m.check(second).remotion, m.check(second).remotionOnComputer], ['ok', false]);
});

test('the session-start line says that linking needs no question only when nothing else is missing', () => {
  const m = computer();
  m.prepare(estudioIn(m, 'Canal Um'));
  const line = m.hookLine(estudioIn(m, 'Canal Dois'));
  assert.match(line, /missing.* remotion\. Before editing/, 'this computer lacks other programs too');
  assert.doesNotMatch(line, /needs no question/);
});

test('an Estúdio with a package of its own gets another shared copy, and one with the same packages uses it', () => {
  const m = computer();
  const extra = manifestWith({ dependencies: { lodash: '4.17.21' } });
  m.prepare(estudioIn(m, 'Canal Um'));
  assert.match(m.prepare(estudioIn(m, 'Canal Dois', extra)).stdout, DOWNLOADING);
  assert.match(m.prepare(estudioIn(m, 'Canal Três', extra)).stdout, ALREADY_HERE);
  assert.equal(copiesIn(m).length, 2);
  assert.equal(m.calls().length, 2);
});

test('an outdated Estúdio with packages of its own leaves them for the shared copy and keeps the browser it had', () => {
  const m = computer();
  const estudio = estudioIn(m, 'Canal Um', manifestWith({ remotion: OLD_REMOTION }));
  packagesIn(packagesOf(estudio), packagesAt(OLD_REMOTION));
  fs.mkdirSync(path.dirname(path.join(packagesOf(estudio), BROWSER_FILE)), { recursive: true });
  fs.writeFileSync(path.join(packagesOf(estudio), BROWSER_FILE), '158');

  const r = m.prepare(estudio);
  assert.equal(r.status, 0, r.said);
  assert.ok(isLink(packagesOf(estudio)));
  assert.equal(fs.readFileSync(path.join(packagesOf(estudio), BROWSER_FILE), 'utf8'), '158');
  assert.deepEqual(fs.readdirSync(estudio).sort(), ['estudio.json', 'node_modules', 'package.json'], 'the old packages are gone');
});

test('an Estúdio whose own packages are current is left as it is', () => {
  const m = computer();
  const estudio = estudioIn(m, 'Canal Um');
  packagesIn(packagesOf(estudio), packagesAt(REMOTION_PIN));
  assert.match(m.prepare(estudio).stdout, /já estava pronto/);
  assert.equal(isLink(packagesOf(estudio)), false);
  assert.equal(fs.existsSync(m.copies), false);
});

test('a download that fails leaves an outdated Estúdio with the packages it had', () => {
  const m = computer();
  const estudio = estudioIn(m, 'Canal Um', manifestWith({ remotion: OLD_REMOTION }));
  packagesIn(packagesOf(estudio), packagesAt(OLD_REMOTION));
  const r = m.prepare(estudio, { NPM_STUB_FAILURES: '99' });
  assert.equal(r.status, 1, r.said);
  assert.equal(JSON.parse(fs.readFileSync(path.join(packagesOf(estudio), 'remotion', 'package.json'), 'utf8')).version, OLD_REMOTION);
  assert.equal(fs.existsSync(m.copies), false);
});

test('an old copy stays while an Estúdio uses it, and leaves the disk with the last one', () => {
  const m = computer();
  const old = manifestWith({ remotion: OLD_REMOTION });
  const [first, second] = [estudioIn(m, 'Canal Um', old), estudioIn(m, 'Canal Dois', old)];
  const oldCopy = oldCopyUsedBy(m, [first, second]);

  assert.equal(m.prepare(first).status, 0);
  assert.ok(copiesIn(m).includes(oldCopy), 'the second Estúdio still opens it');
  assert.equal(JSON.parse(fs.readFileSync(path.join(packagesOf(second), 'remotion', 'package.json'), 'utf8')).version, OLD_REMOTION);

  assert.match(m.prepare(second).stdout, ALREADY_HERE);
  assert.equal(copiesIn(m).includes(oldCopy), false);
  assert.equal(copiesIn(m).length, 1);
});

test('an old copy stays while the disk of an Estúdio that used it is unplugged, and leaves when that Estúdio was deleted', () => {
  const m = computer();
  const estudio = estudioIn(m, 'Canal Um', manifestWith({ remotion: OLD_REMOTION }));
  const oldCopy = oldCopyUsedBy(m, [path.join(m.root, 'disco externo', 'Canal Dois')]);
  assert.equal(m.prepare(estudio).status, 0);
  assert.ok(copiesIn(m).includes(oldCopy));

  fs.mkdirSync(path.join(m.root, 'disco externo'));
  assert.equal(m.prepare(estudioIn(m, 'Canal Três')).status, 0);
  assert.equal(copiesIn(m).includes(oldCopy), false);
});

const OF_THIS_ESTUDIO_ONLY = {
  'a package from a folder of hers': { dependencies: { cenas: 'file:./cenas' } },
  'a step of its own after the install': { scripts: { postinstall: 'node ajustar.mjs' } },
};

for (const [what, manifest] of Object.entries(OF_THIS_ESTUDIO_ONLY)) {
  test(`an Estúdio with ${what} keeps its packages inside its folder`, () => {
    const m = computer();
    const estudio = estudioIn(m, 'Canal Um', manifestWith(manifest));
    const r = m.prepare(estudio);
    assert.equal(r.status, 0, r.said);
    assert.match(r.stdout, OWN_COPY);
    assert.equal(isLink(packagesOf(estudio)), false);
    assert.equal(m.check(estudio).remotion, 'ok');
  });
}

test('on a disk that takes no links the Estúdio gets its own copy', () => {
  const m = computer();
  const estudio = estudioIn(m, 'Canal Um', manifestWith({ remotion: OLD_REMOTION }));
  packagesIn(packagesOf(estudio), packagesAt(OLD_REMOTION));
  const noLinks = path.join(m.root, 'no-links.cjs');
  fs.writeFileSync(noLinks, "require('node:fs').symlinkSync = () => { throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); };\n");
  const r = m.prepare(estudio, { NODE_OPTIONS: `--require "${noLinks}"` });
  assert.equal(r.status, 0, r.said);
  assert.match(r.stdout, OWN_COPY);
  assert.equal(isLink(packagesOf(estudio)), false);
  assert.equal(m.check(estudio).remotion, 'ok');
});

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assetOf } from './support/release-assets.mjs';
import { storedZip } from './support/zip.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(repoRoot, 'scripts', 'espelhar-vosk.sh');
const listener = JSON.parse(fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'vendor.json'), 'utf8')).sources.find((source) => source.id === 'local-listener');
const TAG = listener.mirror.releaseTag;
const FILES = listener.files.map((file) => file.name);
const ARCHIVE = `${listener.model}.zip`;
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const network = process.env.ESTUDIO_TESTE_REDE === '1' ? {} : { skip: 'set ESTUDIO_TESTE_REDE=1 to download the real archive' };

const tempRoots = [];
after(() => tempRoots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

function sandbox({ releaseExists = false, existingAssets = [], extraFile = null, withoutFile = null } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'espelho vosk '));
  tempRoots.push(root);
  const upstream = path.join(root, 'upstream');
  fs.mkdirSync(upstream);
  const content = {};
  for (const name of FILES) if (name !== withoutFile) content[name] = `model bytes of ${name}\n`;
  const inArchive = Object.fromEntries(Object.entries(content).map(([name, text]) => [`${listener.model}/${name}`, text]));
  if (extraFile) inArchive[`${listener.model}/${extraFile}`] = 'a file nobody listed\n';
  const archive = storedZip(inArchive);
  fs.writeFileSync(path.join(upstream, ARCHIVE), archive);
  const bin = path.join(root, 'bin');
  fs.mkdirSync(bin);
  const calls = path.join(root, 'gh-calls.log');
  const assets = path.join(root, 'assets.txt');
  fs.writeFileSync(assets, existingAssets.map((line) => `${line}\n`).join(''));
  fs.writeFileSync(path.join(root, 'release-exists'), releaseExists ? 'yes' : 'no');
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh
echo "$*" >> "${calls}"
case "$1 $2" in
  "release view")
    if [ "$(cat "${root}/release-exists")" = yes ]; then
      case "$*" in *--jq*) cat "${assets}" ;; esac
      exit 0
    fi
    echo "release not found" >&2; exit 1 ;;
  "release create") echo yes > "${root}/release-exists"; exit 0 ;;
  "release upload") exit 0 ;;
esac
echo "unexpected gh call: $*" >&2; exit 9
`, { mode: 0o755 });
  const env = {
    PATH: `${bin}:${process.env.PATH}`,
    HOME: root,
    MIRROR_UPSTREAM_BASE: pathToFileURL(upstream).href,
    MIRROR_REPO: 'example/studio',
    MIRROR_ARCHIVE_SHA256: sha256(archive),
  };
  const ghCalls = () => (fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean) : []);
  return { root, env, content, ghCalls };
}

const run = (env, args = []) => spawnSync('/bin/sh', [script, ...args], { encoding: 'utf8', env, timeout: 60_000 });

test('--dry-run prints each unpacked model file with its sha256 and flat Release URL and never calls gh', () => {
  const sb = sandbox();

  const r = run(sb.env, ['--dry-run']);

  assert.equal(r.status, 0, r.stderr);
  const entries = JSON.parse(r.stdout);
  assert.deepEqual(entries.map((entry) => entry.name), FILES);
  for (const entry of entries) {
    assert.equal(entry.sha256, sha256(sb.content[entry.name]), `${entry.name}: sha256`);
    assert.equal(entry.url, `https://github.com/example/studio/releases/download/${TAG}/${assetOf(entry.name)}`);
  }
  assert.deepEqual(sb.ghCalls(), []);
});

test('the files and URLs the script prints are the ones vendor.json lists', () => {
  const sb = sandbox();

  const r = run(sb.env, ['--dry-run']);

  const printed = JSON.parse(r.stdout).map((entry) => ({ name: entry.name, url: entry.url.replace('example/studio', 'rodrigorjsf/studio') }));
  assert.deepEqual(printed, listener.files.map((file) => ({ name: file.name, url: file.url })));
});

test('a first run creates the Release named in the manifest and uploads each model file as a flat asset', () => {
  const sb = sandbox();

  const r = run(sb.env);

  assert.equal(r.status, 0, r.stderr);
  const calls = sb.ghCalls();
  assert.equal(calls.filter((call) => call.startsWith('release create')).length, 1);
  assert.ok(calls.find((call) => call.startsWith('release create')).includes(TAG));
  const uploaded = calls.filter((call) => call.startsWith('release upload'));
  assert.equal(uploaded.length, FILES.length);
  for (const name of FILES) assert.ok(uploaded.some((call) => call.endsWith(`/${assetOf(name)} --repo example/studio --clobber`)), `${assetOf(name)} uploaded`);
});

test('a re-run against an existing Release uploads only the assets that are missing or differ in size', () => {
  const probe = sandbox();
  const sizeOf = (name) => Buffer.byteLength(probe.content[name]);
  const kept = FILES.filter((name) => name !== FILES[1] && name !== FILES[5]);
  const sb = sandbox({
    releaseExists: true,
    existingAssets: [...kept.map((name) => `${assetOf(name)} ${sizeOf(name)}`), `${assetOf(FILES[5])} 1`],
  });

  const r = run(sb.env);

  assert.equal(r.status, 0, r.stderr);
  assert.equal(sb.ghCalls().filter((call) => call.startsWith('release create')).length, 0, 'the Release is not duplicated');
  const uploaded = sb.ghCalls().filter((call) => call.startsWith('release upload'));
  assert.deepEqual(FILES.filter((name) => uploaded.some((call) => call.includes(`/${assetOf(name)} `))).sort(), [FILES[1], FILES[5]].sort());
});

test('an archive whose sha256 is not the pinned one stops the run before anything is published', () => {
  const sb = sandbox();
  delete sb.env.MIRROR_ARCHIVE_SHA256;

  const r = run(sb.env);

  assert.equal(r.status, 1);
  assert.match(r.stderr, /pinned sha256 6e1ce909032e1afa7a88e68a3d628ecafff302bdf195befab308826c395e93b7/);
  assert.deepEqual(sb.ghCalls(), []);
  assert.equal(r.stdout, '');
});

for (const [why, options] of [
  ['carrying a file nobody listed', { extraFile: 'new.conf' }],
  ['missing a listed file', { withoutFile: 'mfcc.conf' }],
]) {
  test(`an archive ${why} stops the run before anything is published`, () => {
    const sb = sandbox(options);

    const r = run(sb.env);

    assert.equal(r.status, 1);
    assert.match(r.stderr, /not the ones this script lists/);
    assert.deepEqual(sb.ghCalls(), []);
    assert.equal(r.stdout, '');
  });
}

test('an archive the upstream cannot serve fails the run before anything is published', () => {
  const sb = sandbox();
  fs.rmSync(path.join(sb.root, 'upstream', ARCHIVE));

  const r = run(sb.env);

  assert.notEqual(r.status, 0);
  assert.deepEqual(sb.ghCalls(), []);
});

test('an unknown option is a usage error', () => {
  const r = run(sandbox().env, ['--dir', '/tmp']);

  assert.equal(r.status, 2);
  assert.equal(r.stdout, '');
});

test('against the real upstream, the pinned archive unpacks to exactly the files and checksums vendor.json lists, and nothing is published', network, () => {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'espelho vosk real '));
  tempRoots.push(bin);
  fs.writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\necho "gh must not run: $*" >&2\nexit 9\n', { mode: 0o755 });

  const r = spawnSync('/bin/sh', [script, '--dry-run'], { encoding: 'utf8', env: { PATH: `${bin}:${process.env.PATH}`, HOME: bin }, timeout: 300_000 });

  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), listener.files);
});

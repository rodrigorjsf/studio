import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(repoRoot, 'scripts', 'espelhar-voz.sh');
const voice = JSON.parse(fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'vendor.json'), 'utf8')).sources.find((source) => source.id === 'local-voice');
const TAG = voice.mirror.releaseTag;
const FILES = voice.files.map((file) => file.name);
const MODEL_CARD = '# Model card for cadu (medium)\n\n## Dataset\n\n* License: CC0\n\n## Training\n\nFinetuned from the rdh base model (medium quality; nl_BE, one Flemish speaker, CC0), with MRD and SDP.\n';

const tempRoots = [];
after(() => tempRoots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

function sandbox({ releaseExists = false, existingAssets = [], modelCard = MODEL_CARD } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'espelho voz '));
  tempRoots.push(root);
  const upstream = path.join(root, 'upstream');
  fs.mkdirSync(upstream);
  const content = {};
  for (const name of FILES) {
    content[name] = name === 'MODEL_CARD' ? modelCard : `voice bytes of ${name}\n`;
    fs.writeFileSync(path.join(upstream, name), content[name]);
  }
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
  };
  const ghCalls = () => (fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean) : []);
  return { root, env, content, ghCalls };
}

const run = (env, args = []) => spawnSync('/bin/sh', [script, ...args], { encoding: 'utf8', env, timeout: 60_000 });
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

test('--dry-run prints each voice file with its sha256 and Release URL and never calls gh', () => {
  const sb = sandbox();

  const r = run(sb.env, ['--dry-run']);

  assert.equal(r.status, 0, r.stderr);
  const entries = JSON.parse(r.stdout);
  assert.deepEqual(entries.map((entry) => entry.name), FILES);
  for (const entry of entries) {
    assert.equal(entry.sha256, sha256(sb.content[entry.name]), `${entry.name}: sha256`);
    assert.equal(entry.url, `https://github.com/example/studio/releases/download/${TAG}/${entry.name}`);
  }
  assert.deepEqual(sb.ghCalls(), []);
});

test('a first run creates the Release named in the manifest and uploads the voice files as separate assets', () => {
  const sb = sandbox();

  const r = run(sb.env);

  assert.equal(r.status, 0, r.stderr);
  const calls = sb.ghCalls();
  assert.equal(calls.filter((call) => call.startsWith('release create')).length, 1);
  assert.ok(calls.find((call) => call.startsWith('release create')).includes(TAG));
  const uploaded = calls.filter((call) => call.startsWith('release upload'));
  for (const name of FILES) assert.ok(uploaded.some((call) => call.includes(`/${name}`)), `${name} uploaded`);
});

test('the Release tag and the files the script publishes are the ones vendor.json lists', () => {
  const sb = sandbox();

  const r = run(sb.env, ['--dry-run']);

  const published = JSON.parse(r.stdout).map((entry) => entry.url.replace('example/studio', 'rodrigorjsf/studio'));
  assert.deepEqual(published, voice.files.map((file) => file.url));
});

test('a re-run against an existing Release uploads only the assets that are missing or differ in size', () => {
  const probe = sandbox();
  const sizeOf = (text) => Buffer.byteLength(text);
  const sb = sandbox({ releaseExists: true, existingAssets: [`${FILES[1]} ${sizeOf(probe.content[FILES[1]])}`, `${FILES[2]} 1`] });

  const r = run(sb.env);

  assert.equal(r.status, 0, r.stderr);
  assert.equal(sb.ghCalls().filter((call) => call.startsWith('release create')).length, 0, 'the Release is not duplicated');
  const uploaded = sb.ghCalls().filter((call) => call.startsWith('release upload'));
  assert.deepEqual(FILES.filter((name) => uploaded.some((call) => call.includes(`/${name}`))).sort(), [FILES[0], FILES[2]].sort());
  assert.ok(uploaded.every((call) => call.includes('--clobber')));
});

test('--force replaces every asset even when its size already matches', () => {
  const probe = sandbox();
  const sb = sandbox({ releaseExists: true, existingAssets: FILES.map((name) => `${name} ${Buffer.byteLength(probe.content[name])}`) });

  const r = run(sb.env, ['--force']);

  assert.equal(r.status, 0, r.stderr);
  const uploaded = sb.ghCalls().filter((call) => call.startsWith('release upload'));
  for (const name of FILES) assert.ok(uploaded.some((call) => call.includes(`/${name}`) && call.includes('--clobber')), `${name} replaced`);
});

test('a file the upstream cannot serve fails the run before anything is published', () => {
  const sb = sandbox();
  fs.rmSync(path.join(sb.root, 'upstream', FILES[0]));

  const r = run(sb.env);

  assert.notEqual(r.status, 0);
  assert.deepEqual(sb.ghCalls(), []);
});

for (const [why, modelCard] of [
  ['an older copy fine-tuned from the lessac voice', MODEL_CARD.replace('the rdh base model (medium quality; nl_BE, one Flemish speaker, CC0)', 'U.S. English lessac voice (medium quality)')],
  ['recordings that are not CC0', MODEL_CARD.replace('License: CC0', 'License: CC BY-NC 4.0')],
]) {
  test(`a MODEL_CARD that describes ${why} stops the run before anything is published`, () => {
    const sb = sandbox({ modelCard });

    const r = run(sb.env);

    assert.equal(r.status, 1);
    assert.match(r.stderr, /does not qualify for commercial use/);
    assert.deepEqual(sb.ghCalls(), []);
    assert.equal(r.stdout, '');
  });
}

test('an unknown option is a usage error', () => {
  const r = run(sandbox().env, ['--dir', '/tmp']);

  assert.equal(r.status, 2);
  assert.equal(r.stdout, '');
});

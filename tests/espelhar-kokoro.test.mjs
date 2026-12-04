import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { standInGh } from './support/stand-in-gh.mjs';
import { storedZip } from './support/zip.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(repoRoot, 'scripts', 'espelhar-kokoro.sh');
const vendor = JSON.parse(fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'vendor.json'), 'utf8'));
const TAG = 'voz-kokoro-pm-alex-b85309f';
const MODEL = 'kokoro-v1.0.onnx';
const VECTOR = 'pm_alex.npy';
const NOTICE = 'LICENSE';
const FILES = [MODEL, VECTOR, NOTICE];
const APACHE_LICENSE = '                                 Apache License\n                           Version 2.0, January 2004\n\n   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION\n\n   END OF TERMS AND CONDITIONS\n';
const MIT_LICENSE = 'MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software.\n';
const network = process.env.ESTUDIO_TESTE_REDE === '1' ? {} : { skip: 'set ESTUDIO_TESTE_REDE=1 to download the real upstream files (about 354 MB)' };

const tempRoots = [];
after(() => tempRoots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

function sandbox({ releaseExists = false, existingAssets = [], license = APACHE_LICENSE, voices = ['af_alloy', 'pm_alex', 'pm_santa'] } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'espelho kokoro '));
  tempRoots.push(root);
  const upstream = path.join(root, 'upstream');
  fs.mkdirSync(upstream);
  const model = 'kokoro model bytes\n';
  const vectors = Object.fromEntries(voices.map((voice) => [`${voice}.npy`, `${voice} style vectors\n`]));
  const bank = storedZip(vectors);
  fs.writeFileSync(path.join(upstream, MODEL), model);
  fs.writeFileSync(path.join(upstream, 'voices-v1.0.bin'), bank);
  fs.writeFileSync(path.join(upstream, NOTICE), license);
  const gh = standInGh(root, { releaseExists, existingAssets });
  const env = {
    PATH: `${gh.bin}:${process.env.PATH}`,
    HOME: root,
    MIRROR_UPSTREAM_BASE: pathToFileURL(upstream).href,
    MIRROR_REPO: 'example/studio',
    MIRROR_MODEL_SHA256: sha256(model),
    MIRROR_VOICE_BANK_SHA256: sha256(bank),
  };
  const content = { [MODEL]: model, [VECTOR]: vectors[VECTOR], [NOTICE]: license };
  return { root, upstream, env, content, ghCalls: gh.ghCalls, uploaded: gh.uploaded };
}

const run = (env, args = []) => spawnSync('/bin/sh', [script, ...args], { encoding: 'utf8', env, timeout: 60_000 });

test('--dry-run prints the model, the pm_alex vector and the licence with their sha256 and Release URLs and never calls gh', () => {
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

test('a first run creates the Release and uploads the model, the vector and the licence as separate assets, the vector holding only pm_alex', () => {
  const sb = sandbox();

  const r = run(sb.env);

  assert.equal(r.status, 0, r.stderr);
  const calls = sb.ghCalls();
  assert.equal(calls.filter((call) => call.startsWith('release create')).length, 1);
  assert.ok(calls.find((call) => call.startsWith('release create')).includes(TAG));
  const uploaded = sb.uploaded();
  assert.deepEqual(Object.keys(uploaded).sort(), [...FILES].sort());
  for (const name of FILES) assert.equal(uploaded[name].toString(), sb.content[name], `${name}: the uploaded bytes`);
});

test('a re-run against an existing Release uploads only the assets that are missing or differ in size', () => {
  const probe = sandbox();
  const sizeOf = (name) => Buffer.byteLength(probe.content[name]);
  const sb = sandbox({ releaseExists: true, existingAssets: [`${MODEL} ${sizeOf(MODEL)}`, `${VECTOR} 1`] });

  const r = run(sb.env);

  assert.equal(r.status, 0, r.stderr);
  assert.equal(sb.ghCalls().filter((call) => call.startsWith('release create')).length, 0, 'the Release is not duplicated');
  assert.deepEqual(Object.keys(sb.uploaded()).sort(), [NOTICE, VECTOR].sort());
  assert.ok(sb.ghCalls().filter((call) => call.startsWith('release upload')).every((call) => call.includes('--clobber')));
});

test('--force replaces every asset even when its size already matches', () => {
  const probe = sandbox();
  const sb = sandbox({ releaseExists: true, existingAssets: FILES.map((name) => `${name} ${Buffer.byteLength(probe.content[name])}`) });

  const r = run(sb.env, ['--force']);

  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(Object.keys(sb.uploaded()).sort(), [...FILES].sort());
});

test('a file the upstream cannot serve fails the run before anything is published', () => {
  const sb = sandbox();
  fs.rmSync(path.join(sb.upstream, 'voices-v1.0.bin'));

  const r = run(sb.env);

  assert.notEqual(r.status, 0);
  assert.deepEqual(sb.ghCalls(), []);
});

test('a model whose sha256 is not the pinned one stops the run before anything is published', () => {
  const sb = sandbox();
  delete sb.env.MIRROR_MODEL_SHA256;

  const r = run(sb.env);

  assert.equal(r.status, 1);
  assert.match(r.stderr, /pinned sha256 beb0d1848dee9a49da392cc3df26958d46cfa35d321edf434f52949153f0df3a/);
  assert.deepEqual(sb.ghCalls(), []);
  assert.equal(r.stdout, '');
});

test('a voice bank whose sha256 is not the pinned one stops the run before anything is published', () => {
  const sb = sandbox();
  delete sb.env.MIRROR_VOICE_BANK_SHA256;

  const r = run(sb.env);

  assert.equal(r.status, 1);
  assert.match(r.stderr, /pinned sha256 bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d/);
  assert.deepEqual(sb.ghCalls(), []);
  assert.equal(r.stdout, '');
});

test('a voice bank without pm_alex stops the run before anything is published', () => {
  const sb = sandbox({ voices: ['af_alloy', 'pm_santa'] });

  const r = run(sb.env);

  assert.equal(r.status, 1);
  assert.match(r.stderr, /pm_alex/);
  assert.deepEqual(sb.ghCalls(), []);
  assert.equal(r.stdout, '');
});

test('an upstream licence text that no longer reads Apache-2.0 publishes nothing and says why', () => {
  const sb = sandbox({ license: MIT_LICENSE });

  const r = run(sb.env);

  assert.equal(r.status, 1);
  assert.match(r.stderr, /no longer reads Apache-2\.0/);
  assert.match(r.stderr, /nothing was published/);
  assert.deepEqual(sb.ghCalls(), []);
  assert.equal(r.stdout, '');
});

test('an unknown option is a usage error', () => {
  const r = run(sandbox().env, ['--dir', '/tmp']);

  assert.equal(r.status, 2);
  assert.equal(r.stdout, '');
});

test('the Release tag, the files and the URLs the script prints are the ones vendor.json lists for the Kokoro voice', () => {
  const kokoro = vendor.sources.find((source) => source.id === 'kokoro-voice');
  assert.ok(kokoro, 'vendor.json has a kokoro-voice source');

  const r = run(sandbox().env, ['--dry-run']);

  const printed = JSON.parse(r.stdout).map((entry) => ({ name: entry.name, url: entry.url.replace('example/studio', 'rodrigorjsf/studio') }));
  assert.deepEqual(printed, kokoro.files.map((file) => ({ name: file.name, url: file.url })));
  assert.equal(kokoro.mirror.releaseTag, TAG);
});

test('against the real upstream, the pinned files give exactly the checksums vendor.json lists, and nothing is published', network, () => {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'espelho kokoro real '));
  tempRoots.push(bin);
  fs.writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\necho "gh must not run: $*" >&2\nexit 9\n', { mode: 0o755 });

  const r = spawnSync('/bin/sh', [script, '--dry-run'], { encoding: 'utf8', env: { PATH: `${bin}:${process.env.PATH}`, HOME: bin }, timeout: 600_000 });

  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), vendor.sources.find((source) => source.id === 'kokoro-voice').files);
});

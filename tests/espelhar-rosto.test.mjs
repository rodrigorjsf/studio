import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { refusingGh, standInGh } from './support/stand-in-gh.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(repoRoot, 'scripts', 'espelhar-rosto.sh');
const vendor = JSON.parse(fs.readFileSync(path.join(repoRoot, 'plugin', 'estudio', 'vendor.json'), 'utf8'));
const TAG = 'rosto-yunet-2026may-26cc381';
const MODEL = 'face_detection_yunet_2026may.onnx';
const NOTICE = 'LICENSE';
const FILES = [MODEL, NOTICE];
const MIT_LICENSE = 'MIT License\n\nCopyright (c) 2020 Shiqi Yu <shiqi.yu@gmail.com>\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.\n';
const MIT_LICENSE_WITH_ANOTHER_HOLDER = MIT_LICENSE.replace('Shiqi Yu', 'Someone Else');
const GPL_LICENSE = 'GNU GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007\n';
const network = process.env.ESTUDIO_TESTE_REDE === '1' ? {} : { skip: 'set ESTUDIO_TESTE_REDE=1 to download the real upstream files (about 230 KB)' };

const tempRoots = [];
after(() => tempRoots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

function sandbox({ releaseExists = false, existingAssets = [], license = MIT_LICENSE, pinnedLicense = MIT_LICENSE } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'espelho rosto '));
  tempRoots.push(root);
  const upstream = path.join(root, 'upstream');
  fs.mkdirSync(upstream);
  const model = 'face detector model bytes\n';
  fs.writeFileSync(path.join(upstream, MODEL), model);
  fs.writeFileSync(path.join(upstream, NOTICE), license);
  const gh = standInGh(root, { releaseExists, existingAssets });
  const env = {
    PATH: `${gh.bin}:${process.env.PATH}`,
    HOME: root,
    MIRROR_UPSTREAM_BASE: pathToFileURL(upstream).href,
    MIRROR_REPO: 'example/studio',
    MIRROR_MODEL_SHA256: sha256(model),
    MIRROR_LICENSE_SHA256: sha256(pinnedLicense),
  };
  const content = { [MODEL]: model, [NOTICE]: license };
  return { root, upstream, env, content, ghCalls: gh.ghCalls, uploaded: gh.uploaded };
}

const run = (env, args = []) => spawnSync('/bin/sh', [script, ...args], { encoding: 'utf8', env, timeout: 60_000 });

test('--dry-run prints the model and the licence with their sha256 and Release URLs and never calls gh', () => {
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

test('a first run creates the Release and uploads the model and the licence as separate assets', () => {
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
  const sb = sandbox({ releaseExists: true, existingAssets: [`${MODEL} ${Buffer.byteLength(probe.content[MODEL])}`, `${NOTICE} 1`] });

  const r = run(sb.env);

  assert.equal(r.status, 0, r.stderr);
  assert.equal(sb.ghCalls().filter((call) => call.startsWith('release create')).length, 0, 'the Release is not duplicated');
  assert.deepEqual(Object.keys(sb.uploaded()), [NOTICE]);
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
  fs.rmSync(path.join(sb.upstream, MODEL));

  const r = run(sb.env);

  assert.notEqual(r.status, 0);
  assert.deepEqual(sb.ghCalls(), []);
});

test('--dry-run refuses a model whose sha256 is not the pinned one and prints no manifest', () => {
  const sb = sandbox();
  delete sb.env.MIRROR_MODEL_SHA256;

  const r = run(sb.env, ['--dry-run']);

  assert.equal(r.status, 1);
  assert.match(r.stderr, /pinned sha256 ebafce4e3c118d6554634be5c27ab333b4c047a9a8c3faf1d7cf93101c22f0f0/);
  assert.match(r.stderr, /nothing was published/);
  assert.deepEqual(sb.ghCalls(), []);
  assert.equal(r.stdout, '');
});

test('--dry-run refuses an upstream licence text that no longer reads MIT, and says why', () => {
  const sb = sandbox({ license: GPL_LICENSE, pinnedLicense: GPL_LICENSE });

  const r = run(sb.env, ['--dry-run']);

  assert.equal(r.status, 1);
  assert.match(r.stderr, /no longer reads MIT/);
  assert.match(r.stderr, /nothing was published/);
  assert.deepEqual(sb.ghCalls(), []);
  assert.equal(r.stdout, '');
});

test('--dry-run refuses a licence that still reads MIT but is not the pinned text', () => {
  const sb = sandbox({ license: MIT_LICENSE_WITH_ANOTHER_HOLDER });

  const r = run(sb.env, ['--dry-run']);

  assert.equal(r.status, 1);
  assert.match(r.stderr, /LICENSE no longer has the pinned sha256 [0-9a-f]{64}/);
  assert.match(r.stderr, /nothing was published/);
  assert.deepEqual(sb.ghCalls(), []);
  assert.equal(r.stdout, '');
});

test('without an override the pinned licence is the upstream text of the pinned commit, so any other text is refused', () => {
  const sb = sandbox();
  delete sb.env.MIRROR_LICENSE_SHA256;

  const r = run(sb.env, ['--dry-run']);

  assert.equal(r.status, 1);
  assert.match(r.stderr, /pinned sha256 c83b8120c50ccbd4c4f96edf53141bdd566ebb8f8e9227e415326aa1b1aba958/);
});

test('an unknown option is a usage error', () => {
  const r = run(sandbox().env, ['--dir', '/tmp']);

  assert.equal(r.status, 2);
  assert.equal(r.stdout, '');
});

test('the Release tag, the files and the URLs the script prints are the ones vendor.json lists for the face detector', () => {
  const detector = vendor.sources.find((source) => source.id === 'face-detector');
  assert.ok(detector, 'vendor.json has a face-detector source');

  const r = run(sandbox().env, ['--dry-run']);

  const printed = JSON.parse(r.stdout).map((entry) => ({ name: entry.name, url: entry.url.replace('example/studio', 'rodrigorjsf/studio') }));
  assert.deepEqual(printed, detector.files.map((file) => ({ name: file.name, url: file.url })));
  assert.equal(detector.mirror.releaseTag, TAG);
});

test('against the real upstream, the pinned files give exactly the checksums vendor.json lists, and nothing is published', network, () => {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'espelho rosto real '));
  tempRoots.push(bin);
  refusingGh(bin);

  const r = spawnSync('/bin/sh', [script, '--dry-run'], { encoding: 'utf8', env: { PATH: `${bin}:${process.env.PATH}`, HOME: bin }, timeout: 120_000 });

  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), vendor.sources.find((source) => source.id === 'face-detector').files);
});

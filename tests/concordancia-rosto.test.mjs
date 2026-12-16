import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newTemporaryFolder } from './support/temporary-folder.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(repoRoot, 'scripts', 'concordancia-rosto.mjs');

const box = (x, y, largura = 0.3, altura = 0.2) => ({ x, y, largura, altura });

function agreement(manual, detector) {
  const folder = newTemporaryFolder('estudio-concordancia-');
  fs.writeFileSync(path.join(folder, 'manual.json'), JSON.stringify(manual));
  fs.writeFileSync(path.join(folder, 'detector.json'), JSON.stringify(detector));
  const r = spawnSync(process.execPath, [script, path.join(folder, 'manual.json'), path.join(folder, 'detector.json')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout)[0];
}

const track = (boxes) => boxes.map((rosto, index) => ({ t: index, rosto }));

test('two measurements of the same boxes agree completely, frame by frame and as a Zona do rosto', () => {
  const boxes = [box(0.3, 0.2), box(0.35, 0.2), box(0.4, 0.22)];

  const result = agreement(track(boxes), track(boxes));

  assert.deepEqual({ frames: result.frames, compared: result.compared, onlyManual: result.onlyManual, onlyDetector: result.onlyDetector }, { frames: 3, compared: 3, onlyManual: 0, onlyDetector: 0 });
  assert.deepEqual(result.overlap, { median: 1, least: 1 });
  assert.deepEqual(result.edgeGap, { median: 0, greatest: 0 });
  assert.equal(result.zone.overlap, 1);
  assert.equal(result.zone.detectorCoversManual, true);
});

test('a detector box shifted by 0.03 of the frame overlaps 0.818 of the manual one and is 0.03 off on the edges it moved', () => {
  const manual = track([box(0.3, 0.2), box(0.3, 0.2)]);
  const detector = track([box(0.33, 0.2), box(0.33, 0.2)]);

  const result = agreement(manual, detector);

  assert.deepEqual(result.overlap, { median: 0.818, least: 0.818 });
  assert.deepEqual(result.edgeGap, { median: 0.015, greatest: 0.03 });
  assert.equal(result.zone.detectorCoversManual, false, 'its zone starts 0.03 to the right of hers');
});

test('a frame the detector left without a face is counted apart and does not count in the overlap', () => {
  const manual = track([box(0.3, 0.2), box(0.4, 0.2), box(0.5, 0.2)]);
  const detector = track([box(0.3, 0.2), null, box(0.5, 0.2)]);

  const result = agreement(manual, detector);

  assert.equal(result.onlyManual, 1);
  assert.equal(result.compared, 2);
  assert.equal(result.zone.detectorCoversManual, true, 'the union of the other two boxes still holds the middle one');
});

test('a command line without pairs of files prints its usage and exits 2', () => {
  const r = spawnSync(process.execPath, [script, 'only-one.json'], { encoding: 'utf8' });

  assert.equal(r.status, 2);
  assert.match(r.stderr, /usage/);
});

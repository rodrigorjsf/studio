import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { newTemporaryFolder } from './support/temporary-folder.mjs';
import { pixelsNear, streamsOf, tools } from './support/tools.mjs';
import {
  BOX_TOLERANCE, detectFaces, detectorScript, headBoxIn, measurementsOf, modelsFolder, needsFaceDetector, needsPython,
  placedPortrait, samplesOf, writeFrameWith,
} from './support/face-detector.mjs';

const GREEN_BOX = '#50dc50';
const YELLOW_UNION = '#ffdc00';
const MAGENTA_REVIEW = '#ff00ff';
const SHEET_LONG_SIDE = 1568;

const PLACEMENTS = {
  large: { width: 512, left: 0, top: 0 },
  centered: { width: 300, left: 106, top: 100 },
  lowerRight: { width: 220, left: 280, top: 520 },
};

function framesFolder(frames) {
  const folder = newTemporaryFolder('estúdio rosto ');
  const files = frames.map((frame, index) => {
    const file = path.join(folder, `frame_${String(index + 1).padStart(4, '0')}.jpg`);
    frame(file);
    return file;
  });
  return { folder, samples: samplesOf(folder, files), files };
}

const faceless = (file) => writeFrameWith(file, '[0:v]crop=610:230:0:560,scale=512:-2[p];[1:v][p]overlay=0:100');
const sidewaysHead = (file) => writeFrameWith(file, '[0:v]scale=400:-2,rotate=90*PI/180:c=gray:ow=512:oh=512[p];[1:v][p]overlay=0:100');
const closeUp = (file) => writeFrameWith(file, '[0:v]scale=1500:-2,crop=512:910:500:100');
const twoFaces = (file) => writeFrameWith(file, '[0:v]split[a][b];[a]scale=250:-2[left];[b]scale=250:-2[right];[1:v][left]overlay=3:100[half];[half][right]overlay=259:100');

test('the detector measures the head of a face where it is, within a stated tolerance of the known box', needsFaceDetector, () => {
  const placements = Object.values(PLACEMENTS);
  const { folder, samples } = framesFolder(placements.map((placement) => (file) => placedPortrait(file, placement)));

  const report = detectFaces(samples);

  const measured = measurementsOf(folder);
  assert.equal(measured.length, placements.length);
  placements.forEach((placement, index) => {
    const known = headBoxIn(placement);
    const box = measured[index].rosto;
    assert.equal(measured[index].t, index);
    for (const edge of ['x', 'y']) assert.ok(Math.abs(box[edge] - known[edge]) <= BOX_TOLERANCE, `frame ${index} ${edge}: ${box[edge]} against ${known[edge]}`);
    assert.ok(Math.abs(box.x + box.largura - known.x - known.largura) <= BOX_TOLERANCE, `frame ${index} right edge`);
    assert.ok(Math.abs(box.y + box.altura - known.y - known.altura) <= BOX_TOLERANCE, `frame ${index} bottom edge`);
    assert.ok(measured[index].confianca >= report.limiteDeConfianca, `frame ${index} confidence ${measured[index].confianca}`);
  });
  assert.deepEqual(report.revisar, [], 'a clear face needs no review');
  assert.equal(report.quadros, placements.length);
  assert.equal(report.quadrosComRosto, placements.length);
});

test('a frame with no face, a head turned sideways and two faces are each handed to the review with their reason', needsFaceDetector, () => {
  const { folder, samples, files } = framesFolder([
    (file) => placedPortrait(file, PLACEMENTS.centered),
    faceless,
    sidewaysHead,
    twoFaces,
  ]);

  const report = detectFaces(samples);

  const measured = measurementsOf(folder);
  assert.equal(measured[0].rosto !== null, true);
  assert.equal(measured[1].rosto, null, 'no face: no box');
  assert.ok(measured[1].confianca < 0.3, `the strongest candidate of a frame with no face is weak (${measured[1].confianca})`);
  assert.deepEqual(
    report.revisar.map(({ t, motivo, quadro }) => ({ t, motivo, quadro })),
    [
      { t: 1, motivo: 'sem-rosto', quadro: fs.realpathSync(files[1]) },
      { t: 2, motivo: 'confianca-baixa', quadro: fs.realpathSync(files[2]) },
      { t: 3, motivo: 'varios-rostos', quadro: fs.realpathSync(files[3]) },
    ],
  );
  assert.ok(measured[2].rosto !== null && measured[2].confianca < report.limiteDeConfianca, 'a doubtful face still gets its box, so the Zona is never left without it');
  assert.equal(report.quadrosComRosto, 3);
});

test('a close-up that fills the frame is found at half size and needs no review', needsFaceDetector, () => {
  const { folder, samples } = framesFolder([closeUp]);

  const report = detectFaces(samples);

  const [{ rosto, confianca }] = measurementsOf(folder);
  assert.ok(rosto.largura >= 0.9, `the box spans the frame (${rosto.largura})`);
  assert.ok(confianca >= report.limiteDeConfianca, `confidence ${confianca}`);
  assert.deepEqual(report.revisar, []);
});

test('one contact sheet shows every frame with its box and the union, and marks the frames to review', needsFaceDetector, () => {
  const clear = framesFolder(Object.values(PLACEMENTS).map((placement) => (file) => placedPortrait(file, placement)));
  const clearReport = detectFaces(clear.samples);
  const withDoubt = framesFolder([(file) => placedPortrait(file, PLACEMENTS.centered), faceless]);
  const doubtReport = detectFaces(withDoubt.samples);

  assert.equal(clearReport.folhas.length, 1);
  assert.equal(clearReport.folhas[0], path.join(fs.realpathSync(clear.folder), 'folha-de-contato.jpg'));
  const [sheet] = streamsOf(clearReport.folhas[0], 'codec_name,width,height');
  assert.equal(sheet.codec_name, 'mjpeg');
  assert.ok(sheet.width <= SHEET_LONG_SIDE && sheet.height <= SHEET_LONG_SIDE, `${sheet.width}x${sheet.height}`);
  assert.ok(pixelsNear(clearReport.folhas[0], GREEN_BOX, { tolerance: 40 }) > 200, 'each frame has its box drawn');
  assert.ok(pixelsNear(clearReport.folhas[0], YELLOW_UNION, { tolerance: 40 }) > 200, 'the union is drawn on every frame');
  assert.equal(pixelsNear(clearReport.folhas[0], MAGENTA_REVIEW, { tolerance: 40 }), 0, 'nothing to review, nothing outlined');
  assert.ok(pixelsNear(doubtReport.folhas[0], MAGENTA_REVIEW, { tolerance: 40 }) > 200, 'the frame to review is outlined in magenta');
  assert.deepEqual(doubtReport.uniao, measurementsOf(withDoubt.folder)[0].rosto, 'the union of one box is that box');
});

test('a long run is spread over as many contact sheets as keep every frame legible, and an old sheet is never left behind', needsFaceDetector, () => {
  const { folder, samples, files } = framesFolder([(file) => placedPortrait(file, PLACEMENTS.centered)]);
  const more = Array.from({ length: 299 }, (_, index) => path.join(folder, `frame_${String(index + 2).padStart(4, '0')}.jpg`));
  more.forEach((file) => fs.copyFileSync(files[0], file));
  samplesOf(folder, [...files, ...more]);
  fs.writeFileSync(path.join(folder, 'folha-de-contato.jpg'), 'stale');

  const report = detectFaces(samples);

  assert.ok(report.folhas.length >= 2, `${report.folhas.length} sheets`);
  assert.deepEqual(fs.readdirSync(folder).filter((name) => name.startsWith('folha-de-contato')).sort(), report.folhas.map((file) => path.basename(file)).sort());
  for (const sheet of report.folhas) {
    const [{ width, height }] = streamsOf(sheet, 'width,height');
    assert.ok(width <= SHEET_LONG_SIDE && height <= SHEET_LONG_SIDE, `${sheet}: ${width}x${height}`);
  }
});

test('measuring the same frames twice gives the same measurements, byte for byte', needsFaceDetector, () => {
  const { folder, samples } = framesFolder(Object.values(PLACEMENTS).map((placement) => (file) => placedPortrait(file, placement)));
  detectFaces(samples);
  const first = fs.readFileSync(path.join(folder, 'medicoes.json'), 'utf8');
  detectFaces(samples);
  assert.equal(fs.readFileSync(path.join(folder, 'medicoes.json'), 'utf8'), first);
});

test('the frames are found beside amostras.json when the folder they were sampled into has moved', needsFaceDetector, () => {
  const { folder, samples } = framesFolder([(file) => placedPortrait(file, PLACEMENTS.centered)]);
  const recorded = JSON.parse(fs.readFileSync(samples, 'utf8'));
  recorded.frames[0].path = path.join(path.parse(folder).root, 'gone', 'frame_0001.jpg');
  fs.writeFileSync(samples, JSON.stringify(recorded));

  const report = detectFaces(samples);

  assert.equal(report.quadrosComRosto, 1);
});

test('a detector that is not prepared exits 3 and writes nothing, so the Diretor offers the Preparação again', needsPython, () => {
  const { folder, samples } = framesFolder([(file) => placedPortrait(file, PLACEMENTS.centered)]);
  const noModels = newTemporaryFolder('estúdio sem modelos ');

  const r = spawnSync(tools.python, [detectorScript, samples, '--modelos', noModels, '--ffmpeg', tools.ffmpeg], { encoding: 'utf8' });

  assert.equal(r.status, 3);
  assert.match(r.stderr, /Preparação/);
  assert.deepEqual(fs.readdirSync(folder).filter((name) => !name.startsWith('frame_') && name !== 'amostras.json'), []);
});

test('frames of different sizes are refused instead of measured on a stretched picture', needsFaceDetector, () => {
  const { samples } = framesFolder([
    (file) => placedPortrait(file, PLACEMENTS.centered),
    (file) => writeFrameWith(file, '[0:v]scale=300:-2[p];[1:v][p]overlay=106:100,scale=448:910'),
  ]);

  const r = spawnSync(tools.python, [detectorScript, samples, '--modelos', modelsFolder, '--ffmpeg', tools.ffmpeg], { encoding: 'utf8' });

  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /different sizes/);
});

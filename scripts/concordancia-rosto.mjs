#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { measureZone } from '../plugin/estudio/scripts/lib/ingest.mjs';

const SAME_TIME = 0.05;
const USAGE = 'usage: node scripts/concordancia-rosto.mjs <manual medicoes.json> <detector medicoes.json> [<manual> <detector> ...]';

const round = (value) => Math.round(value * 1000) / 1000;
const right = (box) => box.x + box.largura;
const bottom = (box) => box.y + box.altura;

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  return sorted.length === 0 ? null : sorted.length % 2 ? sorted[Math.floor(middle)] : (sorted[middle - 1] + sorted[middle]) / 2;
};

function overlapRatio(first, second) {
  const across = Math.max(0, Math.min(right(first), right(second)) - Math.max(first.x, second.x));
  const down = Math.max(0, Math.min(bottom(first), bottom(second)) - Math.max(first.y, second.y));
  const shared = across * down;
  return shared / (first.largura * first.altura + second.largura * second.altura - shared);
}

const edgesOf = (first, second) => [first.x - second.x, first.y - second.y, right(first) - right(second), bottom(first) - bottom(second)];

function zoneOf(measurements) {
  const times = measurements.map((entry) => entry.t);
  const samples = {
    modo: 'zona-do-rosto',
    dedup: false,
    meta: { duration_seconds: Math.max(...times) + 0.5 },
    frames: times.map((t) => ({ timestamp_seconds: t })),
  };
  return measureZone(samples, measurements).zona;
}

const covers = (outer, inner) => outer !== null && inner !== null
  && outer.x <= inner.x + 1e-9 && outer.y <= inner.y + 1e-9 && right(outer) >= right(inner) - 1e-9 && bottom(outer) >= bottom(inner) - 1e-9;

export function agreement(manual, detector) {
  const detected = (t) => detector.find((entry) => Math.abs(entry.t - t) <= SAME_TIME)?.rosto ?? null;
  const frames = manual.map((entry) => ({ manual: entry.rosto, detector: detected(entry.t) }));
  const both = frames.filter((frame) => frame.manual && frame.detector);
  const overlaps = both.map((frame) => overlapRatio(frame.manual, frame.detector));
  const edgeGaps = both.flatMap((frame) => edgesOf(frame.detector, frame.manual).map(Math.abs));
  const zones = { manual: zoneOf(manual), detector: zoneOf(manual.map((entry) => ({ t: entry.t, rosto: detected(entry.t) }))) };
  return {
    frames: frames.length,
    compared: both.length,
    onlyManual: frames.filter((frame) => frame.manual && !frame.detector).length,
    onlyDetector: frames.filter((frame) => !frame.manual && frame.detector).length,
    overlap: { median: round(median(overlaps)), least: round(Math.min(...overlaps)) },
    edgeGap: { median: round(median(edgeGaps)), greatest: round(Math.max(...edgeGaps)) },
    zone: {
      manual: zones.manual,
      detector: zones.detector,
      overlap: zones.manual && zones.detector ? round(overlapRatio(zones.manual, zones.detector)) : null,
      detectorCoversManual: covers(zones.detector, zones.manual),
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2);
  if (files.length === 0 || files.length % 2 !== 0) {
    process.stderr.write(`${USAGE}\n`);
    process.exit(2);
  }
  const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
  const runs = [];
  for (let index = 0; index < files.length; index += 2) {
    runs.push({ manual: files[index], detector: files[index + 1], ...agreement(read(files[index]), read(files[index + 1])) });
  }
  process.stdout.write(`${JSON.stringify(runs, null, 2)}\n`);
}

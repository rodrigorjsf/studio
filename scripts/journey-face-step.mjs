#!/usr/bin/env node
import { faceStepOf } from './journey/face-step.mjs';

const folder = process.argv[2];
if (!folder) {
  process.stderr.write('usage: node scripts/journey-face-step.mjs <verify-estudio evidence folder>\n');
  process.exit(2);
}
process.stdout.write(`${JSON.stringify(faceStepOf(folder), null, 2)}\n`);

#!/usr/bin/env node
import { notAnEvidenceFolder } from './journey/evidence-folder.mjs';
import { faceStepOf } from './journey/face-step.mjs';

function fail(message) {
  process.stderr.write(`journey-face-step: ${message}\n`);
  process.exit(2);
}

const folder = process.argv[2];
if (!folder) fail('usage: node scripts/journey-face-step.mjs <verify-estudio evidence folder>');
const refusal = notAnEvidenceFolder(folder, ['transcripts']);
if (refusal) fail(refusal);
process.stdout.write(`${JSON.stringify(faceStepOf(folder), null, 2)}\n`);

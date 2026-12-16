#!/usr/bin/env node
import { notAnEvidenceFolder } from './journey/evidence-folder.mjs';
import { installerOverlapOf } from './journey/installer-overlap.mjs';

function fail(message) {
  process.stderr.write(`journey-installer-overlap: ${message}\n`);
  process.exit(2);
}

const folder = process.argv[2];
if (!folder) fail('usage: node scripts/journey-installer-overlap.mjs <verify-estudio evidence folder>');
const refusal = notAnEvidenceFolder(folder, ['transcripts']);
if (refusal) fail(refusal);
process.stdout.write(`${JSON.stringify(installerOverlapOf(folder), null, 2)}\n`);

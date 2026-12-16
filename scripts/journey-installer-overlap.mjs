#!/usr/bin/env node
import { installerOverlapOf } from './journey/installer-overlap.mjs';

const folder = process.argv[2];
if (!folder) {
  process.stderr.write('usage: node scripts/journey-installer-overlap.mjs <verify-estudio evidence folder>\n');
  process.exit(2);
}
process.stdout.write(`${JSON.stringify(installerOverlapOf(folder), null, 2)}\n`);

#!/usr/bin/env node
import { evidenceFolderOf } from './journey/evidence-folder.mjs';
import { installerOverlapOf } from './journey/installer-overlap.mjs';

const folder = evidenceFolderOf('journey-installer-overlap', process.argv[2], ['transcripts'], 'usage: node scripts/journey-installer-overlap.mjs <verify-estudio evidence folder>');
process.stdout.write(`${JSON.stringify(installerOverlapOf(folder), null, 2)}\n`);

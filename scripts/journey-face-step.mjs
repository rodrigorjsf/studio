#!/usr/bin/env node
import { evidenceFolderOf } from './journey/evidence-folder.mjs';
import { faceStepOf } from './journey/face-step.mjs';

const folder = evidenceFolderOf('journey-face-step', process.argv[2], ['transcripts'], 'usage: node scripts/journey-face-step.mjs <verify-estudio evidence folder>');
process.stdout.write(`${JSON.stringify(faceStepOf(folder), null, 2)}\n`);

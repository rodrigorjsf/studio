#!/usr/bin/env node
import { evidenceFolderOf } from './journey/evidence-folder.mjs';
import { parallelStepsOf } from './journey/parallel-steps.mjs';
import { markdownReport } from './journey/parallel-table.mjs';

const USAGE = 'usage: node scripts/journey-parallel-steps.mjs <verify-estudio evidence folder> [--markdown]';

const args = process.argv.slice(2);
const folder = evidenceFolderOf('journey-parallel-steps', args.find((arg) => !arg.startsWith('--')), ['transcripts'], USAGE);
const report = parallelStepsOf(folder);
process.stdout.write(args.includes('--markdown') ? `${markdownReport(report)}\n` : `${JSON.stringify(report, null, 2)}\n`);

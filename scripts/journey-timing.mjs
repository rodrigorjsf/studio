#!/usr/bin/env node
import { analyseJourney } from './journey/analyse.mjs';
import { notAnEvidenceFolder } from './journey/evidence-folder.mjs';
import { PHASES_BY_KIND } from './journey/phases.mjs';
import { markdownReport } from './journey/table.mjs';

const USAGE = `usage: node scripts/journey-timing.mjs <verify-estudio evidence folder> --kind ${Object.keys(PHASES_BY_KIND).join('|')} [--markdown]`;

function fail(message) {
  process.stderr.write(`journey-timing: ${message}\n`);
  process.exit(2);
}

const args = process.argv.slice(2);
const kindAt = args.indexOf('--kind');
const kind = kindAt === -1 ? undefined : args[kindAt + 1];
const folder = args.find((arg, position) => !arg.startsWith('--') && position !== kindAt + 1);
if (!folder || !kind) fail(USAGE);
if (!PHASES_BY_KIND[kind]) fail(`unknown kind "${kind}" (known: ${Object.keys(PHASES_BY_KIND).join(', ')})`);

const refusal = notAnEvidenceFolder(folder, ['turns', 'transcripts']);
if (refusal) fail(refusal);

const report = analyseJourney(folder, kind);
process.stdout.write(args.includes('--markdown') ? `${markdownReport(report)}\n` : `${JSON.stringify(report, null, 2)}\n`);

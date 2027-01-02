#!/usr/bin/env node
// Says what a change asks of CI, from the files it touches, so a pipeline runs only what they need:
//   gate=full|quick   the whole done-gate, or `check.mjs --quick`
//   tests=<files>     with a quick gate, the slow test files that cover the change
//   render=<files>, ffmpeg-1=<files> to ffmpeg-3=<files>
//                     the test files each job of the `render` workflow runs with the real programs
// A file the studio runs on, or that every test builds on, asks for everything. Any other change (a
// document, the repo's own scripts, a workflow, a test file) asks for the quick gate and the slow tests
// that cover it: the test file itself, the one named after the script, the ones that name the file,
// and, for a document the plugin ships, every one that reads documents.
// The nightly `render` run holds the whole suite, whatever a change skipped.
// Usage: node scripts/ci-plan.mjs <base ref>   (lines of $GITHUB_OUTPUT; files not yet added to git count)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { realToolTestsIn } from './lib/real-tool-tests.mjs';
import { changedFiles } from './lib/changed-files.mjs';
import { slowTestFilesIn } from './lib/test-files.mjs';

const PACKAGE = 'plugin/estudio/';
const SHARED = /^(?:package(?:-lock)?\.json|tsconfig\.json|tests\/(?!slow-tests\.json$|.*\.test\.mjs$).*)$/;
const READS_DOCUMENTS = /\.md\b/;

const isDocument = (file) => file.endsWith('.md');
const asksForEverything = (file) => SHARED.test(file) || (file.startsWith(PACKAGE) && !isDocument(file));
const FFMPEG_JOBS = 3; // the ffmpeg files take about half an hour in one job
const ownTestOf = (file) => file.replace(/^scripts\/(?:lib\/)?([^/.]+).*$/, 'tests/$1.test.mjs');

function jobsOf({ render, ffmpeg }, asked = () => true) {
  const jobs = { render: render.filter(asked) };
  for (let job = 0; job < FFMPEG_JOBS; job += 1) jobs[`ffmpeg-${job + 1}`] = ffmpeg.filter((_, index) => index % FFMPEG_JOBS === job).filter(asked);
  return jobs;
}

export function planFor(root, changed) {
  const groups = realToolTestsIn(root);
  if (changed.some(asksForEverything)) return { gate: 'full', tests: [], ...jobsOf(groups) };
  const covering = new Set(changed.map(ownTestOf));
  const shippedDocument = changed.some((file) => file.startsWith(PACKAGE));
  const names = changed.map((file) => new RegExp(`(?<![\\w.-])${path.basename(file).replaceAll('.', '\\.')}(?!\\w)`));
  const covers = (file) => {
    if (covering.has(file)) return true;
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    return names.some((name) => name.test(source)) || (shippedDocument && READS_DOCUMENTS.test(source));
  };
  return { gate: 'quick', tests: slowTestFilesIn(root).filter(covers), ...jobsOf(groups, covers) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = process.argv[2];
  if (!base) {
    console.error('usage: node scripts/ci-plan.mjs <base ref>');
    process.exit(2);
  }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  for (const [name, value] of Object.entries(planFor(root, changedFiles(root, base)))) console.log(`${name}=${[value].flat().join(' ')}`);
}

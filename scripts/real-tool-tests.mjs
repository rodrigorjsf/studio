#!/usr/bin/env node
// Names the test files that skip on a computer with no ffmpeg, in two groups, so that the `render`
// workflow can run them with the real programs: `render` draws with Remotion, `ffmpeg` does not.
// Usage: node scripts/test-each.mjs $(node scripts/real-tool-tests.mjs render|ffmpeg)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { declaredResourceClasses } from './check-test-classes.mjs';
import { testFilesIn } from './lib/test-files.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REACHES_FFMPEG = /\bneedsFfmpeg\b|\btools\.ffmpeg\b/;
const GROUPS = {
  render: (source) => declaredResourceClasses(source).includes('render'),
  ffmpeg: (source) => !GROUPS.render(source) && REACHES_FFMPEG.test(source),
};

const belongs = GROUPS[process.argv[2]];
if (!belongs) {
  console.error(`usage: node scripts/real-tool-tests.mjs ${Object.keys(GROUPS).join('|')}`);
  process.exit(2);
}
const files = testFilesIn(root).filter((file) => belongs(fs.readFileSync(path.join(root, file), 'utf8')));
console.log(files.join('\n'));

// The test files that skip on a computer with no ffmpeg, in two groups: `render` draws with
// Remotion, `ffmpeg` does not. The `render` workflow runs them with the real programs.
import fs from 'node:fs';
import path from 'node:path';
import { declaredResourceClasses } from '../check-test-classes.mjs';
import { testFilesIn } from './test-files.mjs';

const REACHES_FFMPEG = /\bneedsFfmpeg\b|\btools\.ffmpeg\b/;
const draws = (source) => declaredResourceClasses(source).includes('render');

export function realToolTestsIn(root) {
  const groups = { render: [], ffmpeg: [] };
  for (const file of testFilesIn(root)) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    if (draws(source)) groups.render.push(file);
    else if (REACHES_FFMPEG.test(source)) groups.ffmpeg.push(file);
  }
  return groups;
}

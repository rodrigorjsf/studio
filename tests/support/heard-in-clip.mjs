import fs from 'node:fs';
import { roundMs } from '../../plugin/estudio/scripts/lib/medidas.mjs';
import { decodeAudio } from '../../plugin/estudio/mcp/wav.mjs';

const [clipFile, narrationFile, narrationWordsFile] = process.argv.slice(2);
const clip = decodeAudio(fs.readFileSync(clipFile)).samples;
const { samples: narration, sampleRate } = decodeAudio(fs.readFileSync(narrationFile));

function firstSampleOf() {
  for (let at = 0; at + clip.length <= narration.length; at += 1) {
    let same = 0;
    while (same < clip.length && narration[at + same] === clip[same]) same += 1;
    if (same === clip.length) return at;
  }
  throw new Error(`${clipFile} is not cut from ${narrationFile}`);
}

const from = firstSampleOf() / sampleRate;
const until = from + clip.length / sampleRate;
const words = JSON.parse(fs.readFileSync(narrationWordsFile, 'utf8'));
process.stdout.write(JSON.stringify(words
  .filter(({ s }) => s >= from && s < until)
  .map(({ w, s, e }) => ({ w, s: roundMs(s - from), e: roundMs(e - from) }))));

import fs from 'node:fs';
import path from 'node:path';
import { BAKE_OFF_SCRIPT } from '../../tests/support/bake-off-script.mjs';
import { verdictOf } from '../../tests/support/speech-oracle.mjs';

const USAGE = 'usage: node scripts/bench/speech-verdict.mjs <decodes folder> <mode>... [--reads <audio>=<times the script is read>]...';
const REFERENCE_MODE = 'seq5';

const args = process.argv.slice(2);
const readsOf = new Map();
const positional = [];
for (let index = 0; index < args.length; index += 1) {
  if (args[index] === '--reads') {
    const [audio, times] = String(args[index + 1]).split('=');
    readsOf.set(audio, Number(times));
    index += 1;
  } else positional.push(args[index]);
}
const [folder, ...modes] = positional;
if (!folder || modes.length === 0) {
  process.stderr.write(`${USAGE}\n`);
  process.exit(2);
}

const wordsOf = (audio, mode) => JSON.parse(fs.readFileSync(path.join(folder, audio, `${mode}.json`), 'utf8'));
const audios = fs.readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
for (const mode of modes) {
  const verdict = verdictOf(audios.map((audio) => ({
    name: audio,
    script: Array(readsOf.get(audio) ?? 1).fill(BAKE_OFF_SCRIPT).join(' '),
    sequentialWords: wordsOf(audio, REFERENCE_MODE),
    batchedWords: wordsOf(audio, mode),
  })));
  process.stdout.write(`${mode} ${JSON.stringify({ passes: verdict.passes, failures: verdict.failures, starts: verdict.starts, audios: verdict.audios.map(({ name, sequentialWer, batchedWer }) => [name, sequentialWer, batchedWer]) })}\n`);
}
process.exit(0);

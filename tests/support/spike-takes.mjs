import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE_DIGITS = 16;

export const spikeFolder = path.join(repoRoot, 'raw', 'research', 'canal-dark', 'alignment-spike');

export const spikeTakeCacheOf = (dataFolder) => {
  const source = createHash('sha256')
    .update(fs.readFileSync(path.join(spikeFolder, 'roteiro.txt'))).update(fs.readFileSync(path.join(spikeFolder, 'edge_gen.py')))
    .digest('hex').slice(0, SOURCE_DIGITS);
  return path.join(dataFolder, 'cache', 'spike-takes', source);
};

export const keptSpikeTake = (dataFolder, voice) => {
  const take = path.join(spikeTakeCacheOf(dataFolder), `${voice}.mp3`);
  return fs.existsSync(take) ? take : null;
};

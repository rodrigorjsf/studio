import fs from 'node:fs';
import { reportEvent } from '../scripts/lib/painel-registro.mjs';

const [, , dataDir, projectDir] = process.argv;

try {
  reportEvent(fs.readFileSync(0, 'utf8'), { dataDir, root: projectDir });
} catch {
  process.exitCode = 0;
}

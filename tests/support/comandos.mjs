import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { batchOf } from './render-batch.mjs';
import { pluginRoot, run } from './narrado.mjs';
import { seedSharedBundle, usesRepoRemotion } from './shared-bundle.mjs';

const RENDER_DRIVER = path.join(pluginRoot, 'scripts', 'render-driver.mjs');
const MAX_BUFFER = 64 * 1024 * 1024;

export function askRenderCommands(dir, projeto, video, request) {
  const answer = run('comandos-de-render', dir, projeto, video, JSON.stringify(request)).out;
  assert.equal(answer.answered, true, JSON.stringify(answer));
  return answer;
}

const seedBundleOf = async (estudio) => {
  if (usesRepoRemotion(estudio)) await seedSharedBundle(estudio);
};

export async function runAnswered({ comando }, { seed = true } = {}) {
  if (seed && comando.includes('--lote=')) await seedBundleOf(batchOf(comando).estudio);
  return promisify(execFile)('/bin/sh', ['-c', comando], { maxBuffer: MAX_BUFFER });
}

export async function runBatch(estudio, batch) {
  await seedBundleOf(estudio);
  return promisify(execFile)(process.execPath, [RENDER_DRIVER, `--lote=${JSON.stringify({ estudio, ...batch })}`], { cwd: estudio, maxBuffer: MAX_BUFFER });
}

export const drawStill = (estudio, {
  composicao, quadro, destino, props,
}) => runBatch(estudio, {
  quadros: [{
    arquivo: path.basename(destino), destino, composicao, quadro, ...(props ? { props } : {}),
  }],
});

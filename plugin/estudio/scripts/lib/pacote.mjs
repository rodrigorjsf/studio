import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { nfc } from './estado.mjs';
import { PACOTE, PROVA } from './layout.mjs';
import { readJson } from './valores.mjs';

const HASH_CHUNK_BYTES = 4 * 1024 * 1024;
const STATUS_FAILED = 'failed';

export function sha256Of(file) {
  const hash = crypto.createHash('sha256');
  const descriptor = fs.openSync(file, 'r');
  const chunk = Buffer.alloc(HASH_CHUNK_BYTES);
  try {
    for (let read = fs.readSync(descriptor, chunk, 0, HASH_CHUNK_BYTES, null); read > 0;
      read = fs.readSync(descriptor, chunk, 0, HASH_CHUNK_BYTES, null)) {
      hash.update(chunk.subarray(0, read));
    }
  } finally {
    fs.closeSync(descriptor);
  }
  return hash.digest('hex');
}

export const insideVideo = (...parts) => nfc(path.posix.join(...parts));

export const pacoteFolderOf = (renderRelative) => insideVideo(path.posix.dirname(renderRelative), PROVA, path.posix.basename(renderRelative));

export const verdictOf = (checks) => {
  if (checks.some((entry) => entry.status === STATUS_FAILED)) return 'reprovado';
  return checks.some((entry) => entry.status === 'inconclusive') ? 'inconclusivo' : 'aprovado';
};

export function rendersIn(dir, folderRelative) {
  return fs.readdirSync(path.join(dir, ...folderRelative.split('/')))
    .filter((name) => path.extname(name).toLowerCase() === '.mp4')
    .map(nfc)
    .sort();
}

function readPacotes(dir, folderRelative) {
  const provaDir = path.join(dir, ...folderRelative.split('/'), PROVA);
  if (!fs.existsSync(provaDir)) return { pacotes: [] };
  const pacotes = [];
  for (const entry of fs.readdirSync(provaDir, { withFileTypes: true }).filter((found) => found.isDirectory())) {
    const file = path.join(provaDir, entry.name, PACOTE);
    if (!fs.existsSync(file)) continue;
    const record = readJson(file);
    if (!record) return { invalid: insideVideo(folderRelative, PROVA, entry.name, PACOTE) };
    pacotes.push({ render: nfc(entry.name), record });
  }
  return { pacotes };
}

const failedChecks = ({ render, record }) => (record.checks ?? [])
  .filter((entry) => entry.status === STATUS_FAILED)
  .map(({ check, message }) => ({ render, check, message }));

export function provaProblem(dir, folderRelative, renderNames) {
  const { pacotes: found, invalid } = readPacotes(dir, folderRelative);
  if (invalid) return { reason: 'invalid-pacote', pacote: invalid };
  const pacotes = found.filter(({ render }) => renderNames.includes(render));
  const withoutPacote = renderNames.filter((name) => !pacotes.some((own) => own.render === name));
  if (pacotes.length === 0 || withoutPacote.length > 0) return { reason: 'no-prova', renders: withoutPacote };
  const changed = pacotes.filter(({ render, record }) => sha256Of(path.join(dir, ...folderRelative.split('/'), render)) !== record.sha256);
  if (changed.length > 0) return { reason: 'prova-stale', renders: changed.map(({ render }) => render) };
  const problemas = pacotes.filter(({ record }) => record.veredito === 'reprovado').flatMap(failedChecks);
  if (problemas.length > 0) return { reason: 'prova-failed', problemas };
  const inconclusivos = pacotes.flatMap(({ render, record }) => (record.checks ?? [])
    .filter((entry) => entry.status === 'inconclusive')
    .map(({ check, message }) => ({ render, check, message })));
  return { inconclusivos };
}

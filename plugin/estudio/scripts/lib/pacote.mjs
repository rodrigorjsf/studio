import fs from 'node:fs';
import path from 'node:path';
import { verdictOf } from '../../mcp/pacote.mjs';
import { nfc } from './estado.mjs';
import { PACOTE, PROVA } from './layout.mjs';
import { sha256Of } from './licencas.mjs';
import { readJson } from './valores.mjs';

const STATUS_FAILED = 'failed';

export const insideVideo = (...parts) => nfc(path.posix.join(...parts));

export const pacoteFolderOf = (renderRelative) => insideVideo(path.posix.dirname(renderRelative), PROVA, path.posix.basename(renderRelative));

export const checksWithStatus = (checks, status) => (checks ?? [])
  .filter((entry) => entry.status === status)
  .map(({ check, message }) => ({ check, message }));

export { verdictOf };

export function locateRender(dir, renderPath) {
  const file = path.resolve(dir, renderPath);
  const relative = path.relative(dir, file).split(path.sep).join('/');
  if (relative.startsWith('..') || path.isAbsolute(relative)) return { reason: 'render-outside-video', file };
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return { reason: 'no-render', file };
  return { file, relative };
}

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

const checksOf = (pacotes, status) => pacotes.flatMap(({ render, record }) => checksWithStatus(record.checks, status).map((entry) => ({ render, ...entry })));

export function provaProblem(dir, folderRelative, renderNames) {
  const { pacotes: found, invalid } = readPacotes(dir, folderRelative);
  if (invalid) return { reason: 'invalid-pacote', pacote: invalid };
  const pacotes = found.filter(({ render }) => renderNames.includes(render));
  const withoutPacote = renderNames.filter((name) => !pacotes.some((own) => own.render === name));
  if (pacotes.length === 0 || withoutPacote.length > 0) return { reason: 'no-prova', renders: withoutPacote };
  const changed = pacotes.filter(({ render, record }) => sha256Of(path.join(dir, ...folderRelative.split('/'), render)) !== record.sha256);
  if (changed.length > 0) return { reason: 'prova-stale', renders: changed.map(({ render }) => render) };
  const problemas = checksOf(pacotes.filter(({ record }) => record.veredito === 'reprovado'), STATUS_FAILED);
  if (problemas.length > 0) return { reason: 'prova-failed', problemas };
  return { inconclusivos: checksOf(pacotes, 'inconclusive') };
}

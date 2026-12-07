// The template's shared code in an Estúdio (`src/_shared/`) is the plugin's, never hers: `criar`
// copies it once and never overwrites a file, so a fix shipped later in the plugin never reached an
// Estúdio created before it. `atualizar-modelo` brings each shared file to the plugin's copy, and
// `partes-do-render` refuses to render a Narrado Vídeo with a shared file that differs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256Of } from '../../mcp/file-hash.mjs';
import { MARKER } from './layout.mjs';

const SHARED = ['src', '_shared'];
const PLUGIN_SHARED = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'template', ...SHARED);

const sharedFiles = () => fs.readdirSync(PLUGIN_SHARED, { withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => entry.name).sort();

export function outdatedSharedFiles(folder) {
  return sharedFiles().filter((name) => {
    const own = path.join(folder, ...SHARED, name);
    return !fs.existsSync(own) || sha256Of(own) !== sha256Of(path.join(PLUGIN_SHARED, name));
  }).map((name) => [...SHARED, name].join('/'));
}

export function atualizarModelo(folder) {
  if (!fs.existsSync(path.join(folder, MARKER))) return { updated: false, reason: 'not-an-estudio' };
  const atualizados = outdatedSharedFiles(folder);
  fs.mkdirSync(path.join(folder, ...SHARED), { recursive: true });
  for (const relative of atualizados) fs.copyFileSync(path.join(PLUGIN_SHARED, path.basename(relative)), path.join(folder, ...relative.split('/')));
  return { updated: true, atualizados };
}

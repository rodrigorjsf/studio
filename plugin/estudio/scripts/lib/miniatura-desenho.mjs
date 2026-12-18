import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runToolAsync } from './programa.mjs';

export const THUMBNAIL_COMPOSITION = 'Miniatura';
const RENDER_DRIVER = fileURLToPath(new URL('../render-driver.mjs', import.meta.url));
const DRAW_TIME_LIMIT_MS = 20 * 60 * 1000;
const DOES_NOT_FIT = 'text-does-not-fit';
const TEXT_AFTER_TOKEN = new RegExp(`${DOES_NOT_FIT}: ([^\\n]*)`);
const NO_COMPOSITION = /no composition|composition .* not found|could not find composition/i;
const MESSAGE_LENGTH = 600;

const eventsOf = (stdout) => stdout.split('\n').flatMap((line) => {
  try {
    return [JSON.parse(line)];
  } catch {
    return [];
  }
});

function refusalOf(failure) {
  if (failure.etapa === 'remotion') return { reason: 'no-remotion', message: failure.erro };
  if (failure.erro.includes(DOES_NOT_FIT)) return { reason: DOES_NOT_FIT, message: TEXT_AFTER_TOKEN.exec(failure.erro)?.[1] ?? failure.erro.slice(0, MESSAGE_LENGTH) };
  if (NO_COMPOSITION.test(failure.erro)) {
    return { reason: 'no-thumbnail-composition', message: `this Estúdio's src/Root.tsx does not register the ${THUMBNAIL_COMPOSITION} composition: run atualizar-modelo, add the ${THUMBNAIL_COMPOSITION} Folder of the plugin's template/src/Root.tsx to its src/Root.tsx, then ask again` };
  }
  return { reason: 'render-failed', message: failure.erro.slice(0, MESSAGE_LENGTH) };
}

export async function drawThumbnailText({
  folder, projeto, video, art, layout, lines, detail, output,
}) {
  const batch = {
    estudio: folder,
    quadros: [{
      arquivo: path.basename(output),
      destino: output,
      composicao: THUMBNAIL_COMPOSITION,
      quadro: 0,
      props: {
        projeto, video, formato: null, arte: art, layout, linhas: lines, ...(detail && { detalhe: detail }),
      },
    }],
  };
  const ran = await runToolAsync(process.execPath, [RENDER_DRIVER, `--lote=${JSON.stringify(batch)}`], { encoding: 'utf8', cwd: folder, timeout: DRAW_TIME_LIMIT_MS });
  const failure = eventsOf(ran.stdout).find(({ evento }) => evento === 'falha');
  if (failure) return refusalOf(failure);
  if (ran.status !== 0 || !fs.existsSync(output)) return { reason: 'render-failed', message: String(ran.stderr || ran.error?.message || 'the render driver ended without drawing').slice(-MESSAGE_LENGTH) };
  return { drawn: true };
}

// Where the render of a Narrado Vídeo ends, in one place: the plan of parts, the join, the mix, the
// Prévia, the QC, the Prova and the Opinião do espectador all take it from here, and the composition
// is handed the closing (`fechamento`, in frames) and keeps no length of its own.
//
// A long Vídeo says its last word at full brightness, then breathes for the closing over its last
// shot and ends on black. A Short has no closing: it stops on its last shot, so it loops with no gap.
import path from 'node:path';
import { NARRADO_FPS } from './entradas.mjs';
import { PARTES_PLANO } from './layout.mjs';
import { lockOf } from './narracao-estagio.mjs';
import { isObject, readJson } from './valores.mjs';
import { isShort, readVideoRecord } from './video.mjs';

const CLOSING_FRAMES = 30;

export function renderEndOf(record, lock) {
  const fechamento = isShort(record) ? 0 : CLOSING_FRAMES;
  return {
    fechamento,
    narracaoSeg: lock.duracaoSeg,
    segundos: lock.duracaoSeg + fechamento / NARRADO_FPS,
    quadros: Math.round(lock.duracaoSeg * NARRADO_FPS) + fechamento,
    pretoDesde: fechamento > 0 ? lock.duracaoSeg : null,
  };
}

// The end of the Vídeo in `dir`, or null while its Narração is not locked.
export function renderEndIn(dir, lock = lockOf(dir)) {
  return lock ? renderEndOf(readVideoRecord({ dir }).record, lock) : null;
}

// The end of the render the Vídeo already has. A plan of parts with no `fechamento` is of a studio
// from before the closing: that render lasts its Narração, and its last second goes to black. It is
// judged by what it was made to be, so a version she approved is still delivered.
export function madeEndIn(dir, lock = lockOf(dir)) {
  const end = renderEndIn(dir, lock);
  const plan = readJson(path.join(dir, ...PARTES_PLANO.split('/')));
  if (!end || !isObject(plan) || 'fechamento' in plan) return end;
  return {
    fechamento: 0,
    narracaoSeg: lock.duracaoSeg,
    segundos: lock.duracaoSeg,
    quadros: Math.round(lock.duracaoSeg * NARRADO_FPS),
    pretoDesde: lock.duracaoSeg - CLOSING_FRAMES / NARRADO_FPS,
  };
}

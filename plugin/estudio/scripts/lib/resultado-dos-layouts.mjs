import { LAYOUTS_DE_MINIATURA } from './kit.mjs';
import { VIDEOS_MEDIDOS_PARA_PESAR } from './limites.mjs';
import { NO_WINNER, WINNER } from './teste-do-youtube.mjs';

const COUNTED_RESULTS = [WINNER, NO_WINNER];

const emptyRow = (layout) => ({
  layout, testes: 0, vitorias: 0, semVencedor: 0,
});

function countTest(rows, test) {
  for (const layout of test.layouts) {
    const row = rows.get(layout);
    row.testes += 1;
    if (test.resultado === NO_WINNER) row.semVencedor += 1;
    if (test.resultado === WINNER && test.layout === layout) row.vitorias += 1;
  }
}

export function layoutResultsOf(entries) {
  const rows = new Map(LAYOUTS_DE_MINIATURA.map((layout) => [layout, emptyRow(layout)]));
  for (const { videoLongo, testes } of entries) {
    const test = testes?.miniatura;
    if (videoLongo === null && test && COUNTED_RESULTS.includes(test.resultado)) countTest(rows, test);
  }
  return {
    minimoParaPesar: VIDEOS_MEDIDOS_PARA_PESAR,
    porLayout: [...rows.values()].map((row) => ({ ...row, podemPesar: row.testes >= VIDEOS_MEDIDOS_PARA_PESAR })),
  };
}

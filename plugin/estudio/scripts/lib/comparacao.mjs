import { VIDEOS_MEDIDOS_PARA_PESAR } from './limites.mjs';
import { MARKS } from './registro.mjs';

const RATIO_DECIMALS = 100;

const formatOf = (entry) => (entry.videoLongo === null ? 'longo' : 'curto');
const measureOf = (entry) => MARKS.findLast((mark) => entry.desempenho[mark.views] != null);

function medianOf(numbers) {
  const sorted = [...numbers].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function comparisonOf(entry, entries) {
  const formato = formatOf(entry);
  const mark = measureOf(entry);
  if (!mark) return { comparavel: false, motivo: 'not-measured', medida: null, formato };
  const others = entries
    .filter((other) => other !== entry && formatOf(other) === formato && other.desempenho[mark.views] != null)
    .map((other) => other.desempenho[mark.views]);
  if (others.length === 0) return { comparavel: false, motivo: 'no-other-measured-video', medida: mark.name, formato };
  const mediana = medianOf(others);
  return {
    comparavel: true,
    medida: mark.name,
    formato,
    mediana,
    baseadoEm: others.length,
    razao: mediana === 0 ? null : Math.round((entry.desempenho[mark.views] / mediana) * RATIO_DECIMALS) / RATIO_DECIMALS,
  };
}

export const comparisonsOf = (entries) => entries.map((entry) => comparisonOf(entry, entries));

function weightOf(entries, formato) {
  const medidos = entries.filter((entry) => formatOf(entry) === formato && measureOf(entry)).length;
  return { medidos, podemPesar: medidos >= VIDEOS_MEDIDOS_PARA_PESAR };
}

export const measurementOf = (entries) => ({
  minimoParaPesar: VIDEOS_MEDIDOS_PARA_PESAR,
  longo: weightOf(entries, 'longo'),
  curto: weightOf(entries, 'curto'),
});

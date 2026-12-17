import { VIDEOS_MEDIDOS_PARA_PESAR, VIDEOS_MEDIDOS_PARA_PROPOR_AO_KIT } from './limites.mjs';
import { MARKS } from './registro.mjs';
import { medianOf, wholeCount } from './valores.mjs';

const RATIO_DECIMALS = 100;

const formatOf = (entry) => (entry.videoLongo === null ? 'longo' : 'curto');
const viewsOf = (performance, mark) => (wholeCount(performance[mark.views]) ? performance[mark.views] : null);
export const latestMeasuredMarkOf = (performance) => MARKS.findLast((mark) => viewsOf(performance, mark) !== null);

function comparisonOf(entry, entries) {
  const formato = formatOf(entry);
  const mark = latestMeasuredMarkOf(entry.desempenho);
  if (!mark) return { comparavel: false, motivo: 'not-measured', medida: null, formato };
  const others = entries
    .filter((other) => other !== entry && formatOf(other) === formato)
    .map((other) => viewsOf(other.desempenho, mark))
    .filter((views) => views !== null);
  if (others.length === 0) return { comparavel: false, motivo: 'no-other-measured-video', medida: mark.name, formato };
  const mediana = medianOf(others);
  return {
    comparavel: true,
    medida: mark.name,
    formato,
    mediana,
    baseadoEm: others.length,
    razao: mediana === 0 ? null : Math.round((viewsOf(entry.desempenho, mark) / mediana) * RATIO_DECIMALS) / RATIO_DECIMALS,
  };
}

export const comparisonsOf = (entries) => entries.map((entry) => comparisonOf(entry, entries));

function weightOf(entries, formato) {
  const medidos = entries.filter((entry) => formatOf(entry) === formato && latestMeasuredMarkOf(entry.desempenho)).length;
  return { medidos, podemPesar: medidos >= VIDEOS_MEDIDOS_PARA_PESAR };
}

export const measurementOf = (entries) => ({
  minimoParaPesar: VIDEOS_MEDIDOS_PARA_PESAR,
  minimoParaPropor: VIDEOS_MEDIDOS_PARA_PROPOR_AO_KIT,
  longo: weightOf(entries, 'longo'),
  curto: weightOf(entries, 'curto'),
});

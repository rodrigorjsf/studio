import { freeRamMbOf, processorsOf } from './hardware.mjs';

const PROCESSORS_PER_CONCURRENCY = 4;
const MIN_CONCURRENCY_BY_PROCESSORS = 2;
const MAX_CONCURRENCY = 4;
const RENDER_BASE_RAM_MB = 1600;
const GRAVADO_TAB_RAM_MB = 900;
const NARRADO_TAB_RAM_MB = 300;

const concurrencyByProcessors = (processors) => Math.min(MAX_CONCURRENCY, Math.max(MIN_CONCURRENCY_BY_PROCESSORS, Math.floor(processors / PROCESSORS_PER_CONCURRENCY)));
const concurrencyByRam = (freeRamMb, tabRamMb) => Math.floor((freeRamMb - RENDER_BASE_RAM_MB) / tabRamMb);

export const concurrencyFor = ({ processors, freeRamMb, narrado }) => Math.max(1, Math.min(
  concurrencyByProcessors(processors),
  concurrencyByRam(freeRamMb, narrado ? NARRADO_TAB_RAM_MB : GRAVADO_TAB_RAM_MB),
));

export const concurrencyOfThisComputer = ({ narrado, environment = process.env }) => concurrencyFor({
  processors: processorsOf(environment), freeRamMb: freeRamMbOf(environment), narrado,
});

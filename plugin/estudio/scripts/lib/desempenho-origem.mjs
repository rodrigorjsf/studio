import {
  PASTED_SOURCE, PERFORMANCE_RECORD, READ_SOURCE, dateKeyOf, isPerformanceSource, originKeyOf,
} from './registro.mjs';
import { isIsoDate } from './valores.mjs';

export const NUMBER_KEYS = PERFORMANCE_RECORD.map(([key]) => key);

export const sourceOf = (data, key) => (isPerformanceSource(data[originKeyOf(key)]) ? data[originKeyOf(key)] : PASTED_SOURCE);

export const performanceOriginsOf = (data) => Object.fromEntries(NUMBER_KEYS.map((key) => [
  key,
  data[key] == null ? null : { fonte: sourceOf(data, key), em: isIsoDate(data[dateKeyOf(key)]) ? data[dateKeyOf(key)] : null },
]));

export function pastedNumbersReplaced(data, numbers, source, agreedKeys) {
  if (source !== READ_SOURCE) return [];
  return Object.entries(numbers)
    .filter(([key, value]) => value !== null && data[key] != null && data[key] !== value && sourceOf(data, key) === PASTED_SOURCE && !agreedKeys.includes(key))
    .map(([key, value]) => ({ campo: key, colado: { valor: data[key], em: performanceOriginsOf(data)[key].em }, lido: value }));
}

const keepsPastedNumber = (data, key, value, source) => source === READ_SOURCE && data[key] === value && sourceOf(data, key) === PASTED_SOURCE;

export function writeNumbers(data, numbers, source, date) {
  for (const [key, value] of Object.entries(numbers)) {
    if (value !== null && keepsPastedNumber(data, key, value, source)) continue;
    data[key] = value;
    data[originKeyOf(key)] = value === null ? null : source;
    data[dateKeyOf(key)] = value === null ? null : date;
  }
}

export const readNumberKeysOf = (data) => NUMBER_KEYS.filter((key) => data[key] != null && sourceOf(data, key) === READ_SOURCE);

export function forgetReadNumbers(data) {
  const forgotten = readNumberKeysOf(data);
  writeNumbers(data, Object.fromEntries(forgotten.map((key) => [key, null])), PASTED_SOURCE, null);
  return forgotten;
}

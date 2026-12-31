// Small value helpers every command shares.
import fs from 'node:fs';

// A plain JSON object: not null, not a list.
export const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// A finite number, 0 or more: a count of credits or a second of her Master.
export const isNonNegativeNumber = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;

// A date string Date.parse reads (ISO).
export const isIsoDate = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v));

export const wholeCount = (v) => Number.isInteger(v) && v >= 0;

export const isPositiveCount = (v) => Number.isInteger(v) && v > 0;

export const isPositiveNumber = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

export const isText = (value) => typeof value === 'string' && value.trim() !== '';

export const nowOf = (environment = process.env) => new Date(environment.ESTUDIO_NOW ?? Date.now());

export const isPercentage = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100;

export const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export const byName = (a, b) => a.localeCompare(b, 'pt-BR');

export const HOUR_MS = 60 * 60 * 1000;

export const DAY_MS = 24 * HOUR_MS;

export const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;

export const dayShifted = (day, days) => new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);

export const clockOf = (seconds) => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
};

export const isFile = (file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile() === true;

export const isLine = (v) => typeof v === 'string' && v.trim() !== '' && !/[\r\n]/.test(v);

export function isHttpUrl(v) {
  if (typeof v !== 'string' || /\s/.test(v)) return false;
  try {
    const { protocol, hostname, pathname, search } = new URL(v);
    return (protocol === 'http:' || protocol === 'https:') && hostname.includes('.') && (pathname !== '/' || search !== '');
  } catch {
    return false;
  }
}

// Text parsed as JSON: { value }, or { problem } saying why it is not valid JSON.
export function parseJson(text) {
  try {
    return { value: JSON.parse(text) };
  } catch (err) {
    return { problem: `not valid JSON (${err.message})` };
  }
}

// Text parsed as a JSON object: { value }, or { problem } saying why not; `shape` says what the
// object must hold, for the message when the JSON is not an object.
export function parseJsonObject(text, shape) {
  const { value, problem } = parseJson(text);
  if (problem) return { problem };
  if (!isObject(value)) return { problem: `must be a JSON object with ${shape}` };
  return { value };
}

export function parseSingleInput(text, key, { of, problemOf }) {
  const { value, problem } = parseJsonObject(text, key);
  if (problem) return { problem };
  const unknown = Object.keys(value).find((name) => name !== key);
  if (unknown) return { problem: `${unknown} is not an input of ${of} (${key})` };
  const message = key in value ? problemOf(value[key]) : null;
  return message ? { problem: message } : { value };
}

export const foldedText = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export const normalizedWords = (text) => foldedText(text).match(/[\p{L}\p{N}]+/gu) ?? [];

export const normalizedLine = (text) => normalizedWords(text).join(' ');

export const sameText = (first, second) => normalizedLine(first) === normalizedLine(second);

export const characterCount = (text) => [...text].length;

export function medianOf(numbers) {
  const sorted = [...numbers].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// Text on one line: every run of whitespace, line breaks included, becomes one space.
export const oneLine = (text) => text.replace(/\s+/g, ' ').trim();

// A JSON file's content; undefined when it is missing or not valid JSON.
export function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}

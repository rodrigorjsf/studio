// Small checkers for the JSON records of a Ficção Projeto (a series, a character's sheet, a script).
// Each collects plain `field problem` messages, so one reading names everything that is wrong.
import { isIsoDate, isLine, isObject, isText } from './valores.mjs';

export function problemList() {
  const problems = [];
  return { problems, say: (where, message) => problems.push(`${where} ${message}`) };
}

export function onlyKeys(say, where, value, accepted) {
  if (!isObject(value)) {
    say(where, 'must be an object');
    return false;
  }
  const other = Object.keys(value).filter((key) => !accepted.includes(key));
  other.forEach((key) => say(where, `has ${key}, which is not one of: ${accepted.join(', ')}`));
  return true;
}

export function textField(say, where, value) {
  if (value !== undefined && typeof value !== 'string') say(where, 'must be text');
}

export function lineField(say, where, value) {
  if (!isLine(value)) say(where, 'must be one line of text');
}

export function textListField(say, where, value) {
  if (value === undefined) return;
  if (!Array.isArray(value) || !value.every(isText)) say(where, 'must be a list of text');
}

// A list of objects, each with a `nome` no other one has.
export function namedListField(say, where, value, fields) {
  if (value === undefined) return;
  if (!Array.isArray(value)) {
    say(where, 'must be a list');
    return;
  }
  const seen = new Set();
  value.forEach((item, index) => {
    const at = `${where}[${index}]`;
    if (!onlyKeys(say, at, item, fields)) return;
    lineField(say, `${at}.nome`, item.nome);
    fields.filter((field) => field !== 'nome').forEach((field) => textField(say, `${at}.${field}`, item[field]));
    if (seen.has(item.nome)) say(`${at}.nome`, `repeats ${JSON.stringify(item.nome)}`);
    seen.add(item.nome);
  });
}

// Her approval of a record: when, and the digest of what she approved.
export function approvalField(say, value) {
  if (value === null || value === undefined) return;
  if (!isObject(value) || !isIsoDate(value.em) || !isLine(value.impressao)) say('aprovacao', 'must be null, or {em, impressao} written by the command');
}

export const APPROVAL_STATES = { none: 'rascunho', current: 'aprovado', stale: 'desatualizado' };

export function approvalState(aprovacao, impressao) {
  if (!aprovacao) return APPROVAL_STATES.none;
  return aprovacao.impressao === impressao ? APPROVAL_STATES.current : APPROVAL_STATES.stale;
}

// An object whose keys are the names of its entries, each entry an object with the accepted fields.
export function mapField(say, where, value, fields, check = () => {}) {
  if (value === undefined) return;
  if (!isObject(value)) {
    say(where, 'must be an object, one entry per name');
    return;
  }
  for (const [name, entry] of Object.entries(value)) {
    const at = `${where}.${name}`;
    if (!isLine(name)) say(where, 'has an entry with no name');
    if (onlyKeys(say, at, entry, fields)) check(at, entry, name);
  }
}

export function numberField(say, where, value, { min = 0, max = Infinity } = {}) {
  if (value === undefined) return;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    say(where, max === Infinity ? `must be a number, ${min} or more` : `must be a number from ${min} to ${max}`);
  }
}

export function choiceField(say, where, value, choices) {
  if (value !== undefined && !choices.includes(value)) say(where, `must be one of: ${choices.join(', ')}`);
}

const INSIDE = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[^\\:]+$/;

// A file kept inside the folder of the record, as a relative path. Whether it exists is another question.
export function insideField(say, where, value) {
  if (value !== undefined && !(isLine(value) && INSIDE.test(value))) say(where, 'must be the path of a file inside this folder, as trilha/tema.wav');
}

const isBlank = (value) => value === undefined || value === null || (typeof value === 'string' && value.trim() === '')
  || (Array.isArray(value) && value.length === 0);

// The keys of an entry nobody decided yet.
export const openIn = (entry, keys, prefix = '') => keys.filter((key) => isBlank(entry?.[key])).map((key) => `${prefix}${key}`);

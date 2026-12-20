import { PERSONAS } from './painel-personas.mjs';

const MAX_MESSAGE = 20000;
const VERDICT_WORDS = {
  aprovado: 'approved', aprovou: 'approved', reprovado: 'rejected', reprovou: 'rejected', duvidas: 'doubt', duvida: 'doubt',
};
const MARKS = /[*`]/g;
const LEADING_MARKS = /^[\s>_#•\-–—\d.)]*/u;
const LABEL = /^(?:veredito|verdict|codigo|code|check)\s*[:=]\s*/;
const VERDICT_LINE = /^(aprovado|aprovou|reprovado|reprovou|duvidas|duvida)(?![a-z-])(.*)$/;
const CODE_LINE = /^([a-z]+(?:-[a-z]+)*)(.*)$/;
const CODE_END = /^(?:\s*[:(,;–—]|\s+-\s|\s*$)/;
const CODE_WORD = /[a-z]+(?:-[a-z]+)*/g;
const CONNECTORS = new Set(['e', 'and', 'ou', 'or']);

const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const bare = (line) => line.replace(LEADING_MARKS, '').replace(LABEL, '').replace(LEADING_MARKS, '');

function knownCodesIn(wordsOfCodes, table) {
  return [...new Set(wordsOfCodes.filter((word) => Object.hasOwn(table, word)))];
}

function readJson(text, table) {
  const unfenced = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  if (!unfenced.startsWith('{')) return null;
  let parsed;
  try {
    parsed = JSON.parse(unfenced);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const verdict = typeof parsed.veredito === 'string' ? VERDICT_WORDS[plain(parsed.veredito.trim())] : undefined;
  if (!verdict) return {};
  const reasons = Array.isArray(parsed.motivos) ? parsed.motivos : [];
  const codes = reasons.map((reason) => (typeof reason?.codigo === 'string' ? plain(reason.codigo.trim()) : ''));
  return { verdict, codes: verdict === 'rejected' ? knownCodesIn(codes, table) : [] };
}

function codesOfFirstLine(rest, table) {
  const words = (rest.match(CODE_WORD) ?? []).filter((word) => !CONNECTORS.has(word));
  return words.length > 0 && words.every((word) => Object.hasOwn(table, word)) ? words : [];
}

function codesOfLine(line, table) {
  const [, word = '', after = ''] = CODE_LINE.exec(bare(line)) ?? [];
  return Object.hasOwn(table, word) && CODE_END.test(after) ? [word] : [];
}

function readText(text, table) {
  const [first, ...others] = plain(text).replace(MARKS, '').split(/\r?\n/).filter((line) => line.trim() !== '');
  const match = VERDICT_LINE.exec(bare(first ?? ''));
  if (!match) return {};
  const verdict = VERDICT_WORDS[match[1]];
  if (verdict !== 'rejected') return { verdict, codes: [] };
  const codes = [...codesOfFirstLine(match[2], table), ...others.flatMap((line) => codesOfLine(line, table))];
  return { verdict, codes: [...new Set(codes)] };
}

export function resultOf(persona, message) {
  const table = Object.hasOwn(PERSONAS, persona) ? PERSONAS[persona].codes : undefined;
  if (!table || typeof message !== 'string') return {};
  const text = message.slice(0, MAX_MESSAGE);
  const read = readJson(text, table) ?? readText(text, table);
  return read.verdict ? { verdict: read.verdict, codes: read.codes } : {};
}

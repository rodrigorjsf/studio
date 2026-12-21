import { codesOf, codesInListItems } from './painel-personas.mjs';

const MAX_MESSAGE = 20000;
const VERDICT_WORDS = {
  aprovado: 'approved', aprovou: 'approved', reprovado: 'rejected', reprovou: 'rejected', duvidas: 'doubt', duvida: 'doubt',
};
const MARKS = /[*`]/g;
const LEADING_MARKS = /^[\s>_#•\-–—\d.)]*/u;
const LABEL = /^(?:veredito|verdict|codigo|code|check)\s*[:=]\s*/;
const VERDICT_LINE = /^(aprovado|aprovou|reprovado|reprovou|duvidas|duvida)(?![a-z-])(.*)$/;
const TITLE = /^[^:=]{1,160}?[:=]\s*(?=(?:aprovado|aprovou|reprovado|reprovou|duvidas|duvida)(?![a-z-]))/;
const FENCED_JSON = /^\s*```(?:json)?[^\S\n]*\n([\s\S]*?)\n\s*```/i;
const BOLD_HEADING = /^\s*(?:#+\s*)?\*\*[^*]+\*\*:?\s*$/;
const LABEL_HEADING = /^[^\s\-*•\d][^\n]{0,78}:\s*$/;
const NOT_REJECTIONS = /inconclusiv|pass|checked|found fine|observation|comentario|comment|cost|custo|manual|paths?\b|loudness|other\b[^:]*\bchecks?\b|demais/;
const LIST_ITEM = /^\s*(?:[-*•]|\d+[.)])\s/;
const BACKTICKED_CODE = /`([a-z]+(?:-[a-z]+)*)`/g;
const NO_REJECTION = /\brejected no\b|\brejeitei nenhum/;
const PASSED = /\bpass(?:ed|es)?\b|\bpassa(?:ram|m|ou)?\b/;
const FAILED = /\b(?:fail(?:s|ed)?|reject(?:s|ed|ion)?|rejeit\w*|reprov\w*|falh\w*)\b/;
const CODE_LIST = /^\s*,/;
const CODE_LINE = /^([a-z]+(?:-[a-z]+)*)(.*)$/;
const CODE_END = /^(?:\s*[:(,;–—]|\s+-\s|\s*$)/;
const CODE_WORD = /[a-z]+(?:-[a-z]+)*/g;
const CONNECTORS = new Set(['e', 'and', 'ou', 'or']);

const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const bare = (line) => line.replace(LEADING_MARKS, '').replace(LABEL, '').replace(LEADING_MARKS, '');

function knownCodesIn(wordsOfCodes, table) {
  return [...new Set(wordsOfCodes.filter((word) => Object.hasOwn(table, word)))];
}

function verdictOfJson(text, table) {
  const unfenced = FENCED_JSON.exec(text)?.[1] ?? text.trim();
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

const statesPass = (line) => NO_REJECTION.test(line) || (PASSED.test(line) && !FAILED.test(line));

function codesOfLine(line, table) {
  const [, word = '', after = ''] = CODE_LINE.exec(bare(line)) ?? [];
  if (!Object.hasOwn(table, word) || !CODE_END.test(after) || NO_REJECTION.test(line)) return [];
  return CODE_LIST.test(after) && statesPass(line) ? [] : [word];
}

function backtickedCodesIn(line, table) {
  return [...line.matchAll(BACKTICKED_CODE)].map(([, code]) => code).filter((code) => Object.hasOwn(table, code));
}

function linesOfRejections(lines) {
  let inRejections = true;
  return lines.filter((line) => {
    const unmarked = line.replace(/[*`#]/g, '');
    if (BOLD_HEADING.test(line) || LABEL_HEADING.test(unmarked)) {
      inRejections = !NOT_REJECTIONS.test(unmarked);
      return false;
    }
    if (!LIST_ITEM.test(line) && !/^\s/.test(line)) inRejections = !statesPass(unmarked);
    return inRejections;
  });
}

function codesOfRejections(lines, table, inListItems) {
  let inItem = false;
  return linesOfRejections(lines).flatMap((line) => {
    if (LIST_ITEM.test(line)) inItem = true;
    else if (!/^\s/.test(line)) inItem = false;
    return [...codesOfLine(line.replace(MARKS, ''), table), ...(inListItems && inItem ? backtickedCodesIn(line, table) : [])];
  });
}

function verdictLineOf(line) {
  const unmarked = bare(line.replace(MARKS, ''));
  return VERDICT_LINE.exec(unmarked) ?? VERDICT_LINE.exec(unmarked.replace(TITLE, ''));
}

function verdictOfText(text, table, inListItems) {
  const [first = '', ...others] = plain(text).split(/\r?\n/).filter((line) => line.trim() !== '');
  const match = verdictLineOf(first);
  if (!match) return {};
  const verdict = VERDICT_WORDS[match[1]];
  if (verdict !== 'rejected') return { verdict, codes: [] };
  const codes = [...codesOfFirstLine(match[2], table), ...codesOfRejections(others, table, inListItems)];
  return { verdict, codes: [...new Set(codes)] };
}

export function resultOf(persona, message) {
  const table = codesOf(persona);
  if (!table || typeof message !== 'string') return {};
  const text = message.slice(0, MAX_MESSAGE);
  const read = verdictOfJson(text, table) ?? verdictOfText(text, table, codesInListItems(persona));
  return read.verdict ? { verdict: read.verdict, codes: read.codes } : {};
}

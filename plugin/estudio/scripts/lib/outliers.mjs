import fs from 'node:fs';
import path from 'node:path';
import { foldedText } from './valores.mjs';

const DELIMITERS = ['\t', '|', ';', ','];
const VIEW_MULTIPLIERS = {
  k: 1e3, mil: 1e3, m: 1e6, mi: 1e6, million: 1e6, millions: 1e6, milhao: 1e6, milhoes: 1e6, b: 1e9, bi: 1e9, billion: 1e9, bilhao: 1e9, bilhoes: 1e9,
};
const AGE_DAYS = {
  second: 0, minute: 0, hour: 0, day: 1, week: 7, month: 30, year: 365, segundo: 0, minuto: 0, hora: 0, dia: 1, semana: 7, mes: 30, ano: 365,
};

const COLUMN_NAMES = {
  titulo: ['title', 'video title', 'video', 'titulo', 'titulo do video', 'nome do video'],
  canal: ['channel', 'channel name', 'canal', 'nome do canal'],
  visualizacoes: ['views', 'view count', 'visualizacoes', 'numero de visualizacoes'],
  multiplicador: ['outlier score', 'outlier', 'outlier multiplier', 'multiplier', 'multiplicador', 'pontuacao outlier', 'score'],
  idade: ['age', 'published', 'published at', 'publish date', 'uploaded', 'idade', 'publicado', 'publicado em', 'data de publicacao'],
  inscritos: ['subscribers', 'subscriber count', 'channel subscribers', 'subs', 'inscritos', 'numero de inscritos', 'inscritos do canal', 'quantidade de inscritos'],
};
const OPTIONAL_COLUMNS = ['inscritos'];
const VIEWS_UNIT = /\s*(views?|visualizacoes|visualizacao)$/;
const SUBSCRIBERS_UNIT = /\s*(subscribers?|subs|inscritos?)$/;
const POSITIONAL_COLUMNS = { titulo: 0, canal: 1, visualizacoes: 2, multiplicador: 3, idade: 4 };
const RECOGNIZED_HEADER_CELLS = 3;

function splitFields(line, delimiter) {
  const fields = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field.trim() === '') {
      quoted = true;
      field = '';
    } else if (char === delimiter) {
      fields.push(field.trim());
      field = '';
    } else field += char;
  }
  if (quoted) return null;
  fields.push(field.trim());
  return fields;
}

function delimiterOf(line) {
  let best = DELIMITERS[0];
  let bestCount = 0;
  for (const delimiter of DELIMITERS) {
    const count = splitFields(line, delimiter)?.length ?? 0;
    if (count > bestCount) {
      best = delimiter;
      bestCount = count;
    }
  }
  return best;
}

function headerColumns(cells) {
  const names = cells.map((cell) => foldedText(cell).replace(/[^a-z0-9]+/g, ' ').trim());
  const known = names.filter((name) => Object.values(COLUMN_NAMES).some((aliases) => aliases.includes(name)));
  if (known.length < RECOGNIZED_HEADER_CELLS) return null;
  return Object.fromEntries(Object.entries(COLUMN_NAMES).map(([key, aliases]) => [key, names.findIndex((name) => aliases.includes(name))]));
}

function countOf(text, unit) {
  const count = foldedText(text).replace(unit, '');
  if (/^\d{1,3}([.,]\d{3})+$|^\d+$/.test(count)) return Number(count.replace(/[.,]/g, ''));
  const match = /^(\d+(?:[.,]\d+)?)\s*([a-z]+)$/.exec(count);
  if (!match || !Object.hasOwn(VIEW_MULTIPLIERS, match[2])) return null;
  return Math.round(Number(match[1].replace(',', '.')) * VIEW_MULTIPLIERS[match[2]]);
}

const viewsOf = (text) => countOf(text, VIEWS_UNIT);

function multiplierOf(text) {
  const match = /^(\d+(?:[.,]\d+)?)\s*[x×]?$/.exec(foldedText(text));
  return match ? Number(match[1].replace(',', '.')) : null;
}

const MS_PER_DAY = 86400000;

function ageDaysOf(text) {
  const clean = foldedText(text);
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const days = Math.floor((Date.now() - Date.parse(clean)) / MS_PER_DAY);
    return Number.isNaN(days) || days < 0 ? null : days;
  }
  const match = /^(?:ha\s+)?(\d+)\s*([a-z]+)(?:\s+(?:ago|atras))?$/.exec(clean);
  if (!match) return null;
  const word = match[2];
  const unit = [word, word.replace(/s$/, ''), word.replace(/es$/, '')].find((candidate) => Object.hasOwn(AGE_DAYS, candidate));
  return unit === undefined ? null : Number(match[1]) * AGE_DAYS[unit];
}

const refusal = (motivo, mensagem) => ({ refusal: { motivo, mensagem } });

function subscribersOf(fields, columns) {
  if (!(columns.inscritos >= 0)) return {};
  const celula = fields[columns.inscritos];
  const warning = (motivo, mensagem) => ({ warning: { campo: 'inscritos', motivo, mensagem, celula } });
  if (celula === '') return warning('missing-subscribers', 'the subscribers cell is empty, so the row is kept without the size of the channel');
  const inscritos = countOf(celula, SUBSCRIBERS_UNIT);
  if (inscritos > 0) return { inscritos };
  return warning('invalid-subscribers', `subscribers "${celula}" must be a whole number of subscribers, such as 45000, 45K or 1.2M; the row is kept without the size of the channel`);
}

function outlierOf(fields, columns, width) {
  if (fields === null) return refusal('invalid-row', 'a quote is opened and never closed');
  if (fields.length !== width) return refusal('wrong-field-count', `the row has ${fields.length} fields; ${width} are expected`);
  const titulo = fields[columns.titulo];
  const canal = fields[columns.canal];
  const idade = fields[columns.idade];
  const visualizacoes = viewsOf(fields[columns.visualizacoes]);
  const multiplicador = multiplierOf(fields[columns.multiplicador]);
  const idadeDias = ageDaysOf(idade);
  if (titulo === '') return refusal('missing-title', 'the video has no title');
  if (canal === '') return refusal('missing-channel', 'the video has no channel');
  if (!(visualizacoes > 0)) return refusal('invalid-views', `views "${fields[columns.visualizacoes]}" must be a whole number of views, such as 850000, 1.234.567, 850K or 1.2M`);
  if (!(multiplicador > 0)) return refusal('invalid-multiplier', `multiplier "${fields[columns.multiplicador]}" must be a number, such as 16.5x`);
  if (idadeDias === null) return refusal('invalid-age', `age "${idade}" must be an age such as "3 months ago" or "há 3 meses", or a date such as 2026-03-10`);
  const { inscritos, warning } = subscribersOf(fields, columns);
  return { outlier: { titulo, canal, visualizacoes, multiplicador, idade, idadeDias, ...(inscritos === undefined ? {} : { inscritos }) }, warning };
}

export function lerOutliers(folder, arquivo) {
  const file = path.resolve(arquivo);
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return { read: false, reason: 'file-not-found', arquivo: file };
  const lines = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
  const first = lines.findIndex((line) => line.trim() !== '');
  const delimiter = delimiterOf(lines[first] ?? '');
  const headerFields = first === -1 ? null : splitFields(lines[first], delimiter);
  const header = headerFields && headerColumns(headerFields);
  const missing = Object.keys(header ?? {}).filter((key) => header[key] === -1 && !OPTIONAL_COLUMNS.includes(key));
  if (missing.length > 0) return { read: false, reason: 'missing-columns', faltam: missing };
  const columns = header ?? POSITIONAL_COLUMNS;
  const width = header ? headerFields.length : Object.keys(POSITIONAL_COLUMNS).length;
  const outliers = [];
  const recusadas = [];
  const avisos = [];
  lines.forEach((texto, index) => {
    if (texto.trim() === '' || (header && index === first)) return;
    const linha = index + 1;
    const { outlier, refusal: refused, warning } = outlierOf(splitFields(texto, delimiter), columns, width);
    if (outlier) outliers.push({ linha, ...outlier });
    else recusadas.push({ linha, ...refused, texto });
    if (warning) avisos.push({ linha, ...warning });
  });
  if (outliers.length === 0) return { read: false, reason: 'no-outliers', recusadas };
  return { read: true, outliers, recusadas, ...(avisos.length > 0 ? { avisos } : {}) };
}

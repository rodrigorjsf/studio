import fs from 'node:fs';
import { beforeAndAfterOf, missingDaysOf, totalOf } from './alcance.mjs';
import { readInput } from './creditos.mjs';
import { ALCANCE_POR_DIA } from './layout.mjs';
import { ALCANCE_NOVA_LEITURA_APOS_HORAS } from './limites.mjs';
import { changesOf } from './mudancas-de-embalagem.mjs';
import { videoPath } from './narracao-estagio.mjs';
import {
  isDay, isIsoDate, isObject, isPercentage, nowOf, readJson, wholeCount,
} from './valores.mjs';
import { findVideo, readVideoRecord } from './video.mjs';

const SCHEMA_VERSION = 1;
const REPORT_TYPE = 'channel_reach_basic_a1';
const READ = 'lida';
const INPUT_FIELDS = ['de', 'ate', 'dias', 'relatoriosAte', 'em'];
const REQUIRED_FIELDS = ['de', 'ate', 'dias', 'relatoriosAte'];
const OWN_CALCULATION = ['ctrPonderado', 'antesEDepois'];
const HOUR_MS = 60 * 60 * 1000;

const refuse = (reason, extra = {}) => ({ recorded: false, reason, ...extra });

const isDayOfNumbers = (entry) => isObject(entry) && isDay(entry.dia) && wholeCount(entry.impressoes) && (entry.ctr === null || isPercentage(entry.ctr));

const byDay = (a, b) => a.dia.localeCompare(b.dia);

const isStored = (stored) => isObject(stored)
  && stored.fonte === READ
  && isDay(stored.de) && isDay(stored.ate) && stored.de <= stored.ate
  && isIsoDate(stored.lidaEm) && isIsoDate(stored.relatoriosAte)
  && Array.isArray(stored.dias) && stored.dias.every(isDayOfNumbers);

const storedReachOf = (dir) => {
  const stored = readJson(videoPath(dir, ALCANCE_POR_DIA));
  return isStored(stored) ? stored : null;
};

export function reachOf(dir) {
  const stored = storedReachOf(dir);
  if (!stored) return null;
  const held = [...stored.dias].sort(byDay);
  const span = { de: stored.de, ate: stored.ate };
  return {
    fonte: stored.fonte,
    relatorio: stored.relatorio,
    lidaEm: stored.lidaEm,
    ...span,
    dias: held,
    faltam: missingDaysOf(held, span.de, span.ate),
    total: totalOf(held),
    calculadoPeloEstudio: OWN_CALCULATION,
    antesEDepois: beforeAndAfterOf(held, changesOf(dir), span),
  };
}

export function forgetReach(dir) {
  const file = videoPath(dir, ALCANCE_POR_DIA);
  if (!fs.existsSync(file)) return false;
  fs.rmSync(file);
  return true;
}

export function reachDue(dir, now) {
  const stored = storedReachOf(dir);
  if (!stored) return { motivo: 'sem-alcance', criadosApos: null, lidaEm: null };
  const stale = Date.parse(stored.lidaEm) <= now.getTime() - ALCANCE_NOVA_LEITURA_APOS_HORAS * HOUR_MS;
  return stale ? { motivo: 'novos-dias', criadosApos: stored.relatoriosAte, lidaEm: stored.lidaEm } : null;
}

function daysProblem(input) {
  if (!isDay(input.de)) return 'de must be a day (YYYY-MM-DD), the first day the reading looked at';
  if (!isDay(input.ate)) return 'ate must be a day (YYYY-MM-DD), the last day the reading looked at';
  if (input.ate < input.de) return 'ate must not be before de';
  if (!Array.isArray(input.dias)) return 'dias must be a list of {dia, impressoes, ctr}, one for each day that has a report row';
  const bad = input.dias.findIndex((entry) => !isDayOfNumbers(entry));
  if (bad >= 0) return `dias[${bad}] must be {dia (YYYY-MM-DD), impressoes (a whole number, 0 or more), ctr (a percentage 0 to 100, or null)}`;
  const outside = input.dias.find(({ dia }) => dia < input.de || dia > input.ate);
  if (outside) return `dias holds ${outside.dia}, outside de to ate`;
  const repeated = input.dias.find(({ dia }, index) => input.dias.findIndex((other) => other.dia === dia) !== index);
  return repeated ? `dias holds ${repeated.dia} twice` : null;
}

function inputProblem(input) {
  const problem = daysProblem(input);
  if (problem) return problem;
  if (!isIsoDate(input.relatoriosAte)) return 'relatoriosAte must be a date (ISO), the creation time of the newest report the reading used';
  return 'em' in input && !isIsoDate(input.em) ? 'em must be a date (ISO), when the numbers were read' : null;
}

const laterOf = (a, b) => (Date.parse(a) >= Date.parse(b) ? a : b);

function mergedWith(stored, input, readAt) {
  const days = new Map((stored?.dias ?? []).map((entry) => [entry.dia, entry]));
  for (const entry of input.dias) days.set(entry.dia, { dia: entry.dia, impressoes: entry.impressoes, ctr: entry.ctr });
  return {
    schemaVersion: SCHEMA_VERSION,
    fonte: READ,
    relatorio: REPORT_TYPE,
    lidaEm: readAt,
    relatoriosAte: stored ? laterOf(stored.relatoriosAte, input.relatoriosAte) : input.relatoriosAte,
    de: stored && stored.de < input.de ? stored.de : input.de,
    ate: stored && stored.ate > input.ate ? stored.ate : input.ate,
    dias: [...days.values()].sort(byDay),
  };
}

function videoRefusal(found, record) {
  if (found.tipo !== 'narrado') return refuse('not-narrado');
  return record.url == null ? refuse('not-published', { message: 'daily numbers are read for a Vídeo she already published: record its link first' }) : null;
}

export function registrarAlcance(folder, projetoNome, videoNome, inputText) {
  const { input, problem } = readInput(inputText, INPUT_FIELDS, REQUIRED_FIELDS);
  const invalid = problem ?? inputProblem(input);
  if (invalid) return refuse('invalid-input', { message: invalid });
  const found = findVideo(folder, projetoNome, videoNome);
  if (found.refusal) return refuse(found.refusal.reason, found.refusal);
  const { projeto, video, dir } = found;
  const { record, refusal: unreadable } = readVideoRecord(found);
  if (unreadable) return refuse(unreadable.reason, unreadable);
  const blocked = videoRefusal(found, record);
  if (blocked) return { ...blocked, projeto, video };

  const stored = mergedWith(storedReachOf(dir), input, input.em ?? nowOf().toISOString());
  fs.writeFileSync(videoPath(dir, ALCANCE_POR_DIA), `${JSON.stringify(stored, null, 2)}\n`);
  const alcance = reachOf(dir);
  return {
    recorded: true,
    projeto,
    video,
    alcance,
    message: `The daily numbers are recorded. A day with no report is missing (${alcance.faltam.length} now), never a day of zero: say which are missing. The rate over several days is weighted by each day's impressions and is the studio's own calculation from the values YouTube gave (calculadoPeloEstudio): say so when you tell her.`,
  };
}

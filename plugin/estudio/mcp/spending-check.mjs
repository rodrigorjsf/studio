// What stops a Vídeo halfway through its paid work, asked before it starts: whether Gemini still
// takes paid requests, how many narrations are left today, and what is left of the Vídeo's
// approved cost, which is the room the project's monthly cap needs.
//
// Gemini has no call that reads the Prepay balance or the spend cap (the billing pages, read
// 2026-12-25), and the free call of a key test answers with an empty balance too. So the check is
// the smallest paid request there is: it is refused when the balance is empty or a cap was reached
// (limits.mjs). It proves the money is not over, never that it is enough.
import path from 'node:path';
import { leftToSpend, standingSpends } from '../scripts/lib/custo.mjs';
import { PROJETOS, VIDEO_DOC, VIDEOS } from '../scripts/lib/layout.mjs';
import { NARRACOES_GEMINI_POR_DIA } from '../scripts/lib/limites.mjs';
import {
  isFile, isIsoDate, nowOf, wholeCount,
} from '../scripts/lib/valores.mjs';
import { readVideoRecord } from '../scripts/lib/video.mjs';
import { API_REVISION, INTERACTIONS_PATH } from './gemini-interactions.mjs';
import { refuseInput, requireVideoFolder } from './outputs.mjs';
import { CHECK_OUTPUT_TOKENS, checkCost, todayOf } from './prices.mjs';
import { post } from './provider-call.mjs';
import { Refusal } from './refusal.mjs';
import { credentialsOf, requestTimeoutMs } from './services.mjs';
import { REVIEW_MODEL } from './video-review.mjs';

const CHECK_TIMEOUT_MS = 30000;
const MINUTE_MS = 60 * 1000;
const LONGEST_DAY_MINUTES = 25 * 60;
const GEMINI_SERVICE = /^gemini/i;

const PASSED = 'Gemini took a paid request: the key works, and neither the balance nor the spend cap is used up. Google offers no way to read how much is left, so this does not prove that it covers the whole work.';

// Gemini counts its day in Pacific time.
const pacificCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
});
const pacificDayOf = (date) => pacificCalendar.format(date);

// The minute the Pacific day after `now` starts, found by the calendar itself: a day of a clock
// change has 23 or 25 hours.
function nextPacificDay(now) {
  const today = pacificDayOf(now);
  const start = Math.floor(now.getTime() / MINUTE_MS) * MINUTE_MS;
  let stillToday = 0;
  let nextDay = LONGEST_DAY_MINUTES;
  while (nextDay - stillToday > 1) {
    const middle = Math.floor((stillToday + nextDay) / 2);
    if (pacificDayOf(new Date(start + middle * MINUTE_MS)) === today) stillToday = middle;
    else nextDay = middle;
  }
  return new Date(start + nextDay * MINUTE_MS);
}

const herClock = (date) => date.toLocaleString('pt-BR', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
});

// The Estúdio a Vídeo folder is in: <Estúdio>/projetos/<projeto>/videos/<vídeo>.
function estudioOf(folder) {
  requireVideoFolder(folder);
  const videos = path.dirname(path.resolve(folder));
  const projetos = path.dirname(path.dirname(videos));
  if (path.basename(videos) !== VIDEOS || path.basename(projetos) !== PROJETOS || !isFile(path.join(folder, VIDEO_DOC))) {
    throw refuseInput(`The folder must be the Vídeo folder itself, <Estúdio>/${PROJETOS}/<projeto>/${VIDEOS}/<vídeo>, not a folder inside it.`);
  }
  return path.dirname(projetos);
}

function narrationsOf({ spends, unread }, now, narrations) {
  const today = pacificDayOf(now);
  const hoje = spends.filter(({ categoria, servico, registradoEm }) => categoria === 'voz'
    && GEMINI_SERVICE.test(String(servico ?? '').trim()) && isIsoDate(registradoEm)
    && pacificDayOf(new Date(registradoEm)) === today).length;
  const restantes = Math.max(0, NARRACOES_GEMINI_POR_DIA - hoje);
  return {
    hoje,
    limitePorDia: NARRACOES_GEMINI_POR_DIA,
    restantes,
    ...(narrations === undefined ? {} : { pedidas: narrations, cabem: narrations <= restantes }),
    voltaEm: herClock(nextPacificDay(now)),
    ...(unread.length === 0 ? {} : { naoLidos: unread }),
  };
}

async function askGemini(environment) {
  const { key, baseUrl, missing } = credentialsOf('gemini', environment);
  if (missing) return { ok: false, reason: 'missing', message: missing };
  try {
    await post({
      serviceId: 'gemini',
      url: `${baseUrl}${INTERACTIONS_PATH}`,
      headers: { 'x-goog-api-key': key, 'content-type': 'application/json', 'api-revision': API_REVISION },
      body: JSON.stringify({
        model: REVIEW_MODEL,
        input: [{ type: 'text', text: 'Answer with the word ok.' }],
        generation_config: { max_output_tokens: CHECK_OUTPUT_TOKENS, thinking_level: 'low' },
      }),
      timeoutMs: requestTimeoutMs(environment, CHECK_TIMEOUT_MS),
      purpose: 'the check',
      alsoCheck: 'that the Gemini API is turned on for its project',
    });
    return { ok: true, reason: 'works', message: PASSED, cost: checkCost({ today: todayOf(environment) }) };
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    const { reason, message, details } = error;
    // Any other rejection is of the check's own request, and says nothing about the key or the money.
    const unproved = reason === 'rejected' && !error.refusedWith;
    return { ok: false, reason: unproved ? 'unexpected' : reason, message, ...details };
  }
}

export async function checkBeforeSpending({ folder, narrations }, environment) {
  const estudio = estudioOf(folder);
  if (narrations !== undefined && !wholeCount(narrations)) throw refuseInput('narrations must be how many stretches are about to be narrated, a whole number.');
  const { record } = readVideoRecord({ dir: folder });
  const faltaNesteVideo = record ? leftToSpend(record) : null;
  return {
    ...await askGemini(environment),
    narracoes: narrationsOf(standingSpends(estudio), nowOf(environment), narrations),
    ...(faltaNesteVideo === null ? {} : { faltaNesteVideo }),
  };
}

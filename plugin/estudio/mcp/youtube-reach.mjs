import { Refusal } from './refusal.mjs';
import { googleRequest } from './google-request.mjs';
import {
  Unauthorized, checkedVideoId, getJson, guardedRead, pacificDay, publicationStartOf, readingOf, readyToRead, refusalOf, reportingBase, urlOf,
} from './youtube-access.mjs';
import {
  isDay, isIsoDate, isPercentage, nowOf, wholeCount,
} from '../scripts/lib/valores.mjs';

export const REACH_REPORT = 'channel_reach_basic_a1';
const JOB_NAME = 'estudio-channel-reach';
const FIRST_NUMBERS_HOURS = 48;
const MAX_PAGES = 20;
const REPORT_DATE = /^(\d{4})-?(\d{2})-?(\d{2})$/;
const NEEDED_COLUMNS = ['date', 'video_id', 'video_thumbnail_impressions', 'video_thumbnail_impressions_ctr'];

const unexpected = (message) => new Refusal('unexpected', message);

const FIRST_REPORT_TAKES_TIME = `YouTube makes the first report within ${FIRST_NUMBERS_HOURS} hours (two days) of the moment the report is switched on: tell her so.`;

async function pagesOf(environment, accessToken, pathname, query, key) {
  const items = [];
  let pageToken = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const answer = await getJson(urlOf(reportingBase(environment), pathname, { ...query, ...(pageToken && { pageToken }) }), accessToken);
    items.push(...(Array.isArray(answer[key]) ? answer[key] : []));
    pageToken = answer.nextPageToken;
    if (!pageToken) return items;
  }
  throw unexpected('Google listed more pages of reports than the studio reads, so it stopped. Try again later.');
}

const reachJobOf = async (environment, accessToken) => (await pagesOf(environment, accessToken, '/v1/jobs', {}, 'jobs')).find((job) => job.reportTypeId === REACH_REPORT) ?? null;

async function createReachJob(environment, accessToken) {
  const { status, ok, body } = await googleRequest(urlOf(reportingBase(environment), '/v1/jobs', {}), {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ reportTypeId: REACH_REPORT, name: JOB_NAME }),
  });
  if (ok) return body;
  if (status === 401) throw new Unauthorized();
  if (status === 409) return null;
  throw refusalOf(status, body);
}

const switchedOnAnswer = (reason, job, message) => ({
  ok: true, reason, jobId: job.id, primeirosNumerosEmHoras: FIRST_NUMBERS_HOURS, message,
});

export async function switchOnReach(environment) {
  await readyToRead(environment);
  return guardedRead(environment, nowOf(environment), async (accessToken) => {
    const existing = await reachJobOf(environment, accessToken);
    if (existing) {
      return switchedOnAnswer('already-on', existing, `The report of thumbnail impressions and click-through rate by day was already switched on, and nothing was created. ${FIRST_REPORT_TAKES_TIME}`);
    }
    const created = await createReachJob(environment, accessToken);
    if (created) {
      return switchedOnAnswer('switched-on', created, `The report of thumbnail impressions and click-through rate by day is switched on. Switching it on changes nothing on her channel. ${FIRST_REPORT_TAKES_TIME} Read it with youtube_read_reach after that.`);
    }
    const raced = await reachJobOf(environment, accessToken);
    if (!raced) throw unexpected('Google said the report already exists and then did not list it, so the studio could not tell. Try again in a few minutes.');
    return switchedOnAnswer('already-on', raced, `The report of thumbnail impressions and click-through rate by day was already switched on, and nothing was created. ${FIRST_REPORT_TAKES_TIME}`);
  });
}

const createdAtOf = (report) => Date.parse(report.createTime);

const dayOfReport = (report) => pacificDay(new Date(report.startTime));

async function textOfReport(environment, accessToken, report) {
  let url;
  try {
    url = new URL(report.downloadUrl);
  } catch {
    throw unexpected('A report came with no address the studio can read, so it stopped. Try again later.');
  }
  if (url.origin !== new URL(reportingBase(environment)).origin) {
    throw unexpected('A report came with an address that is not Google\'s reporting service, so the studio did not fetch it.');
  }
  const { status, ok, body, text } = await googleRequest(url.toString(), { method: 'GET', headers: { authorization: `Bearer ${accessToken}` } });
  if (ok) return text;
  if (status === 401) throw new Unauthorized();
  if (status === 404 || status === 410) return null;
  throw refusalOf(status, body);
}

function dayOfCell(cell) {
  const matched = REPORT_DATE.exec(cell ?? '');
  const found = matched ? `${matched[1]}-${matched[2]}-${matched[3]}` : null;
  return isDay(found) ? found : null;
}

function rowsOf(text, videoId) {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '');
  if (lines.length === 0) return [];
  const header = lines[0].split(',').map((name) => name.trim());
  const at = Object.fromEntries(NEEDED_COLUMNS.map((name) => [name, header.indexOf(name)]));
  if (NEEDED_COLUMNS.some((name) => at[name] < 0)) throw unexpected(`A report of thumbnail numbers did not have the columns the studio needs (${NEEDED_COLUMNS.join(', ')}), so nothing was read.`);
  return lines.slice(1).map((line) => line.split(',')).filter((cells) => cells[at.video_id] === videoId).map((cells) => {
    const cell = (name) => (cells[at[name]] ?? '').trim();
    const dia = dayOfCell(cell('date'));
    const impressoes = cell('video_thumbnail_impressions') === '' ? NaN : Number(cell('video_thumbnail_impressions'));
    const ctr = cell('video_thumbnail_impressions_ctr') === '' ? null : Number(cell('video_thumbnail_impressions_ctr'));
    if (dia === null || !wholeCount(impressoes) || (ctr !== null && !isPercentage(ctr))) throw unexpected('A row of a report of thumbnail numbers held a value the studio could not read, so nothing was read.');
    return { dia, impressoes, ctr };
  });
}

export async function readReach(args, environment) {
  const videoId = checkedVideoId(args);
  const since = args.criadosApos;
  if (since !== undefined && !isIsoDate(since)) throw new Refusal('invalid', 'criadosApos must be a date (ISO), the relatoriosAte of the last reading.');
  await readyToRead(environment);

  const now = nowOf(environment);
  const firstDay = pacificDay(new Date(publicationStartOf(args)));
  const lastDay = [firstDay, pacificDay(now)].sort().at(-1);
  return readingOf(environment, now, videoId, async (accessToken) => {
    const job = await reachJobOf(environment, accessToken);
    if (!job) throw new Refusal('not-switched-on', 'The report of thumbnail impressions is not switched on yet. Call youtube_reach_switch_on first: it changes nothing on her channel.');
    const query = { startTimeAtOrAfter: new Date(`${firstDay}T00:00:00Z`).toISOString(), ...(since !== undefined && { createdAfter: since }) };
    const reports = (await pagesOf(environment, accessToken, `/v1/jobs/${encodeURIComponent(job.id)}/reports`, query, 'reports')).sort((a, b) => createdAtOf(a) - createdAtOf(b));
    if (reports.length === 0 && since === undefined) throw new Refusal('no-report-yet', `YouTube has not made a report yet. ${FIRST_REPORT_TAKES_TIME} Try again later.`);

    const days = new Map();
    const expired = [];
    for (const report of reports) {
      const text = await textOfReport(environment, accessToken, report);
      if (text === null) {
        expired.push(dayOfReport(report));
        continue;
      }
      for (const entry of rowsOf(text, videoId)) if (entry.dia >= firstDay && entry.dia <= lastDay) days.set(entry.dia, entry);
    }
    if (days.size === 0 && since === undefined) throw new Refusal('no-data', 'The reports YouTube made so far hold no thumbnail numbers for this Vídeo. Try again after a few days, or paste the click-through rate.');
    return {
      ok: true,
      reason: 'read',
      leitura: {
        de: firstDay,
        ate: lastDay,
        dias: [...days.values()].sort((a, b) => a.dia.localeCompare(b.dia)),
        relatoriosAte: reports.at(-1)?.createTime ?? since,
        expirados: expired.sort(),
      },
      lidoEm: now.toISOString(),
      message: 'The daily numbers were read from YouTube. Record them whole with registrar-alcance, with em the lidoEm of the answer, and tell her where they came from. A day that is not in dias has no report: it is missing, never zero.',
    };
  });
}

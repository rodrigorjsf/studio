import { Refusal } from './refusal.mjs';
import { accessTokenFor, authorizationStatus } from './google-authorization.mjs';
import { googleRequest } from './google-request.mjs';
import {
  dropAccessToken, keepChannelId, keepQuotaEndedOn, knownChannelId, quotaEndedOn,
} from './google-session.mjs';
import { CURVE_PARTS, MARKS } from '../scripts/lib/registro.mjs';
import { isIsoDate, nowOf } from '../scripts/lib/valores.mjs';

const DATA_URL = 'https://www.googleapis.com';
const ANALYTICS_URL = 'https://youtubeanalytics.googleapis.com';
const DAY_MS = 24 * 60 * 60 * 1000;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const DAILY_QUOTA_REASONS = new Set(['quotaExceeded', 'dailyLimitExceeded']);
const MINUTE_QUOTA_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded']);
const NOT_ENABLED_REASONS = new Set(['accessNotConfigured', 'youtubeSignupRequired']);
const PATH_IDS = new Set(['shorts', 'live', 'embed', 'v']);
const ISO_DURATION = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;
const SECONDS_PER_UNIT = [86400, 3600, 60, 1];

const baseOf = (environment, variable, fallback) => (environment[variable] ?? '').trim().replace(/\/+$/, '') || fallback;
const pacificDay = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(date);
const dayOf = (millis) => new Date(millis).toISOString().slice(0, 10);

class Unauthorized extends Error {}

const quotaEndedRefusal = () => new Refusal('quota-ended', 'Google\'s free daily limit for reading is used up, so the studio stops reading until it resets (midnight, Pacific time). Her numbers can be pasted in the meantime.');

export function videoIdOf(text) {
  if (typeof text !== 'string') return null;
  const value = text.trim();
  if (VIDEO_ID.test(value)) return value;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m)\./, '');
  const [, first, second] = url.pathname.split('/');
  let candidate = null;
  if (host === 'youtu.be') candidate = first;
  else if (host === 'youtube.com') candidate = url.searchParams.get('v') ?? (PATH_IDS.has(first) ? second : null);
  return VIDEO_ID.test(candidate ?? '') ? candidate : null;
}

function refusalOf(status, body) {
  const reasons = (body?.error?.errors ?? []).map((entry) => entry.reason);
  if (reasons.some((reason) => DAILY_QUOTA_REASONS.has(reason))) {
    return quotaEndedRefusal();
  }
  if (status === 429 || reasons.some((reason) => MINUTE_QUOTA_REASONS.has(reason))) {
    return new Refusal('limited', 'Google is limiting how fast the studio reads. Try again in a few minutes.');
  }
  if (reasons.some((reason) => NOT_ENABLED_REASONS.has(reason))) {
    return new Refusal('api-not-enabled', 'Google says the YouTube Data API or the YouTube Analytics API is not switched on in her Google Cloud project. She switches both on, then the studio tries again.');
  }
  if (status === 403) {
    return new Refusal('forbidden', 'Google did not allow this reading. Check that she ticked both permissions when she connected; if one was left out, she connects again.');
  }
  return new Refusal('unexpected', 'Google answered in a way the studio does not know, so the numbers could not be read. Try again in a few minutes.');
}

async function getJson(url, accessToken) {
  const { status, ok, body } = await googleRequest(url, { method: 'GET', headers: { authorization: `Bearer ${accessToken}` } });
  if (ok) return body ?? {};
  if (status === 401) throw new Unauthorized();
  throw refusalOf(status, body);
}

function urlOf(base, pathname, query) {
  const url = new URL(`${base}${pathname}`);
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
  return url.toString();
}

async function withAccessToken(environment, call) {
  try {
    return await call(await accessTokenFor(environment));
  } catch (error) {
    if (!(error instanceof Unauthorized)) throw error;
  }
  dropAccessToken();
  try {
    return await call(await accessTokenFor(environment, { fresh: true }));
  } catch (error) {
    if (error instanceof Unauthorized) throw new Refusal('unexpected', 'Google did not accept the renewed authorization, so the numbers could not be read. Try again in a few minutes.');
    throw error;
  }
}

async function ownChannelId(environment, accessToken) {
  if (knownChannelId()) return knownChannelId();
  const answer = await getJson(urlOf(baseOf(environment, 'ESTUDIO_YOUTUBE_BASE_URL', DATA_URL), '/youtube/v3/channels', { part: 'id', mine: 'true' }), accessToken);
  const id = answer.items?.[0]?.id;
  if (!id) throw new Refusal('no-channel', 'The Google account she connected has no YouTube channel.');
  keepChannelId(id);
  return id;
}

function secondsOfIsoDuration(text) {
  const matched = ISO_DURATION.exec(typeof text === 'string' ? text : '');
  if (!matched) return null;
  const seconds = SECONDS_PER_UNIT.reduce((sum, unit, index) => sum + unit * Number(matched[index + 1] ?? 0), 0);
  return seconds > 0 ? seconds : null;
}

async function videoOf(environment, accessToken, videoId) {
  const answer = await getJson(urlOf(baseOf(environment, 'ESTUDIO_YOUTUBE_BASE_URL', DATA_URL), '/youtube/v3/videos', { part: 'snippet,contentDetails', id: videoId }), accessToken);
  const item = answer.items?.[0];
  if (!item) return null;
  return { channelId: item.snippet?.channelId ?? null, durationSeconds: secondsOfIsoDuration(item.contentDetails?.duration) };
}

function rowOf(answer) {
  const row = answer.rows?.[0];
  if (!Array.isArray(row)) return null;
  const names = (answer.columnHeaders ?? []).map((column) => column.name);
  const at = (name) => row[names.indexOf(name)];
  return { views: at('views'), averageViewPercentage: at('averageViewPercentage') };
}

async function windowOf(environment, accessToken, videoId, startMillis, mark) {
  const answer = await getJson(urlOf(baseOf(environment, 'ESTUDIO_YOUTUBE_ANALYTICS_BASE_URL', ANALYTICS_URL), '/v2/reports', {
    ids: 'channel==MINE',
    startDate: dayOf(startMillis),
    endDate: dayOf(startMillis + (mark.days - 1) * DAY_MS),
    metrics: 'views,averageViewPercentage',
    filters: `video==${videoId}`,
  }), accessToken);
  return rowOf(answer);
}

function guardQuota(environment) {
  if (quotaEndedOn() === pacificDay(nowOf(environment))) throw quotaEndedRefusal();
}

function checkedVideo(args) {
  const videoId = videoIdOf(args.video);
  if (!videoId) throw new Refusal('not-youtube', 'This Vídeo has no YouTube address the studio can read. Only a Vídeo published on YouTube can be read: she pastes the numbers of any other.');
  if (!isIsoDate(args.publicadoEm)) throw new Refusal('invalid', 'publicadoEm must be the date the Vídeo was published, such as 2026-12-01.');
  return videoId;
}

async function readyToRead(environment) {
  const status = await authorizationStatus(environment);
  if (status.connected && !status.noticeCurrent) {
    throw new Refusal('notice-outdated', 'The studio now reads something that her privacy notice did not cover. Show her the notice again and, with her yes, connect again.');
  }
  guardQuota(environment);
}

async function ownedVideo(environment, accessToken, videoId) {
  const own = await ownChannelId(environment, accessToken);
  const video = await videoOf(environment, accessToken, videoId);
  if (video === null) throw new Refusal('video-not-found', 'YouTube has no such Vídeo for her: it may have been deleted or the address is wrong.');
  if (video.channelId !== own) throw new Refusal('other-channel', 'This Vídeo belongs to another channel than the one she connected, so the studio cannot read its numbers.');
  return video;
}

async function readingOf(environment, now, videoId, read) {
  try {
    return await withAccessToken(environment, async (accessToken) => read(accessToken, await ownedVideo(environment, accessToken, videoId)));
  } catch (error) {
    if (error instanceof Refusal && error.reason === 'quota-ended') keepQuotaEndedOn(pacificDay(now));
    throw error;
  }
}

export async function readNumbers(args, environment) {
  const videoId = checkedVideo(args);
  await readyToRead(environment);

  const now = nowOf(environment);
  const startMillis = Date.parse(dayOf(Date.parse(args.publicadoEm)));
  const complete = MARKS.filter((mark) => now.getTime() >= startMillis + mark.days * DAY_MS);
  if (complete.length === 0) {
    throw new Refusal('too-early', 'The first 7 days of this Vídeo are not over yet, so there is nothing to read. Try again after they pass.');
  }

  return readingOf(environment, now, videoId, async (accessToken) => {
    const rows = new Map();
    for (const mark of complete) rows.set(mark.name, await windowOf(environment, accessToken, videoId, startMillis, mark));
    const withData = complete.filter((mark) => rows.get(mark.name) !== null);
    if (withData.length === 0) throw new Refusal('no-data', 'YouTube has no numbers for this Vídeo yet. Data can take a few days to appear: try again later, or paste the numbers.');
    const longest = withData.at(-1);
    return {
      ok: true,
      reason: 'read',
      leitura: {
        ...Object.fromEntries(MARKS.map((mark) => [mark.views, rows.get(mark.name)?.views ?? null])),
        retencao: rows.get(longest.name).averageViewPercentage ?? null,
        retencaoDoMarco: longest.name,
      },
      lidoEm: now.toISOString(),
      aindaNaoPronto: MARKS.filter((mark) => !complete.includes(mark)).map((mark) => mark.name),
      message: 'The numbers were read from YouTube. Record them with registrar-desempenho and tell her where they came from.',
    };
  });
}

const isReadValue = (value) => typeof value === 'number' && Number.isFinite(value);

function curveOf(answer) {
  const names = (answer.columnHeaders ?? []).map((column) => column.name);
  const audience = Array.from({ length: CURVE_PARTS }, () => null);
  const relative = Array.from({ length: CURVE_PARTS }, () => null);
  for (const row of Array.isArray(answer.rows) ? answer.rows : []) {
    const at = (name) => row[names.indexOf(name)];
    const part = Math.round(at('elapsedVideoTimeRatio') * CURVE_PARTS);
    if (!(part >= 1 && part <= CURVE_PARTS)) continue;
    audience[part - 1] = isReadValue(at('audienceWatchRatio')) ? at('audienceWatchRatio') : null;
    relative[part - 1] = isReadValue(at('relativeRetentionPerformance')) ? at('relativeRetentionPerformance') : null;
  }
  return { audiencia: audience, relativa: relative };
}

async function curveSince(environment, accessToken, videoId, startMillis, now) {
  const startDay = pacificDay(new Date(startMillis));
  const endDay = [startDay, pacificDay(now)].sort().at(-1);
  const answer = await getJson(urlOf(baseOf(environment, 'ESTUDIO_YOUTUBE_ANALYTICS_BASE_URL', ANALYTICS_URL), '/v2/reports', {
    ids: 'channel==MINE',
    startDate: startDay,
    endDate: endDay,
    dimensions: 'elapsedVideoTimeRatio',
    metrics: 'audienceWatchRatio,relativeRetentionPerformance',
    filters: `video==${videoId}`,
  }), accessToken);
  return curveOf(answer);
}

export async function readRetention(args, environment) {
  const videoId = checkedVideo(args);
  await readyToRead(environment);

  const now = nowOf(environment);
  const startMillis = Date.parse(dayOf(Date.parse(args.publicadoEm)));
  return readingOf(environment, now, videoId, async (accessToken, video) => {
    if (video.durationSeconds === null) throw new Refusal('unexpected', 'YouTube did not say how long the published Vídeo is, so its curve cannot be placed on its seconds. Try again in a few minutes.');
    const curve = await curveSince(environment, accessToken, videoId, startMillis, now);
    if (curve.audiencia.every((value) => value === null)) {
      throw new Refusal('too-few-views', 'YouTube gives no retention curve until a Vídeo has enough views. The studio tries again later; she can still paste the numbers she has.');
    }
    return {
      ok: true,
      reason: 'read',
      leitura: { ...curve, duracaoPublicadaSeg: video.durationSeconds },
      lidoEm: now.toISOString(),
      message: 'The retention curve was read from YouTube. Record it with registrar-retencao, with em the lidoEm of the answer, and tell her where it came from.',
    };
  });
}
